/**
 * Durable memory store backed by the DSH storage-domain service.
 *
 * A tiny hand-written schema object is used in place of importing zod: the
 * domain runtime only calls `.parse` at the durable read boundary, and keeping
 * this bundle dependency-free lets Plugin Manager install it by linking a
 * workspace directory. Every mutation is serialized through one local queue so
 * read-modify-write operations cannot interleave even though LLM extraction
 * runs asynchronously.
 */

import { randomUUID } from 'node:crypto'
import {
  CATEGORIES,
  CONFIG_DEFAULTS,
  MemoryError,
  dedupeKey,
  findDuplicate,
  normalizeCategory,
  normalizeContent,
  searchMemories,
  selectMemories,
} from './core.js'

/** Domain name and table name persisted by the storage backend. */
export const DOMAIN_NAME = 'auto_memory'
export const MEMORY_TABLE = 'memories'
const STATE_VERSION = 1
const HARD_MAX_CONTENT = 1000

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function fail(message) {
  throw new TypeError(`auto-memory stored state: ${message}`)
}

function validateInteger(value, name, min = 0, max = Number.MAX_SAFE_INTEGER) {
  if (!Number.isSafeInteger(value) || value < min || value > max) fail(`${name} is invalid`)
  return value
}

/**
 * Validate one stored memory record and return a canonical copy.
 * @param {unknown} raw stored value
 * @returns {any} validated memory record
 */
export function validateMemoryRecord(raw) {
  if (!isRecord(raw)) fail('memory record must be an object')
  if (typeof raw.id !== 'string' || !/^mem_[a-z0-9]{6,32}$/u.test(raw.id)) fail('memory id is invalid')
  if (typeof raw.content !== 'string') fail('memory content must be text')
  const content = raw.content.trim()
  if (content.length === 0 || content.length > HARD_MAX_CONTENT) fail('memory content length is invalid')
  if (!CATEGORIES.includes(raw.category)) fail('memory category is invalid')
  if (typeof raw.pinned !== 'boolean') fail('memory pinned flag must be boolean')
  if (raw.origin !== 'auto' && raw.origin !== 'manual') fail('memory origin is invalid')
  const createdAt = validateInteger(raw.createdAt, 'createdAt')
  const updatedAt = validateInteger(raw.updatedAt, 'updatedAt')
  const record = {
    id: raw.id,
    content,
    category: raw.category,
    pinned: raw.pinned,
    origin: raw.origin,
    createdAt,
    updatedAt,
  }
  if (raw.sourceSessionId !== undefined) {
    if (typeof raw.sourceSessionId !== 'string' || raw.sourceSessionId.length > 200) fail('sourceSessionId is invalid')
    record.sourceSessionId = raw.sourceSessionId
  }
  return record
}

/**
 * Validate the stored domain global and return a canonical copy.
 * @param {unknown} raw stored value
 * @param {{version: number, enabled: boolean, lastRun: null|any}} [initialFallback] accepted raw-null fallback
 * @returns {{version: number, enabled: boolean, lastRun: null|any}} global state
 */
export function validateGlobal(raw, initialFallback) {
  if (raw === null && initialFallback !== undefined) return initialFallback
  if (!isRecord(raw)) fail('global must be an object')
  if (raw.version !== STATE_VERSION) fail('global version is unsupported')
  if (typeof raw.enabled !== 'boolean') fail('enabled must be boolean')
  let lastRun = null
  if (raw.lastRun !== null && raw.lastRun !== undefined) {
    const run = raw.lastRun
    if (!isRecord(run)) fail('lastRun must be an object or null')
    if (run.status !== 'ok' && run.status !== 'error') fail('lastRun.status is invalid')
    const at = validateInteger(run.at, 'lastRun.at')
    const counts = {}
    for (const key of ['added', 'updated', 'deleted', 'skipped']) {
      // Backfill aggregates across every processed chunk, so a long history can
      // legitimately exceed 10000 saved, updated, deleted, or skipped items.
      counts[key] = validateInteger(run[key] ?? 0, `lastRun.${key}`, 0, Number.MAX_SAFE_INTEGER)
    }
    lastRun = { at, status: run.status, ...counts }
    if (run.stale !== undefined) {
      lastRun.stale = validateInteger(run.stale, 'lastRun.stale', 0, Number.MAX_SAFE_INTEGER)
    }
    if (run.sessionId !== undefined) {
      if (typeof run.sessionId !== 'string' || run.sessionId.length > 200) fail('lastRun.sessionId is invalid')
      lastRun.sessionId = run.sessionId
    }
    if (run.turn !== undefined) lastRun.turn = validateInteger(run.turn, 'lastRun.turn', 0, 1_000_000)
    if (run.code !== undefined) {
      if (typeof run.code !== 'string' || run.code.length > 80) fail('lastRun.code is invalid')
      lastRun.code = run.code
    }
    if (run.model !== undefined) {
      if (typeof run.model !== 'string' || run.model.length > 200) fail('lastRun.model is invalid')
      lastRun.model = run.model
    }
    if (run.message !== undefined) {
      if (typeof run.message !== 'string' || run.message.length > 500) fail('lastRun.message is invalid')
      lastRun.message = run.message
    }
  }
  return { version: STATE_VERSION, enabled: raw.enabled, lastRun }
}

