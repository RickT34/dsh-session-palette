const spacePreferenceKey = 'dsh-session-palette.space-opens.v1'

export function createSpacePreference(getStorage) {
  const listeners = new Set()
  const read = () => {
    try {
      const value = getStorage().getItem(spacePreferenceKey)
      return value === null || value === '1'
    } catch { return false }
  }
  let enabled = read()
  const update = next => {
    if (next === enabled) return
    enabled = next
    for (const listener of listeners) listener()
  }
  return {
    getSnapshot: () => enabled,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    save(next) {
      try { getStorage().setItem(spacePreferenceKey, next ? '1' : '0') } catch { return false }
      update(next)
      return true
    },
    onStorage(event) {
      if (event.key === null || event.key === spacePreferenceKey) update(read())
    },
  }
}

export function canOpenWithSpace(input, readDraft) {
  if (input.type !== 'keydown') return false
  const { gesture, context } = input
  if (gesture.code !== 'Space' || gesture.repeat || gesture.composing || gesture.defaultPrevented
    || gesture.control || gesture.alt || gesture.shift || gesture.meta
    || context.modal !== null || context.region !== 'editable') return false

  const editor = context.target?.closest('[data-composer-input][contenteditable="true"]')
  if (!editor?.isContentEditable || editor !== editor.ownerDocument.activeElement
    || editor.hasAttribute('data-composer-composing')) return false
  const session = editor.closest('[data-conversation-session]')?.getAttribute('data-conversation-session')
  const state = session ? readDraft(session) : undefined
  return state?.phase === 'plain' && state.draft === '' && state.attachmentIds.length === 0 && state.occurrences.length === 0
}
