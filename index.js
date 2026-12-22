/**
 * Auto memory — Host half.
 *
 * - Watches completed main-session turns and asks a background model call to
 *   decide which durable facts about the user to add/update/delete.
 * - Reconciles model operations against the current store (dedupe, pin safety,
 *   capacity) in a serialized mutation queue.
 * - Retrieves query-relevant memories and feeds them as hidden runtime context
 *   on the next model step, including the first turn of a new session.
 * - Exposes one `memory` tool and an owner-only HTTP API for the memory panel.
 */

import {
  CATEGORIES,
  MemoryError,
  buildExtractionPrompt,
  collectTurnTranscript,
  extractText,
  latestHumanText,
  normalizeConfig,
  parseCategory,
  parseExtractionResponse,
  renderInjectionText,
} from './lib/core.js'
import { createDomainSpec, MemoryStore } from './lib/store.js'
import { collectBackfillPlan } from './lib/backfill.js'
import {
  ExtractionError,
  callExtractionModel,
  describeExtractionError,
  resolveExtractionRoute,
} from './lib/extractor.js'

/** Cordis plugin name. */
export const name = 'auto-memory'

/** Host services this plugin cannot function without. */
export const inject = ['storageDomain', 'tools', 'systemPrompt', 'llm']

const API_PREFIX = '/api/auto-memory'
const MAX_API_BODY_BYTES = 32 * 1024
const PROMPT_CONTEXT_NAME = 'auto-memory:relevant'

function log(ctx, level, message) {
  try {
    const logger = ctx.logger
    if (logger !== undefined && typeof logger[level] === 'function') logger[level](message)
    else if (level === 'error') console.error(`[auto-memory] ${message}`)
  } catch {
    // Logging must never break a turn or a request.
  }
}

function describeErrorForLog(error) {
  const text = error instanceof Error ? error.message : String(error)
  return text.length > 500 ? text.slice(0, 497) + '…' : text
}

function isEligibleSession(session) {
  const header = session?.header
  if (header === undefined || header === null) return false
  if (header.origin === 'subagent' || header.origin === 'side') return false
  if ((header.delegationDepth ?? 0) > 0) return false
  return true
}

function publicModelLabel(route) {
  return route === null ? null : `${route.provider} / ${route.model}`
}

function sendJson(res, status, payload) {
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.setHeader('x-content-type-options', 'nosniff')
  res.end(JSON.stringify(payload))
}

function sendError(res, status, code, message) {
  sendJson(res, status, { ok: false, error: { code, message } })
}

async function readBoundedBody(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    size += buffer.byteLength
    if (size > MAX_API_BODY_BYTES) {
      req.resume()
      return null
    }
    chunks.push(buffer)
  }
  return Buffer.concat(chunks, size).toString('utf8')
}

async function readJsonBody(req) {
  const essence = String(req.headers['content-type'] ?? '').split(';', 1)[0].trim().toLowerCase()
  if (essence !== 'application/json') {
    throw new MemoryError('unsupported_media_type', 'Content-Type must be application/json.', 415)
  }
  let text
  try {
    text = await readBoundedBody(req)
  } catch {
    throw new MemoryError('bad_request', 'The request body could not be read.')
  }
  if (text === null) throw new MemoryError('payload_too_large', 'The request body is too large.', 413)
  let body
  try {
    body = JSON.parse(text)
  } catch {
    throw new MemoryError('bad_request', 'The request body must be valid JSON.')
  }
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw new MemoryError('bad_request', 'The request body must be a JSON object.')
  }
  return body
}

function readToolLimit(value) {
  if (value === undefined || value === null) return 30
  if (!Number.isInteger(value) || value < 1 || value > 100) {
    throw new MemoryError('invalid_request', 'limit must be an integer from 1 to 100.')
  }
  return value
}

function readBackfillSessions(value) {
  if (value === undefined || value === null) return undefined
  if (!Number.isInteger(value) || value < 1 || value > 1000) {
    throw new MemoryError('invalid_request', 'maxSessions must be an integer from 1 to 1000.')
  }
  return value
}