function makeSchema(parse) {
  return {
    parse,
    safeParse(value) {
      try {
        return { success: true, data: parse(value) }
      } catch (error) {
        return { success: false, error }
      }
    },
  }
}

/**
 * Build the storage-domain declaration. This follows the DomainSpec contract
 * (`name`, `version`, `tables[].valueSchema`, `global.schema`, `global.initial`).
 * @param {ReturnType<import('./core.js').normalizeConfig>} config normalized plugin config
 * @returns {any} domain spec
 */
export function createDomainSpec(config) {
  const initial = {
    version: STATE_VERSION,
    enabled: config.autoExtract,
    lastRun: null,
  }
  return {
    name: DOMAIN_NAME,
    version: 1,
    layout: 'single',
    global: {
      initial,
      schema: makeSchema((value) => validateGlobal(value, initial)),
    },
    tables: {
      [MEMORY_TABLE]: {
        valueSchema: makeSchema(validateMemoryRecord),
      },
    },
  }
}

function publicMemory(record) {
  return {
    id: record.id,
    content: record.content,
    category: record.category,
    pinned: record.pinned,
    origin: record.origin,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  }
}

function sortedMemories(records) {
  return [...records].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1
    if (b.updatedAt !== a.updatedAt) return b.updatedAt - a.updatedAt
    return a.id.localeCompare(b.id)
  })
}

/** Memory store over an opened `auto-memory` domain. */
export class MemoryStore {
  /**
   * @param {any} domain opened domain handle
   * @param {ReturnType<import('./core.js').normalizeConfig>} config normalized plugin config
   * @param {() => number} [clock] epoch-millisecond clock
   */
  constructor(domain, config, clock = Date.now) {
    this.domain = domain
    this.config = config
    this.clock = clock
    this.queue = Promise.resolve()
    // Opaque, in-memory revisions for optimistic concurrency checks. They only
    // need to live as long as this store instance: an extraction in flight when
    // the plugin reloads is aborted together with the old instance.
    this._versions = new Map()
    this._versionClock = 0
  }

  /** @returns {import('./core.js').CONFIG_DEFAULTS} */
  get configView() {
    return this.config
  }

  /** @returns {any} backing table */
  get table() {
    return this.domain.table(MEMORY_TABLE)
  }

  /** @returns {{version: number, enabled: boolean, lastRun: any}} stored global */
  get state() {
    return this.domain.global.get()
  }

  /** @returns {boolean} whether automatic extraction is enabled */
  get enabled() {
    return this.state.enabled
  }

  /** @returns {any|null} last extraction result */
  get lastRun() {
    return this.state.lastRun
  }

  /**
   * Run one mutation after every previously queued mutation has settled.
   * @template T
   * @param {() => Promise<T>} task mutation
   * @returns {Promise<T>} task result
   */
  enqueue(task) {
    const result = this.queue.then(task, task)
    this.queue = result.then(() => undefined, () => undefined)
    return result
  }

  _bumpVersion(id) {
    this._versionClock += 1
    this._versions.set(id, this._versionClock)
    return this._versionClock
  }

  /**
   * Capture the revisions of the memories shown to an extraction model.
   * Passing the returned map back to applyExtraction() prevents an older
   * model answer from overwriting a memory that changed while the call ran.
   * @param {Iterable<{id: string}>} memories memories included in the prompt
   * @returns {Map<string, number>} id to opaque revision
   */
  snapshotVersions(memories) {
    const snapshot = new Map()
    for (const memory of memories ?? []) {
      if (typeof memory?.id !== 'string') continue
      let version = this._versions.get(memory.id)
      if (version === undefined) version = this._bumpVersion(memory.id)
      snapshot.set(memory.id, version)
    }
    return snapshot
  }

  /** @returns {any[]} every stored memory, pinned first then most recently updated */
  all() {
    return sortedMemories(this.table.entries().map(([, record]) => record))
  }

