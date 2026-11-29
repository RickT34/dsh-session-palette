import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createShortcut, modalId, openNativeSettings, openNativeWorkspacePicker, openSidebarTab, runNavigation, runSessionFork, runSessionMenuCommand,
  workspaceAccessSnapshot } from '../src/actions.js'

test('workspace choices follow create permission and release listeners on close', () => {
  let allowed = false
  const listeners = new Set()
  const requested = []
  const remoteAccess = {
    source(...request) {
      requested.push(request)
      return {
        getSnapshot: () => allowed,
        subscribe(listener) {
          listeners.add(listener)
          return () => listeners.delete(listener)
        },
      }
    },
  }
  const access = workspaceAccessSnapshot(remoteAccess, [{ id: 'w1' }])
  const observed = []
  const unsubscribe = access.subscribe(() => observed.push(access.getSnapshot()))
  const initial = access.getSnapshot()
  allowed = true
  for (const listener of listeners) listener()
  unsubscribe()

  assert.deepEqual(requested, [['workspace', 'w1', 'session/create']])
  assert.equal(initial, '0')
  assert.deepEqual(observed, ['1'])
  assert.equal(listeners.size, 0)
})

const nativeAction = { id: 'session.rename/rename', commandId: 'session.rename' }
const target = { id: 's1', displayTitle: 'Current title' }

function menusWith(actions, calls) {
  return {
    resolve(target) {
      calls.push(['resolve', target])
      return {
        source: { getSnapshot: () => actions },
        select: id => calls.push(['select', id]),
        dispose: () => calls.push(['dispose']),
      }
    },
  }
}

test('native rename captures the current session and releases the palette first', () => {
  const calls = []
  const menus = menusWith([{ ...nativeAction, id: 'third-party/rename' }, nativeAction], calls)
  const opened = runSessionMenuCommand(menus, 'rename', target, () => calls.push(['close']))
  assert.equal(opened, true)
  assert.deepEqual(calls, [
    ['resolve', { kind: 'session', value: { sessionId: 's1', displayTitle: 'Current title' } }],
    ['close'], ['select', nativeAction.id], ['dispose'],
  ])
})

test('denied rename leaves the palette open and disposes the menu occurrence', () => {
  const calls = []
  const menus = menusWith([{ ...nativeAction, disabled: true }], calls)
  const opened = runSessionMenuCommand(menus, 'rename', target, () => calls.push(['close']))
  assert.equal(opened, false)
  assert.deepEqual(calls.map(([kind]) => kind), ['resolve', 'dispose'])
})

test('blank sessions never trigger native rename', () => {
  const calls = []
  assert.equal(runSessionMenuCommand(menusWith([nativeAction], calls), 'rename', { ...target, blank: true }, () => {}), false)
  assert.deepEqual(calls, [])
})

for (const [command, actionId, commandId, kind] of [
  ['pin', 'session.pin/pin', undefined, 'session'],
  ['archive', 'session.archive/archive', 'session.archive', 'session'],
  ['copy-id', 'session.id/copy', undefined, 'session'],
  ['copy-markdown', 'session-log-download.export/copy', undefined, 'sessionHeader'],
]) {
  test(`${command} delegates to the native ${kind} action after closing the palette`, () => {
    const calls = []
    const menus = menusWith([{ id: actionId, commandId }], calls)
    assert.equal(runSessionMenuCommand(menus, command, target, () => calls.push(['close'])), true)
    const expectedTarget = kind === 'sessionHeader'
      ? { kind, value: { sessionId: 's1' } }
      : { kind, value: { sessionId: 's1', displayTitle: 'Current title' } }
    assert.deepEqual(calls, [['resolve', expectedTarget], ['close'], ['select', actionId], ['dispose']])
  })
}

test('archive never selects the restore action exposed under the same menu id', () => {
  const calls = []
  const menus = menusWith([{ id: 'session.archive/archive' }], calls)
  assert.equal(runSessionMenuCommand(menus, 'archive', target, () => calls.push(['close'])), false)
  assert.deepEqual(calls.map(([kind]) => kind), ['resolve', 'dispose'])
})

test('settings opens the native root store only after releasing the palette', () => {
  const calls = []
  const slots = { entriesOfSlot: name => {
    calls.push(['slot', name])
    return [{ store: { create: (...args) => {
      calls.push(['store', ...args])
      return { actions: { open: () => calls.push(['open']), openSection: () => {} } }
    } } }]
  } }
  assert.equal(openNativeSettings(slots, () => calls.push(['close'])), true)
  assert.deepEqual(calls, [['slot', 'sidebar.settings'], ['store'], ['close'], ['open']])
})

test('missing native settings keeps the palette open', () => {
  const close = test.mock.fn()
  assert.equal(openNativeSettings({ entriesOfSlot: () => [] }, close), false)
  assert.equal(close.mock.callCount(), 0)
})

function workspacePickerSlots({ state = { addRequested: false, directoryBusy: false }, available = true, request } = {}) {
  const directorySlot = 'sidebar.workspaces.directoryFlow'
  return {
    entriesOfSlot: name => name === directorySlot && available ? [{}] : [],
    entries: name => name === 'sidebar.workspaces' ? [
      { locale: 'betterWorkspace', inject: () => ({}) },
      {
        locale: 'workspace', children: { [directorySlot]: {} },
        inject: () => ({ requestAddWorkspace: request, hooks: { workspaceShortcuts: { getSnapshot: () => state } } }),
      },
    ] : [],
  }
}