const MEMORY_TOOL_DESCRIPTION = [
  'Read or manage the user\'s long-term memory. Durable facts are saved automatically after turns; use this tool only when the user explicitly asks what you remember, asks you to remember/change/forget something, or when you need to check a stored fact.',
  'Actions: list (optional query/category/limit), search (query required), add (content plus optional category/pinned), update (id plus content/category/pinned), delete (id only for an explicit user request), stats, backfill (start a background pass over all earlier ordinary conversations; use ONLY when the user explicitly asks to remember/rebuild memories from their previous conversations), backfill_status (read progress of that pass).',
  'Backfill excludes archived sessions, subagent/side sessions, and the current session; it adds, updates, or skips facts using the same reconciliation rules. It runs in the background and returns immediately. `maxSessions` can optionally cap a backfill trial run.',
  `Categories: ${CATEGORIES.join(', ')}. Pinned memories are always considered for injection and are never deleted by automatic extraction.`,
  'Do not store secrets, credentials, or transient task details. When you change memory, briefly tell the user what changed.',
].join(' ')

const MEMORY_TOOL_OUTPUT = {
  type: 'object',
  additionalProperties: true,
}

/**
 * Register the host half.
 * @param {any} ctx plugin context
 * @param {unknown} rawConfig bundle-row config
 */
