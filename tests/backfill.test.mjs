import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import {
  buildSessionChunks,
  collectBackfillPlan,
  parseSessionText,
  readArchivedSessionIds,
} from '../lib/backfill.js'

function line(value) {
  return JSON.stringify(value)
}

function human(text) {
  return { type: 'user/message', time: 1, data: { role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text }] } }
}

function assistant(text) {
  return { type: 'assistant/message', time: 2, data: { message: { role: 'assistant', content: [{ type: 'text', text }] } } }
}

function sessionLog({ id, createdAt = 1000, origin, depth, title, turns }) {
  const header = { type: 'session', version: 4, id, createdAt, cwd: 'C:\\work', isSeeded: false, ...(origin ? { origin } : {}), ...(depth ? { delegationDepth: depth } : {}) }
  const events = []
  if (title) events.push({ type: 'session/title', seq: 0, time: createdAt, data: { title } })
  for (let i = 0; i < turns.length; i++) {
    const turn = turns[i]
    events.push({ type: 'turn/start', seq: i * 10 + 1, time: createdAt + i, data: { turn: i + 1 } })
    if (turn.user) events.push({ ...human(turn.user), seq: i * 10 + 2 })
    if (turn.context) events.push({ type: 'user/message', seq: i * 10 + 3, data: { role: 'user', source: { kind: 'runtime-context' }, content: [{ type: 'text', text: turn.context }] } })
    if (turn.assistant) events.push({ ...assistant(turn.assistant), seq: i * 10 + 4 })
    if (turn.tool) events.push({ type: 'tool/result', seq: i * 10 + 5, data: { message: { role: 'tool', content: [{ type: 'text', text: turn.tool }] } } })
    events.push({ type: 'turn/end', seq: i * 10 + 6, time: createdAt + i, data: { turn: i + 1, reason: { kind: 'completed' } } })
  }
  return [line(header), ...events.map(line)].join('\n') + '\n'
}

test('parseSessionText and buildSessionChunks keep direct human/assistant text only', () => {
  const parsed = parseSessionText(sessionLog({
    id: 'session-a',
    title: 'A conversation',
    turns: [
      { user: '请记住我喜欢喝乌龙茶。', assistant: '好的。', context: 'Auto memory: injected note', tool: 'hidden tool output' },
    ],
  }))
  assert.equal(parsed.header.id, 'session-a')
  assert.equal(parsed.title, 'A conversation')
  const built = buildSessionChunks(parsed)
  assert.equal(built.id, 'session-a')
  assert.equal(built.title, 'A conversation')
  assert.equal(built.chunks.length, 1)
  assert.deepEqual(built.chunks[0].entries, [
    { role: 'user', text: '请记住我喜欢喝乌龙茶。' },
    { role: 'assistant', text: '好的。' },
  ])
  assert.ok(!JSON.stringify(built.chunks).includes('hidden tool output'))
  assert.ok(!JSON.stringify(built.chunks).includes('injected note'))
})

test('buildSessionChunks drops subagents and sessions without human text', () => {
  const sub = parseSessionText(sessionLog({ id: 'session-sub', origin: 'subagent', depth: 1, turns: [{ user: 'internal task' }] }))
  assert.equal(buildSessionChunks(sub), null)
  const side = parseSessionText(sessionLog({ id: 'session-side', origin: 'side', turns: [{ user: 'side chat' }] }))
  assert.equal(buildSessionChunks(side), null)
  const noUser = parseSessionText(sessionLog({ id: 'session-empty', turns: [{ context: 'only context' }] }))
  assert.equal(buildSessionChunks(noUser), null)
})