test('workspace picker closes the palette before invoking the shipped add request', () => {
  const calls = []
  const slots = workspacePickerSlots({ request: () => calls.push('request') })
  assert.equal(openNativeWorkspacePicker(slots, () => calls.push('close')), true)
  assert.deepEqual(calls, ['close', 'request'])
})

test('workspace picker reveals a collapsed sidebar before sending the request', () => {
  const calls = []
  const slots = workspacePickerSlots({ request: () => calls.push('request') })
  assert.equal(openNativeWorkspacePicker(slots, () => calls.push('close'), () => calls.push('expand')), true)
  assert.deepEqual(calls, ['close', 'expand', 'request'])
})

for (const [reason, options] of [
  ['picker is unavailable', { available: false }],
  ['a request is already pending', { state: { addRequested: true, directoryBusy: false } }],
  ['the picker is busy', { state: { addRequested: false, directoryBusy: true } }],
]) {
  test(`workspace picker leaves the palette open when ${reason}`, () => {
    const request = test.mock.fn()
    const close = test.mock.fn()
    const expand = test.mock.fn()
    assert.equal(openNativeWorkspacePicker(workspacePickerSlots({ ...options, request }), close, expand), false)
    assert.equal(close.mock.callCount(), 0)
    assert.equal(expand.mock.callCount(), 0)
    assert.equal(request.mock.callCount(), 0)
  })
}

function sidebarWith({ tabs = [], active, sessionId = 's1' } = {}) {
  return {
    commandTarget: () => ({ sessionId }), active: () => active, tabsIn: () => tabs,
    isExpanded: () => false, toggleExpanded: test.mock.fn(), focus: test.mock.fn(),
    openTabFromTarget: test.mock.fn(),
  }
}
const tabRegistry = { get: kind => ({ kind }) }

test('opening a terminal reuses an existing tab and expands the sidebar', () => {
  const sidebar = sidebarWith({ tabs: [{ id: 'term3', kind: 'terminal' }] })
  assert.equal(openSidebarTab(sidebar, tabRegistry, 'terminal', target, () => {}), true)
  assert.deepEqual(sidebar.focus.mock.calls.map(call => call.arguments), [['term3']])
  assert.equal(sidebar.toggleExpanded.mock.callCount(), 1)
  assert.equal(sidebar.openTabFromTarget.mock.callCount(), 0)
})

test('fork reports when the host has no completed turn', async () => {
  const forkSession = test.mock.fn(async () => {
    throw Object.assign(new Error('No completed turn'), { rpcError: { code: 'session/fork-unavailable' } })
  })
  const notify = test.mock.fn()
  await runSessionFork({ forkSession }, 's1', notify)
  assert.deepEqual(forkSession.mock.calls[0].arguments, ['s1'])
  assert.deepEqual(notify.mock.calls.map(call => call.arguments), [['forkNoCompletedTurn']])
})

test('opening a terminal skips an exited tab in favor of a new one', () => {
  const tab = { id: 'expired', kind: 'terminal', contentId: 'terminal-content' }
  const sidebar = sidebarWith({ active: tab, tabs: [tab] })
  const webTerminals = {
    boundTerminal: () => 'host-terminal',
    view: () => ({ state: { getSnapshot: () => ({ phase: 'connected', info: { state: 'exited' } }) } }),
  }
  assert.equal(openSidebarTab(sidebar, tabRegistry, 'terminal', target, () => {}, webTerminals), true)
  assert.equal(sidebar.focus.mock.callCount(), 0)
  assert.deepEqual(sidebar.openTabFromTarget.mock.calls[0].arguments, ['terminal', { sessionId: 's1' }])
})

test('opening files without an existing tab uses the current native pane', () => {
  const sidebar = sidebarWith()
  assert.equal(openSidebarTab(sidebar, tabRegistry, 'files', target, () => {}), true)
  assert.deepEqual(sidebar.openTabFromTarget.mock.calls.map(call => call.arguments), [['files', { sessionId: 's1' }]])
})

test('a stale sidebar for another session is not opened', () => {
  const sidebar = sidebarWith({ sessionId: 's2' })
  const close = test.mock.fn()
  assert.equal(openSidebarTab(sidebar, tabRegistry, 'terminal', target, close), false)
  assert.equal(close.mock.callCount(), 0)
  assert.equal(sidebar.openTabFromTarget.mock.callCount(), 0)
})

test('opening a result uses its exact session identity', () => {
  const openSession = test.mock.fn()
  const startSession = test.mock.fn()
  runNavigation({ openSession, startSession }, 'sessions', 's2')
  assert.deepEqual(openSession.mock.calls.map(call => call.arguments), [['s2']])
  assert.equal(startSession.mock.callCount(), 0)
})

test('opening a /s result navigates to the existing session', () => {
  const openSession = test.mock.fn()
  runNavigation({ openSession }, 'content', 'body-hit')
  assert.deepEqual(openSession.mock.calls.map(call => call.arguments), [['body-hit']])
})

test('new session passes the selected workspace identity into host navigation', () => {
  const openSession = test.mock.fn()
  const startSession = test.mock.fn()
  runNavigation({ openSession, startSession }, 'workspaces', 'w2')
  assert.deepEqual(startSession.mock.calls.map(call => call.arguments), [['w2']])
  assert.equal(openSession.mock.callCount(), 0)
})

test('the shortcut can toggle the palette but does not claim another modal', () => {
  const toggle = test.mock.fn()
  const command = createShortcut(() => 'Session palette', toggle)
  assert.equal(command.resolve({ modal: 'settings' }).status, 'pass')
  const resolution = command.resolve({ modal: modalId })
  assert.equal(resolution.status, 'handled')
  resolution.run()
  assert.equal(toggle.mock.callCount(), 1)
})
