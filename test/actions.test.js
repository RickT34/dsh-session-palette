import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createShortcut, modalId, openNativeRename, runNavigation, workspaceAccessSnapshot } from '../src/actions.js'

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
  const opened = openNativeRename(menus, target, () => calls.push(['close']))
  assert.equal(opened, true)
  assert.deepEqual(calls, [
    ['resolve', { kind: 'session', value: { sessionId: 's1', displayTitle: 'Current title' } }],
    ['close'], ['select', nativeAction.id], ['dispose'],
  ])
})

test('denied rename leaves the palette open and disposes the menu occurrence', () => {
  const calls = []
  const menus = menusWith([{ ...nativeAction, disabled: true }], calls)
  const opened = openNativeRename(menus, target, () => calls.push(['close']))
  assert.equal(opened, false)
  assert.deepEqual(calls.map(([kind]) => kind), ['resolve', 'dispose'])
})

test('blank sessions never trigger native rename', () => {
  const calls = []
  assert.equal(openNativeRename(menusWith([nativeAction], calls), { ...target, blank: true }, () => {}), false)
  assert.deepEqual(calls, [])
})

test('opening a result uses its exact session identity', () => {
  const openSession = test.mock.fn()
  const startSession = test.mock.fn()
  runNavigation({ openSession, startSession }, 'sessions', 's2')
  assert.deepEqual(openSession.mock.calls.map(call => call.arguments), [['s2']])
  assert.equal(startSession.mock.callCount(), 0)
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