export async function apply(ctx, rawConfig) {
  const config = normalizeConfig(rawConfig)
  const spec = createDomainSpec(config)
  const domain = await ctx.storageDomain.open(spec)
  const store = new MemoryStore(domain, config)
  const lifetime = new AbortController()
  const activeExtractions = new Set()
  const activeTurns = new Map()
  const lastQueries = new Map()
  const warned = new Set()
  const backfill = {
    running: false,
    startedAt: null,
    finishedAt: null,
    totalSessions: 0,
    processedSessions: 0,
    totalChunks: 0,
    processedChunks: 0,
    currentTitle: null,
    added: 0,
    updated: 0,
    deleted: 0,
    skipped: 0,
    stale: 0,
    failedChunks: 0,
    lastError: null,
    controller: null,
  }

  ctx.effect(() => () => {
    lifetime.abort()
    if (backfill.controller !== null) backfill.controller.abort()
    activeTurns.clear()
    lastQueries.clear()
    return domain.close()
  }, 'auto-memory: close storage domain')

  const defaultModel = () => ctx.get('agentDefaultModel')
  const currentRoute = (session) => resolveExtractionRoute({ config, session, agentDefaultModel: defaultModel() })
  const backfillSnapshot = () => ({
    running: backfill.running,
    startedAt: backfill.startedAt,
    finishedAt: backfill.finishedAt,
    totalSessions: backfill.totalSessions,
    processedSessions: backfill.processedSessions,
    totalChunks: backfill.totalChunks,
    processedChunks: backfill.processedChunks,
    currentTitle: backfill.currentTitle,
    added: backfill.added,
    updated: backfill.updated,
    deleted: backfill.deleted,
    skipped: backfill.skipped,
    stale: backfill.stale,
    failedChunks: backfill.failedChunks,
    lastError: backfill.lastError,
  })

  const stateSnapshot = () => {
    // An explicit config pair is the only route known before a turn exists.
    // Otherwise the real route is whichever session model produced the latest
    // reviewed turn, which the last-run record carries once a review has run.
    const configured = config.provider !== '' && config.model !== ''
      ? { provider: config.provider, model: config.model }
      : null
    const unlimited = config.maxMemories === 0
    return {
      memories: store.allPublic(),
      // `capacity` stays a positive display number for older clients that do
      // not know `unlimited`; the new panel reads `unlimited` and shows
      // "No limit". A finite configured cap is returned unchanged.
      stats: {
        ...store.stats(),
        capacity: unlimited ? 1_000_000 : config.maxMemories,
        unlimited,
      },
      auto: {
        enabled: store.enabled,
        running: activeExtractions.size > 0 || backfill.running,
        lastRun: store.lastRun,
      },
      backfill: backfillSnapshot(),
      model: publicModelLabel(configured),
      config: {
        maxMemories: config.maxMemories,
        maxContentChars: config.maxContentChars,
        maxInjected: config.maxInjected,
      },
    }
  }

  // --- Relevant memory injection, as hidden runtime context on every step. ---
  ctx.systemPrompt.context({
    name: PROMPT_CONTEXT_NAME,
    order: 140,
    required: false,
    interpolate: false,
    text: (assembly) => {
      try {
        const session = assembly?.agent?.session ?? assembly?.session
        if (session === undefined || session === null || !isEligibleSession(session)) return ''
        if (!store.enabled) return ''
        const key = assembly?.agent?.id ?? session.id
        let query = lastQueries.get(key)
        if (query === undefined || query.length === 0) {
          const messages = assembly?.agent?.session?.deriveMessages?.() ?? session.deriveMessages?.() ?? []
          query = latestHumanText(messages)
        }
        if (query === undefined || query.length === 0) return ''
        const selected = store.retrieve(query.slice(-1500))
        return renderInjectionText(selected)
      } catch (error) {
        if (lifetime.signal.aborted) return ''
        if (!warned.has('inject')) {
          warned.add('inject')
          log(ctx, 'warn', `retrieving memories for prompt context failed: ${describeErrorForLog(error)}`)
        }
        return ''
      }
    },
  })

  // Remember the current human query as soon as it is claimed, before the
  // loop assembles the system prompt for that same step.
  ctx.on('agent/inbox/claimed', ({ agent, message }) => {
    try {
      if (message?.source?.kind !== 'user') return
      const text = extractText(message.content)
      if (text.length === 0) return
      const query = text.slice(-1500)
      lastQueries.set(agent.id, query)
      if (agent.session?.id !== undefined) lastQueries.set(agent.session.id, query)
    } catch (error) {
      log(ctx, 'warn', `recording the current query failed: ${describeErrorForLog(error)}`)
    }
  })
  ctx.on('agent/disposed', ({ agent }) => {
    lastQueries.delete(agent.id)
    if (agent.session?.id !== undefined) lastQueries.delete(agent.session.id)
  })

  // --- Per-turn automatic extraction. ---
  ctx.on('session/event', (session, event) => {
    try {
      if (session === undefined || event === undefined) return
      const key = session.id
      if (event.type === 'turn/start') {
        activeTurns.delete(key)
        if (isEligibleSession(session)) activeTurns.set(key, { turn: event.data.turn, events: [] })
        return
      }
      if (event.type === 'user/message' || event.type === 'assistant/message') {
        const active = activeTurns.get(key)
        if (active === undefined) return
        if (event.type === 'assistant/message' && active.events.length >= 240) return
        active.events.push(event)
        return
      }
      if (event.type !== 'turn/end') return
      const active = activeTurns.get(key)
      activeTurns.delete(key)
      if (!isEligibleSession(session)) return
      if (event.data?.reason?.kind !== 'completed') return
      if (!store.enabled) return
      const turn = event.data.turn
      void handleTurn(session, turn, event, active).catch((error) => {
        log(ctx, 'warn', `turn processing failed unexpectedly: ${describeErrorForLog(error)}`)
      })
    } catch (error) {
      log(ctx, 'warn', `session event handling failed: ${describeErrorForLog(error)}`)
    }
  })

  async function eventsForTurn(session, turn, endEvent, active) {
    if (active !== undefined && active.turn === turn) return active.events
    // The plugin may have been reloaded mid-turn. Read a bounded tail and locate
    // the last matching turn boundary rather than scanning the whole log.
    try {
      const endSeq = Number(endEvent?.seq)
      if (!Number.isSafeInteger(endSeq) || endSeq < 0) return []
      const from = Math.max(0, endSeq - 260)
      const events = await session.readEvents(from, endSeq + 1)
      let start = -1
      for (let i = 0; i < events.length; i++) {
        if (events[i].type === 'turn/start' && events[i].data?.turn === turn) start = i
      }
      if (start < 0) return []
      return events.slice(start).filter((event) => event.type === 'user/message' || event.type === 'assistant/message')
    } catch {
      return []
    }
  }

  async function handleTurn(session, turn, endEvent, active) {
    const events = await eventsForTurn(session, turn, endEvent, active)
    if (events.length === 0) return
    await processExtraction(session, turn, events)
  }

  async function processExtraction(session, turn, events) {
    if (!store.enabled) return
    const transcript = collectTurnTranscript(events, {
      maxTranscriptChars: config.maxTranscriptChars,
      minUserChars: config.minUserChars,
    })
    if (!transcript.eligible) return
    const task = Symbol('auto-memory-extraction')
    activeExtractions.add(task)
    const sessionId = String(session.id)
    let route = null
    const modelLabel = () => publicModelLabel(route)
    try {
      route = currentRoute(session)
      if (route === null) {
        throw new ExtractionError('NO_EXTRACTION_ROUTE', 'No model route is available for automatic memory extraction.')
      }
      const totalMemories = store.table.size
      const promptMemories = store.forPrompt(config.maxPromptMemories)
      // Remember which revision of each shown memory the model is reasoning
      // about. Manual edits or another extraction in flight invalidate it.
      const expectedVersions = store.snapshotVersions(promptMemories)
      const prompt = buildExtractionPrompt({
        entries: transcript.entries,
        memories: promptMemories,
        totalMemories,
        config,
      })
      const raw = await callExtractionModel({
        llm: ctx.llm,
        config,
        route,
        system: prompt.system,
        user: prompt.user,
        signal: lifetime.signal,
      })
      if (lifetime.signal.aborted || !store.enabled) return
      const parsed = parseExtractionResponse(raw, config.maxOperations)
      if (parsed.ignored > 0) {
        log(ctx, 'info', `ignored ${parsed.ignored} invalid/non-actionable memory operation(s) for ${sessionId}#${turn}`)
      }
      const counts = await store.applyExtraction(parsed.operations, { sessionId, turn, expectedVersions })
      const at = Date.now()
      await store.recordLastRun({
        at,
        status: 'ok',
        ...counts,
        sessionId,
        turn,
        ...(modelLabel() !== null ? { model: modelLabel() } : {}),
        ...(counts.capacityReached ? { code: 'capacity' } : {}),
      })
      log(ctx, 'info', `turn ${sessionId}#${turn}: +${counts.added} ~${counts.updated} -${counts.deleted} skipped ${counts.skipped} (stale ${counts.stale})`)
    } catch (error) {
      if (lifetime.signal.aborted) return
      const info = describeExtractionError(error)
      try {
        await store.recordLastRun({
          at: Date.now(),
          status: 'error',
          added: 0,
          updated: 0,
          deleted: 0,
          skipped: 0,
          sessionId,
          turn,
          ...(modelLabel() !== null ? { model: modelLabel() } : {}),
          code: info.code,
          message: info.message,
        })
      } catch (recordError) {
        log(ctx, 'warn', `recording extraction failure failed: ${describeErrorForLog(recordError)}`)
      }
      log(ctx, 'warn', `automatic extraction failed for ${sessionId}#${turn}: ${info.message}`)
    } finally {
      activeExtractions.delete(task)
    }
  }

  // --- Explicit, background history backfill. ---
  function startBackfill(triggerSession, options = {}) {
    if (backfill.running) return { started: false, backfill: backfillSnapshot() }
    const route = currentRoute(triggerSession)
    if (route === null) {
      throw new MemoryError('no_model', 'No model route is available for history backfill.', 400)
    }
    const controller = new AbortController()
    Object.assign(backfill, {
      running: true,
      startedAt: Date.now(),
      finishedAt: null,
      totalSessions: 0,
      processedSessions: 0,
      totalChunks: 0,
      processedChunks: 0,
      currentTitle: null,
      added: 0,
      updated: 0,
      deleted: 0,
      skipped: 0,
      stale: 0,
      failedChunks: 0,
      lastError: null,
      controller,
    })
    const triggerSessionId = triggerSession?.id === undefined ? null : String(triggerSession.id)
    const limitSessions = Number.isInteger(options.limitSessions) && options.limitSessions > 0
      ? options.limitSessions
      : undefined
    void runBackfill({ route, controller, triggerSessionId, limitSessions }).catch((error) => {
      log(ctx, 'warn', `history backfill failed unexpectedly: ${describeErrorForLog(error)}`)
    })
    return { started: true, backfill: backfillSnapshot() }
  }

  async function runBackfill({ route, controller, triggerSessionId, limitSessions }) {
    const signal = AbortSignal.any([lifetime.signal, controller.signal])
    const model = publicModelLabel(route)
    let fatalError = null
    try {
      const plan = collectBackfillPlan({
        excludeSessionIds: triggerSessionId === null ? [] : [triggerSessionId],
        limitSessions,
        maxTurnChars: config.maxTranscriptChars,
      })
      backfill.totalSessions = plan.totalSessions
      backfill.totalChunks = plan.totalChunks
      if (plan.warnings.length > 0) {
        log(ctx, 'warn', `history backfill skipped unreadable sessions: ${plan.warnings.slice(0, 3).join('; ')}`)
      }
      log(ctx, 'info', `history backfill started: ${plan.totalSessions} sessions, ${plan.totalChunks} chunks`)
      let consecutiveFailures = 0
      for (let sessionIndex = 0; sessionIndex < plan.sessions.length; sessionIndex++) {
        const session = plan.sessions[sessionIndex]
        backfill.currentTitle = session.title
        for (let chunkIndex = 0; chunkIndex < session.chunks.length; chunkIndex++) {
          if (signal.aborted) throw new ExtractionError('BACKFILL_ABORTED', 'History backfill was cancelled.')
          const chunk = session.chunks[chunkIndex]
          let parsed = null
          let failure = null
          let expectedVersions = null
          for (let attempt = 0; attempt < 2; attempt++) {
            if (signal.aborted) break
            try {
              const promptMemories = store.forPrompt(config.maxPromptMemories)
              expectedVersions = store.snapshotVersions(promptMemories)
              const prompt = buildExtractionPrompt({
                entries: chunk.entries,
                memories: promptMemories,
                totalMemories: store.table.size,
                config,
              })
              const raw = await callExtractionModel({
                llm: ctx.llm,
                config,
                route,
                system: prompt.system,
                user: prompt.user,
                signal,
              })
              parsed = parseExtractionResponse(raw, config.maxOperations)
              failure = null
              break
            } catch (error) {
              if (signal.aborted) break
              failure = error
              if (attempt === 0) await new Promise((resolve) => setTimeout(resolve, 800))
            }
          }
          if (signal.aborted) throw new ExtractionError('BACKFILL_ABORTED', 'History backfill was cancelled.')
          if (parsed === null) {
            consecutiveFailures++
            backfill.failedChunks++
            backfill.processedChunks++
            const info = describeExtractionError(failure)
            backfill.lastError = {
              sessionId: session.id,
              title: session.title,
              chunk: chunkIndex + 1,
              code: info.code,
              message: info.message,
            }
            log(ctx, 'warn', `history backfill chunk ${chunkIndex + 1}/${session.chunks.length} of ${session.id} failed: ${info.message}`)
            if (consecutiveFailures >= 3) {
              throw new ExtractionError('BACKFILL_ABORTED', `Stopped after 3 consecutive failed chunks: ${info.message}`)
            }
            continue
          }
          consecutiveFailures = 0
          if (parsed.ignored > 0) {
            log(ctx, 'info', `history backfill ignored ${parsed.ignored} invalid operation(s) from ${session.id}`)
          }
          const counts = await store.applyExtraction(parsed.operations, { sessionId: session.id, expectedVersions })
          backfill.added += counts.added
          backfill.updated += counts.updated
          backfill.deleted += counts.deleted
          backfill.skipped += counts.skipped
          backfill.stale += counts.stale
          if (counts.capacityReached && config.maxMemories > 0) {
            log(ctx, 'warn', `history backfill reached the ${config.maxMemories}-memory limit; some new facts were not saved`)
          }
          backfill.processedChunks++
        }
        backfill.processedSessions = sessionIndex + 1
      }
    } catch (error) {
      fatalError = error
      backfill.lastError = {
        sessionId: null,
        title: backfill.currentTitle,
        chunk: null,
        code: signal.aborted ? 'backfill_aborted' : 'backfill_failed',
        message: describeErrorForLog(error),
      }
      log(ctx, 'warn', `history backfill stopped: ${describeErrorForLog(error)}`)
    } finally {
      backfill.finishedAt = Date.now()
      backfill.currentTitle = null
      backfill.running = false
      backfill.controller = null
    }
    if (lifetime.signal.aborted) return
    const failed = backfill.failedChunks
    const status = fatalError === null && failed === 0 ? 'ok' : 'error'
    try {
      await store.recordLastRun({
        at: backfill.finishedAt ?? Date.now(),
        status,
        added: backfill.added,
        updated: backfill.updated,
        deleted: backfill.deleted,
        skipped: backfill.skipped,
        stale: backfill.stale,
        model,
        ...(status === 'error'
          ? {
              code: 'backfill_failed',
              message: fatalError !== null
                ? `History backfill stopped: ${describeErrorForLog(fatalError)}`
                : `${failed} of ${backfill.processedChunks} conversation chunks failed during history backfill; run backfill again to retry.`,
            }
          : {}),
      })
    } catch (error) {
      log(ctx, 'warn', `recording history backfill result failed: ${describeErrorForLog(error)}`)
    }
    log(ctx, 'info', `history backfill finished: ${backfill.processedSessions}/${backfill.totalSessions} sessions, ${backfill.processedChunks}/${backfill.totalChunks} chunks, +${backfill.added} ~${backfill.updated} -${backfill.deleted} skipped ${backfill.skipped} (stale ${backfill.stale}), failed ${failed}`)
  }

  // --- Model-facing memory tool. ---
  ctx.tools.register({
    name: 'memory',
    host: 'independent',
    description: MEMORY_TOOL_DESCRIPTION,
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        action: {
          type: 'string',
          enum: ['list', 'search', 'add', 'update', 'delete', 'stats', 'backfill', 'backfill_status'],
          description: 'Operation to perform. Use list/search/stats to read, add/update to change, delete only when the user explicitly asks to forget something, backfill only when the user explicitly asks to remember/rebuild memories from earlier conversations, and backfill_status to read its progress.',
        },
        id: {
          type: 'string',
          description: 'Exact memory id, required for update and delete; obtain it from list or search.',
        },
        query: {
          type: 'string',
          description: 'Text to match for list/search. Search terms may be Chinese or English.',
        },
        content: {
          type: 'string',
          description: 'Standalone memory text for add, or replacement text for update. Keep it concise and factual; never include credentials.',
        },
        category: {
          type: 'string',
          enum: [...CATEGORIES],
          description: 'Memory category; defaults to other for add.',
        },
        pinned: {
          type: 'boolean',
          description: 'Pinned memories are always preferred for injection and are protected from automatic deletion. Set true/false when adding or updating.',
        },
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: 100,
          description: 'Maximum results for list/search (default 30).',
        },
        maxSessions: {
          type: 'integer',
          minimum: 1,
          maximum: 1000,
          description: 'For backfill only: optional cap on how many earlier sessions to process, useful for a trial run. Omit to process all eligible sessions.',
        },
      },
      required: ['action'],
    },
    output: {
      schema: MEMORY_TOOL_OUTPUT,
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
    },
    presentCall: (args) => {
      const action = typeof args?.action === 'string' ? args.action : 'list'
      const kind = action === 'delete' ? 'delete'
        : action === 'add' || action === 'update' ? 'edit'
          : action === 'search' ? 'search' : 'read'
      return { card: 'generic', title: `Memory: ${action}`, kind }
    },
    async execute(args, _exec) {
      if (args === null || typeof args !== 'object' || Array.isArray(args)) {
        throw new MemoryError('invalid_request', 'Memory tool arguments must be an object.')
      }
      const action = typeof args.action === 'string' ? args.action.trim().toLowerCase() : ''
      if (action === 'list' || action === 'search') {
        const query = typeof args.query === 'string' ? args.query.trim() : ''
        if (action === 'search' && query.length === 0) {
          throw new MemoryError('invalid_request', 'Search requires a non-empty query.')
        }
        let category
        if (args.category !== undefined && args.category !== null && args.category !== 'all') {
          category = parseCategory(args.category)
        }
        const limit = readToolLimit(args.limit)
        const result = store.list({ query, category, limit })
        return { ok: true, action, total: result.total, memories: result.memories }
      }
      if (action === 'add') {
        const category = args.category === undefined || args.category === null ? 'other' : parseCategory(args.category)
        const memory = await store.createManual({
          content: args.content,
          category,
          pinned: args.pinned === true,
          sourceSessionId: typeof _exec?.agent?.id === 'string' ? _exec.agent.id : undefined,
        })
        return { ok: true, action, memory }
      }
      if (action === 'update') {
        if (typeof args.id !== 'string' || args.id.length === 0) {
          throw new MemoryError('invalid_request', 'update requires a memory id.')
        }
        const patch = {}
        if (args.content !== undefined) patch.content = args.content
        if (args.category !== undefined) patch.category = parseCategory(args.category)
        if (args.pinned !== undefined) {
          if (typeof args.pinned !== 'boolean') throw new MemoryError('invalid_request', 'pinned must be a boolean.')
          patch.pinned = args.pinned
        }
        if (Object.keys(patch).length === 0) {
          throw new MemoryError('invalid_request', 'update requires at least one of content, category, or pinned.')
        }
        const memory = await store.updateManual(args.id, patch)
        return { ok: true, action, memory }
      }
      if (action === 'delete') {
        if (typeof args.id !== 'string' || args.id.length === 0) {
          throw new MemoryError('invalid_request', 'delete requires a memory id.')
        }
        await store.deleteManual(args.id)
        return { ok: true, action, id: args.id, deleted: true }
      }
      if (action === 'stats') {
        return {
          ok: true,
          action,
          ...store.stats(),
          capacity: config.maxMemories > 0 ? config.maxMemories : null,
          unlimited: config.maxMemories === 0,
          enabled: store.enabled,
          lastRun: store.lastRun,
          backfill: backfillSnapshot(),
        }
      }
      if (action === 'backfill') {
        const limitSessions = readBackfillSessions(args.maxSessions)
        const result = startBackfill(_exec?.agent?.session ?? null, { limitSessions })
        return { ok: true, action, started: result.started, backfill: result.backfill }
      }
      if (action === 'backfill_status') {
        return { ok: true, action, backfill: backfillSnapshot() }
      }
      throw new MemoryError('invalid_action', 'Unknown memory action. Use list, search, add, update, delete, stats, backfill, or backfill_status.')
    },
  })

  // --- Owner-only HTTP API used by the browser panel. ---
  const webServer = ctx.get('webServer')
  if (webServer !== undefined && webServer !== null && typeof webServer.register === 'function') {
    ctx.effect(() => webServer.register({
      kind: 'prefix',
      path: API_PREFIX,
      auth: 'required',
      handler: async (req, res, peer) => {
        try {
          if (peer?.principal?.kind !== 'owner') {
            sendError(res, 403, 'forbidden', 'Owner access is required to manage memory.')
            return
          }
          const pathname = new URL(String(req.url), 'http://localhost').pathname
          const action = pathname.slice(API_PREFIX.length).replace(/^\/+|\/+$/gu, '')
          if (action === 'state') {
            if (req.method !== 'GET') {
              res.statusCode = 405
              res.setHeader('allow', 'GET')
              res.end()
              return
            }
            sendJson(res, 200, { ok: true, ...stateSnapshot() })
            return
          }
          if (!['create', 'update', 'delete', 'settings', 'backfill'].includes(action)) {
            sendError(res, 404, 'not_found', 'Unknown memory API endpoint.')
            return
          }
          if (req.method !== 'POST') {
            res.statusCode = 405
            res.setHeader('allow', 'POST')
            res.end()
            return
          }
          const body = await readJsonBody(req)
          if (action === 'create') {
            if (typeof body.content !== 'string') throw new MemoryError('invalid_content', 'Memory content must be text.')
            let category = 'other'
            if (body.category !== undefined && body.category !== null && body.category !== '') {
              category = parseCategory(body.category)
            }
            if (body.pinned !== undefined && typeof body.pinned !== 'boolean') {
              throw new MemoryError('invalid_request', 'pinned must be a boolean.')
            }
            await store.createManual({ content: body.content, category, pinned: body.pinned === true })
          } else if (action === 'update') {
            if (typeof body.id !== 'string' || body.id.length === 0) {
              throw new MemoryError('not_found', 'Memory was not found.', 404)
            }
            const patch = {}
            if (body.content !== undefined) patch.content = body.content
            if (body.category !== undefined) patch.category = parseCategory(body.category)
            if (body.pinned !== undefined) {
              if (typeof body.pinned !== 'boolean') throw new MemoryError('invalid_request', 'pinned must be a boolean.')
              patch.pinned = body.pinned
            }
            if (Object.keys(patch).length === 0) throw new MemoryError('invalid_request', 'No memory fields to update.')
            await store.updateManual(body.id, patch)
          } else if (action === 'delete') {
            if (typeof body.id !== 'string' || body.id.length === 0) {
              throw new MemoryError('not_found', 'Memory was not found.', 404)
            }
            await store.deleteManual(body.id)
          } else if (action === 'settings') {
            if (typeof body.enabled !== 'boolean') throw new MemoryError('invalid_request', 'enabled must be a boolean.')
            await store.setEnabled(body.enabled)
          } else if (action === 'backfill') {
            const limitSessions = readBackfillSessions(body.maxSessions)
            startBackfill(undefined, { limitSessions })
          }
          sendJson(res, 200, { ok: true, ...stateSnapshot() })
        } catch (error) {
          if (error instanceof MemoryError) {
            sendError(res, error.status, error.code, error.message)
            return
          }
          if (lifetime.signal.aborted) {
            sendError(res, 503, 'unavailable', 'Auto memory is shutting down.')
            return
          }
          log(ctx, 'error', `HTTP API failed: ${describeErrorForLog(error)}`)
          sendError(res, 500, 'internal_error', 'The memory operation failed unexpectedly.')
        }
      },
    }), 'auto-memory: HTTP API')
  }
}