  /** @returns {any[]} public view of every memory */
  allPublic() {
    return this.all().map(publicMemory)
  }

  /**
   * List or search memories for the tool and HTTP API.
   * @param {{query?: string, category?: string, limit?: number}} [options] filters
   * @returns {{total: number, memories: any[]}} total matches and the returned page
   */
  list(options = {}) {
    const limit = Math.max(1, Math.min(100, Number.isInteger(options.limit) ? options.limit : 50))
    const category = options.category === undefined || options.category === 'all' ? undefined : options.category
    let matches
    const query = typeof options.query === 'string' ? options.query.trim() : ''
    if (query.length > 0) matches = searchMemories([...this.table.entries()].map(([, record]) => record), query, 1000)
    else matches = this.all()
    if (category !== undefined) matches = matches.filter((memory) => memory.category === category)
    return { total: matches.length, memories: matches.slice(0, limit).map(publicMemory) }
  }

  /**
   * Memories worth considering for one extraction prompt, bounded by count.
   * @param {number} limit maximum memories to include
   * @returns {any[]} pinned first then newest
   */
  forPrompt(limit) {
    return sortedMemories(this.table.entries().map(([, record]) => record)).slice(0, Math.max(0, limit))
  }

  /**
   * Whether an optional finite storage cap is full. A configured
   * `maxMemories` of 0 means unlimited.
   * @param {number} size current number of stored memories
   * @returns {boolean} true only when a positive cap has been reached
   */
  capacityReached(size) {
    return this.config.maxMemories > 0 && size >= this.config.maxMemories
  }

  /** @returns {{total: number, pinned: number, auto: number, manual: number}} counts */
  stats() {
    const memories = this.all()
    return {
      total: memories.length,
      pinned: memories.filter((memory) => memory.pinned).length,
      auto: memories.filter((memory) => memory.origin === 'auto').length,
      manual: memories.filter((memory) => memory.origin === 'manual').length,
    }
  }

  /**
   * Pick memories to inject for a query.
   * @param {string} query current user query
   * @returns {any[]} selected public memories
   */
  retrieve(query) {
    return selectMemories(this.all(), query, this.config).map(publicMemory)
  }

  newId(working) {
    for (let attempt = 0; attempt < 20; attempt++) {
      const id = `mem_${randomUUID().replaceAll('-', '').slice(0, 10)}`
      if (!working.has(id)) return id
    }
    throw new MemoryError('internal_error', 'Could not allocate a memory id.', 500)
  }

  /**
   * Add a memory explicitly through the tool or UI. Exact duplicates are
   * rejected; unlike extraction, near-duplicates are allowed so the user can
   * keep two deliberately distinct nuances.
   * @param {{content: string, category?: string, pinned?: boolean, sourceSessionId?: string}} input fields
   * @returns {Promise<any>} created public memory
   */
  createManual(input) {
    return this.enqueue(async () => {
      const content = normalizeContent(input.content, this.config.maxContentChars)
      const category = normalizeCategory(input.category, 'other')
      if (typeof input.category === 'string' && input.category.trim() !== ''
        && normalizeCategory(input.category, '__invalid__') === '__invalid__') {
        throw new MemoryError('invalid_category', 'Category must be one of: ' + CATEGORIES.join(', '))
      }
      const working = new Map(this.table.entries())
      const key = dedupeKey(content)
      for (const memory of working.values()) {
        if (dedupeKey(memory.content) === key) {
          throw new MemoryError('duplicate', 'An identical memory already exists. Edit that memory instead.', 409)
        }
      }
      if (this.capacityReached(working.size)) {
        throw new MemoryError('capacity', `The memory limit (${this.config.maxMemories}) has been reached. Delete a memory first.`, 409)
      }
      const now = this.clock()
      const record = {
        id: this.newId(working),
        content,
        category,
        pinned: input.pinned === true,
        origin: 'manual',
        createdAt: now,
        updatedAt: now,
      }
      if (typeof input.sourceSessionId === 'string' && input.sourceSessionId.length > 0) {
        record.sourceSessionId = input.sourceSessionId.slice(0, 200)
      }
      await this.table.put(record.id, record)
      this._bumpVersion(record.id)
      return publicMemory(record)
    })
  }

