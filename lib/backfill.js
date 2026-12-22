/**
 * Read historical DSH Sessions and build bounded conversation chunks for the
 * backfill job. This module is deliberately independent of the live Session
 * services: earlier Sessions may be cold, and the persisted v4 JSONL files are
 * the source of truth for what the user actually said.
 *
 * Eligibility:
 * - ordinary (not subagent / side / delegated) sessions only;
 * - archived sessions and the session that triggered the backfill are excluded;
 * - sessions without a direct human message are skipped;
 * - all turns with human text are included, in file order (including a final
 *   incomplete turn in a frozen historical session).
 */

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import { collectTurnTranscript } from './core.js'

/** Soft character budget for one backfill model call. */
export const DEFAULT_BACKFILL_CHUNK_CHARS = 8000
/** Per-turn input budget before chunks are assembled. */
export const DEFAULT_BACKFILL_TURN_CHARS = 6000

function asStringArray(value) {
  return Array.isArray(value) ? value.filter((item) => typeof item === 'string') : []
}

/**
 * Read archived session ids from the workspace storage domain. Missing or
 * malformed archive state simply means "nothing archived".
 * @param {string} homeDir DSH_HOME
 * @returns {Set<string>} archived ids
 */
export function readArchivedSessionIds(homeDir) {
  try {
    const file = path.join(homeDir, 'storages', 'workspace.json')
    if (!fs.existsSync(file)) return new Set()
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'))
    return new Set([
      ...asStringArray(parsed?.global?.archivedSessionIds),
      ...asStringArray(parsed?.tables?.workspaces?.archivedSessionIds),
    ])
  } catch {
    return new Set()
  }
}

/**
 * Parse one plain-text v4 JSONL Session log.
 * @param {string} raw decoded log text
 * @returns {{header: any|null, events: any[], title: string}} parsed session
 */
export function parseSessionText(raw) {
  let header = null
  const events = []
  let title = ''
  for (const line of String(raw).split(/\r?\n/)) {
    if (line.length === 0) continue
    let event
    try {
      event = JSON.parse(line)
    } catch {
      continue
    }
    if (event === null || typeof event !== 'object') continue
    if (event.type === 'session') {
      header = event
      continue
    }
    if (event.type === 'session/title' && typeof event.data?.title === 'string') title = event.data.title
    if (typeof event.type === 'string') events.push(event)
  }
  return { header, events, title }
}

function isEligibleHeader(header) {
  if (header === null || typeof header !== 'object' || typeof header.id !== 'string') return false
  if (header.origin === 'subagent' || header.origin === 'side') return false
  if ((header.delegationDepth ?? 0) > 0) return false
  return true
}

/**
 * Turn a parsed Session into one or more bounded chunks of user/assistant
 * transcript entries, suitable for buildExtractionPrompt().
 * @param {{header: any|null, events: any[], title?: string}} parsed parsed session
 * @param {{maxChars?: number, maxTurnChars?: number, minUserChars?: number}} [options] limits
 * @returns {{id: string, title: string, createdAt: number|null, chunks: {entries: {role: 'user'|'assistant', text: string}[], chars: number, turns: number}[], userTurns: number, totalChars: number} | null} session chunks
 */
export function buildSessionChunks(parsed, options = {}) {
  const header = parsed?.header
  if (!isEligibleHeader(header)) return null
  const maxChars = Math.max(2000, options.maxChars ?? DEFAULT_BACKFILL_CHUNK_CHARS)
  const maxTurnChars = Math.max(1000, options.maxTurnChars ?? DEFAULT_BACKFILL_TURN_CHARS)
  const minUserChars = options.minUserChars ?? 1

  const turns = []
  let current = null
  const closeTurn = () => {
    if (current !== null && current.length > 0) {
      if (current.some((event) => event.type === 'user/message' && event.data?.source?.kind === 'user')) turns.push(current)
    }
    current = null
  }
  for (const event of parsed.events) {
    if (event.type === 'turn/start') {
      closeTurn()
      current = [event]
      continue
    }
    if (current === null) continue
    if (event.type === 'user/message' || event.type === 'assistant/message') current.push(event)
    if (event.type === 'turn/end') closeTurn()
  }
  closeTurn()

  const transcripts = []
  for (const turnEvents of turns) {
    const transcript = collectTurnTranscript(turnEvents, { maxTranscriptChars: maxTurnChars, minUserChars })
    if (transcript.eligible) transcripts.push(transcript)
  }
  if (transcripts.length === 0) return null

  const chunks = []
  let entries = []
  let chars = 0
  let turnCount = 0
  const flush = () => {
    if (entries.length > 0) {
      chunks.push({ entries, chars, turns: turnCount })
      entries = []
      chars = 0
      turnCount = 0
    }
  }
  for (const transcript of transcripts) {
    const cost = transcript.entries.reduce((total, entry) => total + entry.text.length + 30, 0)
    if (entries.length > 0 && chars + cost > maxChars) flush()
    entries = entries.concat(transcript.entries)
    chars += cost
    turnCount++
    if (chars >= maxChars) flush()
  }
  flush()
  if (chunks.length === 0) return null

  let createdAt = Number.isFinite(header.createdAt) ? header.createdAt : null
  if (createdAt === null) {
    for (const event of parsed.events) {
      if (Number.isFinite(event.time)) {
        createdAt = event.time
        break
      }
    }
  }
  const firstUser = chunks[0].entries.find((entry) => entry.role === 'user')
  const title = (parsed.title && parsed.title.trim()) || (firstUser ? firstUser.text.replace(/\s+/g, ' ').trim().slice(0, 60) : '') || 'Untitled conversation'
  return {
    id: String(header.id),
    title,
    createdAt,
    chunks,
    userTurns: transcripts.length,
    totalChars: chunks.reduce((total, chunk) => total + chunk.chars, 0),
  }
}

