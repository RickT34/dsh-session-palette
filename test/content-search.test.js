import assert from 'node:assert/strict'
import { test } from 'node:test'
import { contentSearchQuery, contentSessionRows, scheduleContentSearch } from '../src/content-search.js'

for (const [reason, args, expected] of [
  ['ordinary search has no local match', ['sessions', 'Release checklist', 0, true], 'Release checklist'],
  ['ordinary search has a local match', ['sessions', 'Release checklist', 1, true], null],
  ['/s bypasses local matches', ['content', 'Release checklist', 1, true], 'Release checklist'],
  ['/s has no query', ['content', '', 0, true], null],
  ['the catalog is not ready', ['sessions', 'Release checklist', 0, false], null],
  ['the user is searching commands', ['commands', 'release', 0, true], null],
]) {
  test(`plans a body search only when applicable: ${reason}`, () => {
    assert.equal(contentSearchQuery(...args), expected)
  })
}

test('body matches keep Host ranking but only include eligible recent sessions', () => {
  const rows = ['newer', 'current', 'older'].map(id => ({ id, title: `Title for ${id}` }))
  const hits = ['archived', 'older', 'current', 'subagent', 'older', 'newer'].map((sessionId, index) => ({
    sessionId, snippet: `Excerpt ${index}`,
  }))
  const found = contentSessionRows(rows, hits, 'current')
  assert.deepEqual(found, [
    { id: 'older', title: 'Title for older', snippet: 'Excerpt 1' },
    { id: 'newer', title: 'Title for newer', snippet: 'Excerpt 5' },
  ])
})

test('a replacement query cancels a scheduled search before it reaches the Host', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const search = t.mock.fn(async () => ({ ok: true, value: { items: [], hasMore: false } }))
  const cancel = scheduleContentSearch({ search }, 'old query', () => assert.fail('cancelled query published a result'))
  cancel()
  t.mock.timers.runAll()
  assert.equal(search.mock.callCount(), 0)
})

test('a cancelled in-flight search aborts the host signal and cannot publish a late result', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const host = Promise.withResolvers()
  const search = t.mock.fn(() => host.promise)
  const announce = t.mock.fn()
  const cancel = scheduleContentSearch({ search }, 'old query', announce)
  t.mock.timers.runAll()
  const signal = search.mock.calls[0].arguments[1]

  cancel()
  host.resolve({ ok: true, value: { items: [], hasMore: false } })
  await new Promise(setImmediate)
  assert.equal(signal.aborted, true)
  assert.equal(announce.mock.callCount(), 0)
})

function runSearch(sessions) {
  return new Promise(resolve => scheduleContentSearch(sessions, 'Release checklist', resolve, 0))
}

test('successful search preserves the bounded result and pagination hint', async () => {
  const hit = { sessionId: 's1', snippet: 'release checklist is ready' }
  const sessions = { search(query) {
    const items = query === 'Release checklist' ? [hit] : []
    return Promise.resolve({ ok: true, value: { items, hasMore: true } })
  } }
  assert.deepEqual(await runSearch(sessions), { status: 'ready', items: [hit], hasMore: true })
})

for (const [name, sessions, status] of [
  ['the Host rejects because the index is disabled', { search: async () => ({ ok: false, error: {
    code: 'gateway/internal', message: 'session search failed: SessionQueryError: session search is disabled: this deployment configures the session-query index with openAt "never"',
  } }) }, 'unavailable'],
  ['the Host has no search service', { search: async () => ({ ok: false, error: {
    code: 'gateway/internal', message: 'session search is unavailable: this deployment does not mount @deepseek-ai/dsh-session-query',
  } }) }, 'unavailable'],
  ['the Client has no search method', {}, 'unavailable'],
  ['a transport error occurs', { search: async () => { throw new Error('connection lost') } }, 'error'],
]) {
  test(`distinguishes search states when ${name}`, async () => {
    assert.deepEqual(await runSearch(sessions), { status })
  })
}