  /**
   * Edit content, category, or pinned state through the tool or UI.
   * @param {string} id memory id
   * @param {{content?: string, category?: string, pinned?: boolean}} patch fields to change
   * @returns {Promise<any>} updated public memory
   */
  updateManual(id, patch) {
    return this.enqueue(async () => {
      if (typeof id !== 'string' || id.length === 0) throw new MemoryError('not_found', 'Memory was not found.', 404)
      const current = this.table.get(id)
      if (current === undefined) throw new MemoryError('not_found', 'Memory was not found.', 404)
      const next = { ...current }
      let changed = false
      if (patch.content !== undefined) {
        const content = normalizeContent(patch.content, this.config.maxContentChars)
        if (content !== current.content) {
          const key = dedupeKey(content)
          for (const memory of this.table.entries()) {
            if (memory[1].id !== id && dedupeKey(memory[1].content) === key) {
              throw new MemoryError('duplicate', 'Another memory already has the same content.', 409)
            }
          }
          next.content = content
          changed = true
        }
      }
      if (patch.category !== undefined) {
        if (typeof patch.category !== 'string' || normalizeCategory(patch.category, '__invalid__') === '__invalid__') {
          throw new MemoryError('invalid_category', 'Category must be one of: ' + CATEGORIES.join(', '))
        }
        const category = normalizeCategory(patch.category)
        if (category !== current.category) {
          next.category = category
          changed = true
        }
      }
      if (patch.pinned !== undefined) {
        if (typeof patch.pinned !== 'boolean') throw new MemoryError('invalid_request', 'pinned must be a boolean.')
        if (patch.pinned !== current.pinned) {
          next.pinned = patch.pinned
          changed = true
        }
      }
      if (!changed) return publicMemory(current)
      next.updatedAt = Math.max(this.clock(), current.updatedAt)
      await this.table.put(id, next)
      this._bumpVersion(id)
      return publicMemory(next)
    })
  }

  /**
   * Delete a memory explicitly. Pin state never blocks an explicit delete.
   * @param {string} id memory id
   * @returns {Promise<{id: string}>} deleted id
   */
  deleteManual(id) {
    return this.enqueue(async () => {
      if (typeof id !== 'string' || id.length === 0) throw new MemoryError('not_found', 'Memory was not found.', 404)
      const existed = await this.table.delete(id)
      if (!existed) throw new MemoryError('not_found', 'Memory was not found.', 404)
      this._bumpVersion(id)
      return { id }
    })
  }

  /**
   * Apply automatic add/update/delete operations with post-validation,
   * fuzzy deduplication, pin protection, and a capacity guard.
   * @param {readonly any[]} operations parsed model operations
   * @param {{sessionId?: string, turn?: number, expectedVersions?: Map<string, number>}} [meta] provenance and optional optimistic-concurrency snapshot
   * @returns {Promise<{added: number, updated: number, deleted: number, skipped: number, stale: number, capacityReached: boolean}>} applied counts
   */
  applyExtraction(operations, meta = {}) {
    return this.enqueue(async () => {
      const counts = { added: 0, updated: 0, deleted: 0, skipped: 0, stale: 0, capacityReached: false }
      if (!Array.isArray(operations)) return counts
      // Without expectedVersions, preserve the original direct-application
      // behavior for callers that already own serialization of the snapshot.
      const expected = meta.expectedVersions instanceof Map ? meta.expectedVersions : null
      const isStale = (record) => expected !== null
        && (!expected.has(record.id) || expected.get(record.id) !== this._versions.get(record.id))
      const working = new Map(this.table.entries())
      const now = this.clock()
      for (const op of operations) {
        if (op === null || typeof op !== 'object') {
          counts.skipped++
          continue
        }
        if (op.op === 'add') {
          let content
          try {
            content = normalizeContent(op.content, this.config.maxContentChars)
          } catch {
            counts.skipped++
            continue
          }
          const category = normalizeCategory(op.category)
          const duplicate = findDuplicate(working.values(), content, this.config.duplicateSimilarity)
          if (duplicate !== undefined) {
            if (dedupeKey(duplicate.content) === dedupeKey(content)) {
              counts.skipped++
              continue
            }
            if (isStale(duplicate)) {
              counts.skipped++
              counts.stale++
              continue
            }
            const next = {
              ...duplicate,
              content,
              category,
              updatedAt: Math.max(now, duplicate.updatedAt),
            }
            await this.table.put(duplicate.id, next)
            this._bumpVersion(duplicate.id)
            working.set(duplicate.id, next)
            counts.updated++
            continue
          }
          if (this.capacityReached(working.size)) {
            counts.skipped++
            counts.capacityReached = true
            continue
          }
          const record = {
            id: this.newId(working),
            content,
            category,
            pinned: false,
            origin: 'auto',
            createdAt: now,
            updatedAt: now,
            ...(typeof meta.sessionId === 'string' && meta.sessionId.length > 0
              ? { sourceSessionId: meta.sessionId.slice(0, 200) }
              : {}),
          }
          await this.table.put(record.id, record)
          this._bumpVersion(record.id)
          working.set(record.id, record)
          counts.added++
          continue
        }
        if (op.op === 'update') {
          const current = typeof op.id === 'string' ? working.get(op.id) : undefined
          if (current === undefined) {
            counts.skipped++
            if (expected !== null && expected.has(op.id)) counts.stale++
            continue
          }
          if (isStale(current)) {
            counts.skipped++
            counts.stale++
            continue
          }
          const next = { ...current }
          let changed = false
          if (op.content !== undefined) {
            let content
            try {
              content = normalizeContent(op.content, this.config.maxContentChars)
            } catch {
              counts.skipped++
              continue
            }
            if (dedupeKey(content) !== dedupeKey(current.content)) {
              const others = [...working.values()].filter((memory) => memory.id !== current.id)
              const duplicate = findDuplicate(others, content, this.config.duplicateSimilarity)
              if (duplicate !== undefined) {
                counts.skipped++
                continue
              }
              next.content = content
              changed = true
            }
          }
          if (op.category !== undefined) {
            const category = normalizeCategory(op.category, current.category)
            if (category !== current.category) {
              next.category = category
              changed = true
            }
          }
          if (!changed) {
            counts.skipped++
            continue
          }
          next.updatedAt = Math.max(now, current.updatedAt)
          await this.table.put(current.id, next)
          this._bumpVersion(current.id)
          working.set(current.id, next)
          counts.updated++
          continue
        }
        if (op.op === 'delete') {
          const current = typeof op.id === 'string' ? working.get(op.id) : undefined
          if (current === undefined) {
            counts.skipped++
            if (expected !== null && expected.has(op.id)) counts.stale++
            continue
          }
          if (isStale(current)) {
            counts.skipped++
            counts.stale++
            continue
          }
          if (current.pinned) {
            counts.skipped++
            continue
          }
          await this.table.delete(current.id)
          this._bumpVersion(current.id)
          working.delete(current.id)
          counts.deleted++
          continue
        }
        counts.skipped++
      }
      return counts
    })
  }