/**
 * Discover and prepare every eligible historical Session under DSH_HOME.
 * @param {{homeDir?: string, excludeSessionIds?: Iterable<string>, maxChars?: number, maxTurnChars?: number, limitSessions?: number}} [options] discovery options
 * @returns {{sessions: {id: string, title: string, createdAt: number|null, chunks: any[], userTurns: number, totalChars: number}[], totalSessions: number, totalChunks: number, totalChars: number, skipped: Record<string, number>, warnings: string[]}} plan
 */
export function collectBackfillPlan(options = {}) {
  const homeDir = options.homeDir || process.env.DSH_HOME || path.join(os.homedir(), '.dsh')
  const exclude = new Set(options.excludeSessionIds ?? [])
  const archived = readArchivedSessionIds(homeDir)
  const skipped = { archived: 0, excluded: 0, ineligibleKind: 0, noHumanText: 0, unreadable: 0 }
  const warnings = []
  const sessions = []
  const root = path.join(homeDir, 'sessions')
  let wsDirs = []
  try {
    wsDirs = fs.readdirSync(root, { withFileTypes: true }).filter((entry) => entry.isDirectory())
  } catch {
    return { sessions: [], totalSessions: 0, totalChunks: 0, totalChars: 0, skipped, warnings }
  }
  for (const wsEntry of wsDirs) {
    const ws = path.join(root, wsEntry.name)
    let sessionDirs = []
    try {
      sessionDirs = fs.readdirSync(ws, { withFileTypes: true }).filter((entry) => entry.isDirectory())
    } catch {
      continue
    }
    for (const entry of sessionDirs) {
      const id = entry.name
      if (exclude.has(id) || archived.has(id)) {
        if (exclude.has(id)) skipped.excluded++
        else skipped.archived++
        continue
      }
      const dir = path.join(ws, id)
      let files = []
      try {
        files = fs.readdirSync(dir)
      } catch {
        skipped.unreadable++
        continue
      }
      const file = files.find((name) => name.endsWith('.zstd')) ?? files.find((name) => name.endsWith('.jsonl'))
      if (file === undefined) {
        skipped.unreadable++
        continue
      }
      let raw
      try {
        const data = fs.readFileSync(path.join(dir, file))
        raw = file.endsWith('.zstd') ? zlib.zstdDecompressSync(data).toString('utf8') : data.toString('utf8')
      } catch (error) {
        skipped.unreadable++
        warnings.push(`${id}: could not read session (${error instanceof Error ? error.message : String(error)})`)
        continue
      }
      const parsed = parseSessionText(raw)
      if (!isEligibleHeader(parsed.header)) {
        skipped.ineligibleKind++
        continue
      }
      if (archived.has(parsed.header.id) || exclude.has(parsed.header.id)) {
        if (archived.has(parsed.header.id)) skipped.archived++
        else skipped.excluded++
        continue
      }
      const session = buildSessionChunks(parsed, { maxChars: options.maxChars, maxTurnChars: options.maxTurnChars })
      if (session === null) {
        skipped.noHumanText++
        continue
      }
      sessions.push(session)
    }
  }
  sessions.sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0) || a.id.localeCompare(b.id))
  const limited = Number.isInteger(options.limitSessions) && options.limitSessions > 0
    ? sessions.slice(0, options.limitSessions)
    : sessions
  return {
    sessions: limited,
    totalSessions: limited.length,
    totalChunks: limited.reduce((total, session) => total + session.chunks.length, 0),
    totalChars: limited.reduce((total, session) => total + session.totalChars, 0),
    skipped,
    warnings,
  }
}
