import assert from 'node:assert/strict'
import { test } from 'node:test'
import { canOpenWithSpace, createSpacePreference } from '../src/space.js'

const blank = { phase: 'plain', draft: '', attachmentIds: [], occurrences: [] }
const sessionSelector = '[data-conversation-session]'
const editorSelector = '[data-composer-input][contenteditable="true"]'

function spaceInput({ gesture, context, focused = true, composing = false } = {}) {
  const editor = {
    isContentEditable: true,
    ownerDocument: {},
    hasAttribute: name => name === 'data-composer-composing' && composing,
    closest(selector) {
      if (selector === editorSelector) return this
      if (selector === sessionSelector) return { getAttribute: () => 'session-a' }
      return null
    },
  }
  editor.ownerDocument.activeElement = focused ? editor : null
  return {
    type: 'keydown', gesture: { code: 'Space', ...gesture },
    context: { modal: null, region: 'editable', target: editor, ...context },
  }
}

test('Space checks the draft for the focused composer, not merely the selected session', () => {
  const readDraft = test.mock.fn(() => blank)
  assert.equal(canOpenWithSpace(spaceInput(), readDraft), true)
  assert.deepEqual(readDraft.mock.calls[0].arguments, ['session-a'])
})

for (const [reason, options] of [
  ['non-editor', { context: { target: { closest: () => null } } }],
  ['unfocused editor', { focused: false }],
  ['open modal', { context: { modal: 'settings' } }],
  ['composition', { gesture: { composing: true } }],
  ['composition closing', { composing: true }],
  ['earlier handler consumed Space', { gesture: { defaultPrevented: true } }],
  ['held Space', { gesture: { repeat: true } }],
  ['modified Space', { gesture: { shift: true } }],
]) {
  test(`Space is not intercepted with ${reason}`, () => {
    const readDraft = test.mock.fn(() => blank)
    assert.equal(canOpenWithSpace(spaceInput(options), readDraft), false)
    assert.equal(readDraft.mock.callCount(), 0)
  })
}

for (const [reason, state] of [
  ['unavailable draft', undefined],
  ['text', { ...blank, draft: 'a' }],
  ['leading whitespace', { ...blank, draft: '\n' }],
  ['attachment without text', { ...blank, attachmentIds: ['a1'] }],
  ['reference without text', { ...blank, occurrences: [{}] }],
  ['an active slash command', { ...blank, phase: 'claimed' }],
]) {
  test(`Space is not intercepted for ${reason}`, () => {
    assert.equal(canOpenWithSpace(spaceInput(), () => state), false)
  })
}

function inMemoryStorage() {
  const values = new Map()
  return { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) }
}

test('Space is on when the browser has no saved preference', () => {
  const space = createSpacePreference(inMemoryStorage)
  assert.equal(space.getSnapshot(), true)
})

test('an explicit off preference overrides the default across reloads', () => {
  const storage = inMemoryStorage()
  const space = createSpacePreference(() => storage)
  assert.equal(space.save(false), true)
  assert.equal(createSpacePreference(() => storage).getSnapshot(), false)
})

test('disabling Space in another browser tab updates subscribers', () => {
  const storage = inMemoryStorage()
  const first = createSpacePreference(() => storage)
  first.save(true)
  const second = createSpacePreference(() => storage)
  const changed = test.mock.fn()
  const unsubscribe = first.subscribe(changed)
  second.save(false)
  first.onStorage({ key: 'dsh-session-palette.space-opens.v1' })
  unsubscribe()
  assert.equal(first.getSnapshot(), false)
  assert.equal(changed.mock.callCount(), 1)
})

test('a failed browser save keeps the last accepted switch state', () => {
  const storage = { getItem: () => '1', setItem: () => { throw new Error('unavailable') } }
  const space = createSpacePreference(() => storage)
  const changed = test.mock.fn()
  space.subscribe(changed)
  assert.equal(space.save(false), false)
  assert.equal(space.getSnapshot(), true)
  assert.equal(changed.mock.callCount(), 0)
})