  /**
   * Persist one extraction outcome. Runs through the mutation queue so it
   * cannot race a settings toggle or another extraction completion.
   * @param {{at?: number, status: 'ok'|'error', added?: number, updated?: number, deleted?: number, skipped?: number, stale?: number, sessionId?: string, turn?: number, message?: string}} run outcome
   * @returns {Promise<any>} normalized last-run record
   */
  recordLastRun(run) {
    return this.enqueue(async () => {
      const at = Number.isFinite(run.at) ? Math.trunc(run.at) : this.clock()
      const lastRun = {
        at,
        status: run.status === 'error' ? 'error' : 'ok',
        added: Number.isFinite(run.added) ? Math.trunc(run.added) : 0,
        updated: Number.isFinite(run.updated) ? Math.trunc(run.updated) : 0,
        deleted: Number.isFinite(run.deleted) ? Math.trunc(run.deleted) : 0,
        skipped: Number.isFinite(run.skipped) ? Math.trunc(run.skipped) : 0,
      }
      if (Number.isFinite(run.stale) && run.stale > 0) lastRun.stale = Math.trunc(run.stale)
      if (typeof run.sessionId === 'string' && run.sessionId.length > 0) lastRun.sessionId = run.sessionId.slice(0, 200)
      if (Number.isFinite(run.turn)) lastRun.turn = Math.trunc(run.turn)
      if (typeof run.code === 'string' && run.code.length > 0) lastRun.code = run.code.slice(0, 80)
      if (typeof run.model === 'string' && run.model.length > 0) lastRun.model = run.model.slice(0, 200)
      if (typeof run.message === 'string' && run.message.length > 0) lastRun.message = run.message.slice(0, 500)
      const current = this.state
      await this.domain.global.set({ ...current, lastRun })
      return lastRun
    })
  }

  /**
   * Persist the automatic-extraction toggle.
   * @param {boolean} enabled next value
   * @returns {Promise<boolean>} saved value
   */
  setEnabled(enabled) {
    return this.enqueue(async () => {
      if (typeof enabled !== 'boolean') throw new MemoryError('invalid_request', 'enabled must be a boolean.')
      const current = this.state
      if (current.enabled !== enabled) {
        await this.domain.global.set({ ...current, enabled })
      }
      return enabled
    })
  }
}

export { CONFIG_DEFAULTS }
