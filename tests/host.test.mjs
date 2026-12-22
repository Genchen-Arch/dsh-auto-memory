import test from 'node:test'
import assert from 'node:assert/strict'

import { apply } from '../index.js'

class FakeTable {
  constructor() {
    this.map = new Map()
  }
  get(key) { return this.map.get(key) }
  entries() { return this.map.entries() }
  get size() { return this.map.size }
  async put(key, value) { this.map.set(key, structuredClone(value)) }
  async delete(key) { return this.map.delete(key) }
}

class FakeDomain {
  constructor() {
    this.memories = new FakeTable()
    this.globalValue = { version: 1, enabled: true, lastRun: null }
    this.global = {
      get: () => this.globalValue,
      set: async (value) => { this.globalValue = structuredClone(value) },
    }
  }
  table(name) {
    assert.equal(name, 'memories')
    return this.memories
  }
  async close() {}
}

async function waitFor(predicate, timeoutMs = 2000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (predicate()) return
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
  throw new Error('Timed out waiting for the host extraction to finish')
}

test('Host extraction snapshots revisions before awaiting the model and skips stale edits', async () => {
  const domain = new FakeDomain()
  let tool
  let created
  let modelStarted
  let releaseModel
  const started = new Promise((resolve) => { modelStarted = resolve })
  const gate = new Promise((resolve) => { releaseModel = resolve })
  const handlers = new Map()
  const disposers = []
  const logs = []
  const ctx = {
    storageDomain: { open: async () => domain },
    systemPrompt: { context: () => () => {} },
    tools: { register: (registration) => { tool = registration; return () => {} } },
    get: (name) => name === 'agentDefaultModel'
      ? { currentSelection: () => ({ provider: 'test-provider', model: 'test-model' }) }
      : undefined,
    effect: (fn) => {
      const disposer = fn()
      if (typeof disposer === 'function') disposers.push(disposer)
      return () => {}
    },
    on: (name, handler) => {
      handlers.set(name, handler)
      return () => {}
    },
    logger: { info: (message) => logs.push(message), warn: (message) => logs.push(message), error: (message) => logs.push(message) },
    llm: {
      async prepareCall(config) {
        return {
          config,
          async *stream() {
            modelStarted()
            await gate
            yield {
              type: 'text-delta',
              index: 0,
              text: JSON.stringify({
                operations: [{ op: 'update', id: created.id, content: '用户喜欢喝无糖乌龙茶。', category: 'preference' }],
              }),
            }
            yield { type: 'finish', reason: { kind: 'stop' } }
          },
        }
      },
    },
  }

  try {
    await apply(ctx, {})
    const added = await tool.execute({ action: 'add', content: '用户喜欢喝乌龙茶。', category: 'preference' }, {})
    created = added.memory
    const session = { id: 'session-host-regression', header: { origin: 'main' } }
    const onEvent = handlers.get('session/event')
    onEvent(session, { type: 'turn/start', data: { turn: 1 } })
    onEvent(session, {
      type: 'user/message',
      data: { source: { kind: 'user' }, content: [{ type: 'text', text: '请记住我喜欢喝乌龙茶。' }] },
    })
    onEvent(session, { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } })
    await started

    // The model is still running on its snapshot; the user corrects the memory.
    await tool.execute({ action: 'update', id: created.id, content: '用户已经不再喝茶。' }, {})
    releaseModel()
    await waitFor(() => domain.globalValue.lastRun !== null)

    assert.equal(domain.memories.get(created.id).content, '用户已经不再喝茶。')
    const lastRun = domain.globalValue.lastRun
    assert.equal(lastRun.status, 'ok', JSON.stringify({ lastRun, logs }))
    assert.equal(lastRun.updated, 0)
    assert.equal(lastRun.stale, 1)
    assert.equal(lastRun.skipped, 1)
  } finally {
    releaseModel()
    for (const dispose of disposers) await dispose()
  }
})
