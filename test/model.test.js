import assert from 'node:assert/strict'
import { test } from 'node:test'
import { commandCompletion, commands, createCatalogs, currentSession, matches, matchesCommand, missingCommandSession, parseQuery, searchCommands,
  searchSessionRows, sessionNumberKey, sessionNumberTarget, sessionRowStatus, stepSelection } from '../src/model.js'

for (const [input, expected] of [
  ['', { mode: 'sessions', filter: '' }],
  ['  项目 review ', { mode: 'sessions', filter: '项目 review' }],
  ['/', { mode: 'commands', filter: '' }],
  ['/r', { mode: 'commands', filter: 'r' }],
  ['／Ｒ', { mode: 'commands', filter: 'r' }],
  ['/n', { mode: 'workspaces', filter: '' }],
  ['/N  Work Folder  ', { mode: 'workspaces', filter: 'Work Folder' }],
  ['/new  项目', { mode: 'workspaces', filter: '项目' }],
  ['/next', { mode: 'commands', filter: 'next' }],
  ['/s', { mode: 'content', filter: '' }],
  ['／Ｓ　Hello 世界 ', { mode: 'content', filter: 'Hello 世界' }],
  ['/status', { mode: 'commands', filter: 'status' }],
]) {
  test(`query ${JSON.stringify(input)} routes to ${expected.mode}`, () => {
    assert.deepEqual(parseQuery(input), expected)
  })
}

test('search is case-insensitive and matches all words across titles and workspaces', () => {
  assert.equal(matches('ＷＥＢ 排查', '部署排查', 'web console'), true)
  assert.equal(matches('WEB 不在结果里', '部署排查', 'web console'), false)
  assert.equal(matches('', '没有工作区'), true)
})

test('slash suggestions search both localized labels and the short command', () => {
  const rename = commands.find(row => row.id === 'rename')
  assert.equal(matchesCommand('重命名', rename, '重命名当前会话'), true)
  assert.equal(matchesCommand('rename', rename, '重命名当前会话'), true)
  assert.equal(matchesCommand('r', rename, '重命名当前会话'), true)
  assert.equal(matchesCommand('n', rename, '重命名当前会话'), false)
})

test('short slash commands select exactly the intended action even if another label matches', () => {
  const suggested = commands.filter(row => matchesCommand('r', row, 'New session in workspace'))
  assert.deepEqual(suggested.map(row => row.id), ['rename'])
})

test('copy search exposes both choices until an exact subcommand is typed', () => {
  const ids = input => searchCommands(parseQuery(input).filter, () => '').map(row => row.id)
  assert.deepEqual(ids('/copy'), ['copy-id', 'copy-markdown'])
  assert.deepEqual(ids('/copy  id'), ['copy-id'])
  assert.deepEqual(ids('／ＣＯＰＹ　ＭＡＲＫＤＯＷＮ'), ['copy-markdown'])
})

test('partial archive queries complete before an Enter can run the command', () => {
  const archive = searchCommands('ar', () => '')[0]
  assert.equal(commandCompletion(archive, 'ar'), '/archive')
  assert.equal(commandCompletion(archive, 'archive'), undefined)
})

test('settings is available without a conversation while saved-session actions are not', () => {
  const settings = searchCommands('settings', () => '')[0]
  const archive = searchCommands('archive', () => '')[0]
  assert.equal(missingCommandSession(settings, undefined), false)
  assert.equal(missingCommandSession(archive, undefined), true)
  assert.equal(missingCommandSession(archive, { id: 'blank', blank: true }), true)
})

test('/open finds the native picker command even without a session', () => {
  const { mode, filter } = parseQuery('/open')
  const matches = searchCommands(filter, () => 'Open something')
  assert.equal(mode, 'commands')
  assert.deepEqual(matches.map(row => row.id), ['open'])
  assert.equal(missingCommandSession(matches[0], undefined), false)
})

const summary = (id, updatedAt, extra = {}) => ({ id, displayTitle: id, updatedAt, retainedBy: {}, ...extra })

test('recent catalogs exclude non-openable sessions and rank workspaces by real activity', () => {
  const sessions = {
    ids: ['old', 'newer', 'standalone', 'archived', 'blank', 'subagent'],
    byId: {
      old: summary('old', 100), newer: summary('newer', 500), standalone: summary('standalone', 700, { cwd: '/ungrouped' }),
      archived: summary('archived', 900), blank: summary('blank', 1000, { blank: true }),
      subagent: summary('subagent', 1100, { origin: 'subagent' }),
    },
  }
  const workspaces = { archivedSessionIds: ['archived'], items: [
    { workspaceId: 'w1', title: 'A', path: '/a', sessionIds: ['old', 'archived', 'blank', 'subagent'] },
    { workspaceId: 'w2', title: 'B', path: '/b', sessionIds: ['newer'] },
    { workspaceId: 'w3', title: 'C', path: '/c', sessionIds: [], createdAt: '1970-01-01T00:00:00.300Z' },
  ] }
  const catalogs = createCatalogs(sessions, workspaces)
  assert.deepEqual(catalogs.sessions.map(({ id, detail }) => [id, detail]), [
    ['standalone', '/ungrouped'], ['newer', 'B'], ['old', 'A'],
  ])
  assert.deepEqual(catalogs.workspaces.map(({ id }) => id), ['w2', 'w3', 'w1'])
})

