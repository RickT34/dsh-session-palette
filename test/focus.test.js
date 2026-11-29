import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createFocusShortcut, handleFocusShortcutKey } from '../src/focus.js'

const period = { code: 'Period', modifiers: ['control', 'shift'] }

function setup({ panelId = null, session = true, editable = true, dialog = false, fullscreen = false } = {}) {
  const editor = id => ({
    closest: selector => selector === '[data-conversation-session]' ? { getAttribute: () => id } : null,
  })
  const current = editor('current')
  const doc = {
    activeElement: null,
    querySelector: selector => (selector.startsWith('dialog') ? dialog : fullscreen) ? {} : null,
    querySelectorAll: () => [editor('background'), ...(editable ? [current] : [])],
  }
  const focus = test.mock.fn(() => { doc.activeElement = current })
  const selectPanel = test.mock.fn()
  const toggleFullscreen = test.mock.fn()
  const binding = { ctx: {} }
  const target = { sessionId: 'current' }
  const ctx = {
    sessions: {
      list: { getSnapshot: () => ({ byId: {
        background: { id: 'background', retainedBy: {} },
        ...(session ? { current: { id: 'current', blank: true, retainedBy: { mainView: 1 } } } : {}),
      } }) },
      binding: id => id === 'current' ? binding : undefined,
    },
    layout: { panelInfo: { getSnapshot: () => ({ activePanelId: panelId }) }, selectPanel },
    get: key => ({
      conversation: { input: { for: ctx => ctx === binding.ctx ? { focus } : undefined } },
      sidebarRight: { commandTarget: () => target, toggleFullscreen },
    })[key],
  }
  const command = createFocusShortcut(ctx, doc, () => 'Focus chat input')
  const run = (region = 'page', modal = null) => {
    const result = command.resolve({ region, modal, target: null })
    if (result.status === 'handled') result.run()
    return result.status
  }
  return { doc, current, command, run, focus, selectPanel, toggleFullscreen }
}

for (const region of ['page', 'editable', 'terminal']) {
  test(`official focus command returns from the ${region} region to the foreground composer`, () => {
    const { command, run, doc, current } = setup()
    assert.ok(command.regions.includes(region))
    assert.equal(run(region), 'handled')
    assert.equal(doc.activeElement, current)
  })
}

test('a global panel returns to the retained conversation without selecting a new session', () => {
  const { run, selectPanel, focus } = setup({ editable: false, panelId: 'plugins' })
  assert.equal(run(), 'handled')
  assert.deepEqual(selectPanel.mock.calls.map(call => call.arguments), [[null]])
  assert.equal(focus.mock.callCount(), 0)
})

test('a fullscreen terminal reveals the conversation and returns focus', () => {
  const { run, doc, current, toggleFullscreen } = setup({ fullscreen: true })
  assert.equal(run('terminal'), 'handled')
  assert.deepEqual(toggleFullscreen.mock.calls.map(call => call.arguments), [[{ sessionId: 'current' }]])
  assert.equal(doc.activeElement, current)
})

for (const [reason, options] of [
  ['a dialog is open', { dialog: true }],
  ['no session is selected', { session: false }],
  ['only a background composer is editable', { editable: false }],
]) {
  test(`does not move focus when ${reason}`, () => {
    const { run, focus } = setup(options)
    assert.equal(run('editable'), 'pass')
    assert.equal(focus.mock.callCount(), 0)
  })
}

test('the command has no conflicting Linux Web default', () => {
  const { command } = setup()
  assert.equal(command.defaults['web:linux'], undefined)
  assert.deepEqual(command.defaults['web:windows'], { code: 'Semicolon', modifiers: ['primary', 'shift'] })
})

function keyboard(command, { binding = period, conflicts = [], status = 'ready', ...gesture } = {}) {
  const event = {
    code: 'Period', ctrlKey: true, shiftKey: true, altKey: false, metaKey: false,
    getModifierState: () => false,
    composedPath: () => [{ closest: selector => selector === '.xterm' }],
    preventDefault: test.mock.fn(), stopPropagation: test.mock.fn(), ...gesture,
  }
  const shortcuts = {
    catalog: { getSnapshot: () => [{ id: command.id, binding, conflicts, issue: null }] },
    config: { getSnapshot: () => ({ status }) },
  }
  return { event, shortcuts }
}

test('Web intercepts the rebound official shortcut before xterm receives it', () => {
  const { command, doc, current } = setup()
  const { event, shortcuts } = keyboard(command)
  handleFocusShortcutKey(event, shortcuts, command)
  assert.equal(event.preventDefault.mock.callCount(), 1)
  assert.equal(event.stopPropagation.mock.callCount(), 1)
  assert.equal(doc.activeElement, current)
})

for (const [reason, options] of [
  ['the binding is cleared', { binding: null }],
  ['the binding conflicts', { conflicts: ['inspect.toggle'] }],
  ['the official settings are loading', { status: 'loading' }],
  ['the previous default was pressed after rebinding', { code: 'Semicolon' }],
  ['normal Tab was pressed', { code: 'Tab', ctrlKey: false, shiftKey: false }],
  ['an extra modifier is held', { altKey: true }],
  ['the OS reports AltGraph', { getModifierState: name => name === 'AltGraph' }],
  ['the IME is composing', { isComposing: true }],
]) {
  test(`Web leaves keyboard input intact when ${reason}`, () => {
    const { command, focus } = setup()
    const { event, shortcuts } = keyboard(command, options)
    handleFocusShortcutKey(event, shortcuts, command)
    assert.equal(event.stopPropagation.mock.callCount(), 0)
    assert.equal(event.preventDefault.mock.callCount(), 0)
    assert.equal(focus.mock.callCount(), 0)
  })
}