test('buildSessionChunks respects chunk budgets and preserves all human turns in order', () => {
  const long = '这是一段需要长期保存的用户事实。'.repeat(90)
  const parsed = parseSessionText(sessionLog({
    id: 'session-b',
    turns: [
      { user: `${long} 第一轮。`, assistant: '第一轮回复。'.repeat(100) },
      { user: '第二轮：我住在杭州。', assistant: '第二轮回复。' },
      { user: `${long} 第三轮。`, assistant: '第三轮回复。' },
    ],
  }))
  const built = buildSessionChunks(parsed, { maxChars: 3000, maxTurnChars: 3000 })
  assert.ok(built.chunks.length >= 2)
  const texts = built.chunks.flatMap((chunk) => chunk.entries.filter((entry) => entry.role === 'user').map((entry) => entry.text))
  assert.equal(texts.length, 3)
  assert.match(texts[0], /第一轮/)
  assert.match(texts[1], /第二轮/)
  assert.match(texts[2], /第三轮/)
  for (const chunk of built.chunks) assert.ok(chunk.chars <= 6500, `chunk too large: ${chunk.chars}`)
})

test('buildSessionChunks includes a final incomplete turn in a frozen historical session', () => {
  const raw = [
    line({ type: 'session', version: 4, id: 'session-c', createdAt: 1 }),
    line({ type: 'turn/start', data: { turn: 1 } }),
    line(human('我有一條中途停止对话留下的事实。')),
  ].join('\n')
  const built = buildSessionChunks(parseSessionText(raw))
  assert.equal(built.chunks.length, 1)
  assert.equal(built.chunks[0].entries[0].text, '我有一條中途停止对话留下的事实。')
})

test('collectBackfillPlan excludes archived, triggering, empty, and subagent sessions and sorts chronologically', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'am-backfill-'))
  try {
    const sessionRoot = path.join(home, 'sessions', '--workspace--')
    const write = (id, raw) => {
      fs.mkdirSync(path.join(sessionRoot, id), { recursive: true })
      fs.writeFileSync(path.join(sessionRoot, id, 'session.v4.jsonl'), raw, 'utf8')
    }
    fs.mkdirSync(path.join(home, 'storages'), { recursive: true })
    fs.writeFileSync(path.join(home, 'storages', 'workspace.json'), JSON.stringify({ global: { archivedSessionIds: ['session-archived'] } }), 'utf8')
    write('session-newer', sessionLog({ id: 'session-newer', createdAt: 3000, title: 'Newer', turns: [{ user: '新对话的事实。' }] }))
    write('session-older', sessionLog({ id: 'session-older', createdAt: 1000, title: 'Older', turns: [{ user: '旧对话的事实。' }] }))
    write('session-archived', sessionLog({ id: 'session-archived', createdAt: 500, title: 'Archived', turns: [{ user: '已归档的事实。' }] }))
    write('session-trigger', sessionLog({ id: 'session-trigger', createdAt: 4000, title: 'Trigger', turns: [{ user: '触发回填的当前对话。' }] }))
    write('session-sub', sessionLog({ id: 'session-sub', createdAt: 2000, origin: 'subagent', depth: 1, turns: [{ user: '子代理内部内容。' }] }))
    write('session-blank', sessionLog({ id: 'session-blank', createdAt: 2500, turns: [] }))

    assert.deepEqual([...readArchivedSessionIds(home)], ['session-archived'])
    const plan = collectBackfillPlan({ homeDir: home, excludeSessionIds: ['session-trigger'] })
    assert.deepEqual(plan.sessions.map((session) => session.id), ['session-older', 'session-newer'])
    assert.equal(plan.totalSessions, 2)
    assert.equal(plan.totalChunks, 2)
    assert.equal(plan.skipped.archived, 1)
    assert.equal(plan.skipped.excluded, 1)
    assert.equal(plan.skipped.ineligibleKind, 1)
    assert.equal(plan.skipped.noHumanText, 1)

    const limited = collectBackfillPlan({ homeDir: home, excludeSessionIds: ['session-trigger'], limitSessions: 1 })
    assert.deepEqual(limited.sessions.map((session) => session.id), ['session-older'])
  } finally {
    fs.rmSync(home, { recursive: true, force: true })
  }
})
