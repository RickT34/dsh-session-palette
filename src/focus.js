import { currentSession } from './model.js'

const shortcutId = 'session-palette.focus-composer'
const defaultBinding = { code: 'Semicolon', modifiers: ['primary', 'shift'] }
const composerSelector = '[data-composer-input][contenteditable="true"]'
const modalSelector = 'dialog[open], [role="dialog"][aria-modal="true"], [role="alertdialog"][aria-modal="true"]'

export function createFocusShortcut(ctx, doc, label) {
  return {
    id: shortcutId, label,
    aliases: ['focus chat input', 'focus composer', '聚焦聊天输入框', '回到输入框'],
    // Web/Linux has no spare host-supported default. Leave it editable without claiming another command's key.
    defaults: {
      'web:macos': defaultBinding, 'web:windows': defaultBinding,
      'desktop:macos': defaultBinding, 'desktop:windows': defaultBinding,
    },
    regions: ['page', 'editable', 'terminal'],
    modals: [],
    resolve({ modal }) {
      if (modal !== null || doc.querySelector(modalSelector)) return { status: 'pass' }
      const panel = ctx.layout.panelInfo.getSnapshot()
      const session = currentSession(ctx.sessions.list.getSnapshot(), { activePanelId: null })
      const binding = session && ctx.sessions.binding(session.id)
      const composer = binding && ctx.get('conversation')?.input.for(binding.ctx)
      if (!composer) return { status: 'pass' }

      if (panel.activePanelId !== null) {
        // The main Conversation restores composer focus when it remounts on a computer.
        return { status: 'handled', run: () => ctx.layout.selectPanel(null) }
      }
      const editor = Array.from(doc.querySelectorAll(composerSelector)).find(node => !node.closest('[inert]')
        && node.closest('[data-conversation-session]')?.getAttribute('data-conversation-session') === session.id)
      if (!editor) return { status: 'pass' }

      const fullscreen = doc.querySelector('[data-sidebar-right-panel="fullscreen"]')
      const sidebar = fullscreen ? ctx.get('sidebarRight') : undefined
      const target = sidebar?.commandTarget()
      return { status: 'handled', run: () => {
        if (target) sidebar.toggleFullscreen(target)
        if (doc.activeElement !== editor) composer.focus()
      } }
    },
  }
}

// Web dispatch normally runs after local key handlers. Route the one effective binding
// through the same resolver before xterm or an editor can consume it.
export function handleFocusShortcutKey(event, shortcuts, command) {
  if (event.defaultPrevented || event.isComposing || event.keyCode === 229 || event.key === 'Dead'
    || event.getModifierState('AltGraph') || shortcuts.config.getSnapshot().status === 'loading') return
  const row = shortcuts.catalog.getSnapshot().find(entry => entry.id === command.id)
  const binding = row?.binding
  if (!binding || row.issue !== null || row.conflicts.length !== 0 || binding.code !== event.code
    || binding.secondCode !== undefined) return
  const modifiers = binding.modifiers
  if (event.ctrlKey !== modifiers.includes('control') || event.altKey !== modifiers.includes('alt')
    || event.shiftKey !== modifiers.includes('shift') || event.metaKey !== modifiers.includes('meta')) return

  const target = event.composedPath()[0]
  if (!target?.closest || target.closest('[data-composer-composing], [data-shortcut-modal]')) return
  const region = target.closest('.xterm') ? 'terminal'
    : target.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""]') ? 'editable' : 'page'
  const result = command.resolve({ modal: null, region, target })
  if (result.status !== 'handled') return
  event.preventDefault()
  event.stopPropagation()
  if (!event.repeat) result.run()
}
