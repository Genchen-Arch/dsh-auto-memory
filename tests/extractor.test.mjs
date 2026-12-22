import test from 'node:test'
import assert from 'node:assert/strict'

import { normalizeConfig } from '../lib/core.js'
import {
  ExtractionError,
  callExtractionModel,
  describeExtractionError,
  resolveExtractionRoute,
} from '../lib/extractor.js'

test('resolveExtractionRoute prefers explicit config, then the session header, then the profile default', () => {
  const base = normalizeConfig({})
  const explicit = normalizeConfig({ provider: 'custom', model: 'small' })
  assert.deepEqual(resolveExtractionRoute({ config: explicit, session: null, agentDefaultModel: null }), { provider: 'custom', model: 'small' })
  assert.deepEqual(resolveExtractionRoute({
    config: base,
    session: { requestHeader: () => ({ config: { provider: 'deepseek-account', model: 'deepseek-flash' } }) },
    agentDefaultModel: { currentSelection: () => ({ provider: 'profile', model: 'fallback' }) },
  }), { provider: 'deepseek-account', model: 'deepseek-flash' })
  assert.deepEqual(resolveExtractionRoute({
    config: base,
    session: { requestHeader: () => undefined },
    agentDefaultModel: { currentSelection: () => ({ provider: 'profile', model: 'fallback' }) },
  }), { provider: 'profile', model: 'fallback' })
  assert.equal(resolveExtractionRoute({ config: base, session: null, agentDefaultModel: null }), null)
  assert.equal(resolveExtractionRoute({ config: base, session: { requestHeader: () => { throw new Error('cold') } }, agentDefaultModel: { currentSelection: () => { throw new Error('cold') } } }), null)
})

test('describeExtractionError maps known failures to stable UI codes', () => {
  assert.deepEqual(describeExtractionError(new ExtractionError('EXTRACTION_TIMEOUT', 'Memory extraction timed out after 50 ms.')), { code: 'timeout', message: 'Memory extraction timed out after 50 ms.' })
  assert.deepEqual(describeExtractionError(new ExtractionError('invalid_model_output', 'bad json')), { code: 'invalid_output', message: 'bad json' })
  assert.equal(describeExtractionError(new ExtractionError('NO_EXTRACTION_ROUTE', 'none')).code, 'no_model')
  assert.equal(describeExtractionError(new Error('boom')).code, 'model_error')
  const shortened = describeExtractionError(new Error('x'.repeat(500))).message
  assert.ok(shortened.length <= 300 && shortened.length >= 290)
  assert.ok(shortened.endsWith('…'))
})

test('callExtractionModel prepares the route, picks least reasoning effort, and assembles text', async () => {
  let seenConfig
  let seenOptions
  const llm = {
    async prepareCall(config, _signal, configure) {
      const controls = configure(config, { reasoning: { efforts: [{ id: 'low' }, { id: 'high' }] } })
      seenConfig = controls
      return {
        config: { ...controls },
        async *stream(options) {
          seenOptions = options
          yield { type: 'block-start', index: 0, blockType: 'text' }
          yield { type: 'text-delta', index: 0, text: '{"operations":' }
          yield { type: 'text-delta', index: 0, text: '[]}' }
          yield { type: 'block-end', index: 0, block: { type: 'text', text: '{"operations":[]}' } }
          yield { type: 'finish', reason: { kind: 'stop' } }
        },
      }
    },
  }
  const config = normalizeConfig({ extractMaxTokens: 500 })
  const text = await callExtractionModel({
    llm,
    config,
    route: { provider: 'deepseek-account', model: 'deepseek-flash' },
    system: 'system prompt',
    user: 'user prompt',
  })
  assert.equal(text, '{"operations":[]}')
  assert.equal(seenConfig.reasoningEffort, 'low')
  assert.equal(seenConfig.maxTokens, 500)
  assert.equal(seenOptions.system, 'system prompt')
  assert.equal(seenOptions.messages[0].content[0].text, 'user prompt')
  assert.equal(seenOptions.thinking, undefined)
})

test('callExtractionModel rejects error finishes and empty text', async () => {
  const errorLlm = {
    async prepareCall(config) {
      return {
        config,
        async *stream() {
          yield { type: 'finish', reason: { kind: 'error', failure: { code: 'RATE_LIMIT', message: 'slow down' } } }
        },
      }
    },
  }
  await assert.rejects(() => callExtractionModel({
    llm: errorLlm,
    config: normalizeConfig({}),
    route: { provider: 'p', model: 'm' },
    system: 's',
    user: 'u',
  }), (error) => error.code === 'MODEL_ERROR' && /RATE_LIMIT/.test(error.message))

  const emptyLlm = {
    async prepareCall(config) {
      return {
        config,
        async *stream() {
          yield { type: 'finish', reason: { kind: 'stop' } }
        },
      }
    },
  }
  await assert.rejects(() => callExtractionModel({
    llm: emptyLlm,
    config: normalizeConfig({}),
    route: { provider: 'p', model: 'm' },
    system: 's',
    user: 'u',
  }), (error) => error.code === 'EMPTY_MODEL_OUTPUT')
})