test('a live running status updates search results without moving the session', () => {
  const workspaces = { archivedSessionIds: [], items: [] }
  const ids = ['older', 'newer']
  const rows = running => searchSessionRows(createCatalogs({
    ids, byId: {
      older: summary('older', 100, { displayTitle: 'Project A', running }),
      newer: summary('newer', 500, { displayTitle: 'Project B' }),
    },
  }, workspaces).sessions, 'Project').map(({ id, running }) => [id, running])

  assert.deepEqual(rows(true), [['newer', false], ['older', true]])
  assert.deepEqual(rows(false), [['newer', false], ['older', false]])
})

for (const kind of ['question', 'approval', 'plan-review']) {
  test(`a pending ${kind} overrides running and unread completion`, () => {
    const row = { id: 'parent', running: true }
    const statuses = new Map([['parent', { running: true, pendingInteraction: { kind }, completionUnread: true }]])
    assert.equal(sessionRowStatus(row, { byId: {} }, statuses), kind)
  })
}

for (const [name, baseline, live, child, expected] of [
  ['running beats active children and unread completion', false, { running: true, completionUnread: true }, true, 'running'],
  ['live stopped beats a stale running summary', true, { running: false, completionUnread: true }, false, 'completed-unread'],
  ['active children beat unread completion', false, { running: false, completionUnread: true }, true, 'subagent-running'],
  ['a missing live status falls back to the summary', true, undefined, false, 'running'],
  ['a session without activity or an unread completion is idle', false, undefined, false, 'idle'],
]) {
  test(`session status: ${name}`, () => {
    const row = { id: 'parent', running: baseline }
    const sessions = {
      byId: { child: { running: child } },
      projectionsBySession: { parent: { values: { subagentCatalog: [{ id: 'child' }] } } },
    }
    const statuses = new Map([['parent', live]])
    assert.equal(sessionRowStatus(row, sessions, statuses), expected)
  })
}

test('a live child stop clears its parent badge even if the child summary is still running', () => {
  const row = { id: 'parent', running: false }
  const sessions = {
    byId: { child: { running: true } },
    projectionsBySession: { parent: { values: { subagentCatalog: [{ id: 'child' }] } } },
  }
  const statuses = new Map([['child', { running: false }]])
  assert.equal(sessionRowStatus(row, sessions, statuses), 'idle')
})

test('rename targets the visible main conversation, not a background-retained session', () => {
  const sessions = { byId: { other: summary('other', 100, { retainedBy: { sidebar: 1 } }),
    main: summary('main', 50, { retainedBy: { mainView: 1 } }) } }
  assert.equal(currentSession(sessions, { activePanelId: null }).id, 'main')
  assert.equal(currentSession(sessions, { activePanelId: 'settings' }), undefined)
})

test('recent rows and search results both omit the current session', () => {
  const rows = [
    { id: 'current', title: 'Deployment', detail: 'Web' },
    { id: 'other', title: 'Notes', detail: 'Web' },
    { id: 'unrelated', title: 'Backup' },
  ]
  assert.deepEqual(searchSessionRows(rows, '', 'current').map(row => row.id), ['other', 'unrelated'])
  assert.deepEqual(searchSessionRows(rows, 'web', 'current').map(row => row.id), ['other'])
})

test('the number shown on each of the first ten rows activates that row', () => {
  const rows = Array.from({ length: 11 }, (_, index) => ({ id: index + 1 }))
  const keys = rows.map((_, index) => sessionNumberKey('', index))
  assert.deepEqual(keys, [...'1234567890', undefined])
  assert.deepEqual(keys.slice(0, 10).map(key => sessionNumberTarget(rows, '', key)?.id), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
})

test('numbers are ordinary input after typing and for digits without a matching row', () => {
  const rows = [{ id: 'only' }]
  assert.equal(sessionNumberTarget(rows, '', '2'), undefined)
  assert.equal(sessionNumberTarget(rows, '', 'Enter'), undefined)
  assert.equal(sessionNumberTarget(rows, 'report ', '1'), undefined)
  assert.equal(sessionNumberTarget(rows, '/n ', '1'), undefined)
  assert.equal(sessionNumberTarget(rows, ' ', '1'), undefined)
  assert.equal(sessionNumberKey(' ', 0), undefined)
})

test('selection wraps and remains safe on an empty result list', () => {
  assert.equal(stepSelection(0, 3, -1), 2)
  assert.equal(stepSelection(2, 3, 1), 0)
  assert.equal(stepSelection(0, 0, -1), 0)
})
