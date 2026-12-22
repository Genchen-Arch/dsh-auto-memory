/**
 * Model call for automatic memory extraction.
 *
 * Calls go through the Host `llm` service's prepared-call API so the exact
 * provider/model route is captured once, retries remain off, and the least
 * supported reasoning effort is selected for this small background task.
 */

/** Error with a stable code for the UI and last-run summary. */
export class ExtractionError extends Error {
  /**
   * @param {string} code stable machine-readable code
   * @param {string} message human-readable message
   */
  constructor(code, message) {
    super(message)
    this.name = 'ExtractionError'
    this.code = code
  }
}

function shortMessage(error) {
  const text = error instanceof Error ? error.message : String(error)
  return text.length > 300 ? text.slice(0, 297) + '…' : text
}

/**
 * Resolve the model route for background extraction.
 * Priority: explicit plugin config pair, the session's last request route,
 * then the profile default model.
 * @param {{config: any, session?: any, agentDefaultModel?: any}} input route sources
 * @returns {{provider: string, model: string} | null} route or null
 */
export function resolveExtractionRoute({ config, session, agentDefaultModel }) {
  if (config.provider !== '' && config.model !== '') {
    return { provider: config.provider, model: config.model }
  }
  try {
    const header = typeof session?.requestHeader === 'function' ? session.requestHeader() : undefined
    if (header?.config?.provider && header.config.model) {
      return { provider: header.config.provider, model: header.config.model }
    }
  } catch {
    // A cold/unavailable header is not fatal; try the profile default next.
  }
  try {
    const selection = typeof agentDefaultModel?.currentSelection === 'function'
      ? agentDefaultModel.currentSelection()
      : undefined
    if (selection?.provider && selection.model) {
      return { provider: selection.provider, model: selection.model }
    }
  } catch {
    // Fall through to an explicit unavailable-route error.
  }
  return null
}

/**
 * Convert a thrown model/transport failure into the compact outcome stored in
 * the domain's last-run record.
 * @param {unknown} error failure
 * @returns {{code: string, message: string}} stable code and short text
 */
export function describeExtractionError(error) {
  const code = error !== null && typeof error === 'object' && typeof error.code === 'string'
    ? error.code
    : 'extraction_failed'
  const message = error instanceof Error ? error.message : String(error)
  if (code === 'EXTRACTION_TIMEOUT') {
    return { code: 'timeout', message: message || 'Memory extraction timed out.' }
  }
  if (code === 'invalid_model_output' || code === 'EMPTY_MODEL_OUTPUT') {
    return { code: 'invalid_output', message: message || 'The model did not return valid memory JSON.' }
  }
  if (code === 'NO_EXTRACTION_ROUTE') {
    return { code: 'no_model', message: message || 'No model route is available for automatic memory.' }
  }
  return { code: 'model_error', message: shortMessage(error) }
}

function isAbort(error) {
  return error?.name === 'AbortError' || error?.code === 'ABORT_ERR'
}

/**
 * Run one extraction model call and assemble its visible text.
 * @param {{llm: any, config: any, route: {provider: string, model: string}, system: string, user: string, signal?: AbortSignal}} input call inputs
 * @returns {Promise<string>} model-visible answer text
 */
export async function callExtractionModel({ llm, config, route, system, user, signal }) {
  const timeoutSignal = AbortSignal.timeout(config.extractTimeoutMs)
  const parent = signal ?? new AbortController().signal
  const combined = AbortSignal.any([parent, timeoutSignal])
  let prepared
  try {
    const initial = {
      provider: route.provider,
      model: route.model,
      maxTokens: config.extractMaxTokens,
      ...(config.reasoningEffort !== '' ? { reasoningEffort: config.reasoningEffort } : {}),
    }
    prepared = await llm.prepareCall(initial, combined, (controls, model) => {
      if (config.reasoningEffort !== '') return controls
      const effort = model?.reasoning?.efforts?.[0]?.id
      return effort === undefined ? controls : { ...controls, reasoningEffort: effort }
    })
  } catch (error) {
    if (timeoutSignal.aborted) {
      throw new ExtractionError('EXTRACTION_TIMEOUT', `Memory extraction timed out after ${config.extractTimeoutMs} ms.`)
    }
    if (parent.aborted) throw error
    throw new ExtractionError('EXTRACTION_PREPARE_FAILED', `Could not prepare the memory model (${route.provider}/${route.model}): ${shortMessage(error)}`)
  }

  const messages = [{ role: 'user', content: [{ type: 'text', text: user }] }]
  const textParts = []
  const deltaIndexes = new Set()
  let finish
  try {
    for await (const chunk of prepared.stream({
      ...prepared.config,
      messages,
      system,
      signal: combined,
    })) {
      if (chunk.type === 'text-delta') {
        deltaIndexes.add(chunk.index)
        textParts.push(chunk.text)
      } else if (chunk.type === 'block-end' && chunk.block?.type === 'text' && !deltaIndexes.has(chunk.index)) {
        textParts.push(chunk.block.text)
      } else if (chunk.type === 'finish') {
        finish = chunk.reason
      }
    }
  } catch (error) {
    if (timeoutSignal.aborted) {
      throw new ExtractionError('EXTRACTION_TIMEOUT', `Memory extraction timed out after ${config.extractTimeoutMs} ms.`)
    }
    if (parent.aborted || isAbort(error)) {
      throw new ExtractionError('EXTRACTION_ABORTED', 'Memory extraction was cancelled.')
    }
    throw new ExtractionError('MODEL_STREAM_FAILED', `Memory model stream failed: ${shortMessage(error)}`)
  }

  if (timeoutSignal.aborted) {
    throw new ExtractionError('EXTRACTION_TIMEOUT', `Memory extraction timed out after ${config.extractTimeoutMs} ms.`)
  }
  if (parent.aborted) throw new ExtractionError('EXTRACTION_ABORTED', 'Memory extraction was cancelled.')
  if (finish === undefined) {
    throw new ExtractionError('MODEL_STREAM_FAILED', 'Memory model stream ended without a finish chunk.')
  }
  if (finish.kind === 'error' || finish.kind === 'aborted') {
    const failure = finish.failure ?? {}
    if (finish.kind === 'aborted' && timeoutSignal.aborted) {
      throw new ExtractionError('EXTRACTION_TIMEOUT', `Memory extraction timed out after ${config.extractTimeoutMs} ms.`)
    }
    const code = typeof failure.code === 'string' && failure.code.length > 0 ? failure.code : 'MODEL_ERROR'
    throw new ExtractionError('MODEL_ERROR', `Memory model failed (${code}): ${failure.message ?? 'unknown error'}`)
  }
  if (finish.kind === 'tool-calls') {
    throw new ExtractionError('MODEL_ERROR', 'Memory model requested a tool call instead of returning JSON.')
  }
  const text = textParts.join('').trim()
  if (text.length === 0) {
    throw new ExtractionError('EMPTY_MODEL_OUTPUT', 'Memory model returned no visible text.')
  }
  return text
}
