export const shortcutId = 'session-palette.open'
export const modalId = 'dsh-session-palette'
const binding = { code: 'Comma', modifiers: ['primary', 'shift'] }

export function createShortcut(label, toggle) {
  return {
    id: shortcutId,
    label,
    aliases: ['session palette', 'quick switch session', '会话命令面板', '快速切换会话'],
    defaults: {
      'web:linux': binding, 'web:windows': binding, 'web:macos': binding,
      'desktop:linux': binding, 'desktop:windows': binding, 'desktop:macos': binding,
    },
    regions: ['page', 'editable', 'terminal'],
    modals: [modalId],
    resolve({ modal }) {
      if (modal !== null && modal !== modalId) return { status: 'pass' }
      return { status: 'handled', run: toggle }
    },
  }
}

// The workspace's built-in menu contribution resolves synchronously; do not
// wait on unrelated third-party providers to open the native rename dialog.
export function openNativeRename(contextMenus, session, beforeOpen) {
  if (!session || session.blank) return false
  const menu = contextMenus.resolve({
    kind: 'session', value: { sessionId: session.id, displayTitle: session.displayTitle },
  })
  try {
    const action = menu.source.getSnapshot().find(item => item.id === 'session.rename/rename'
      && item.commandId === 'session.rename' && !item.disabled)
    if (!action) return false
    beforeOpen()
    menu.select(action.id)
    return true
  } finally {
    menu.dispose()
  }
}

export function workspaceCreateSource(remoteAccess, workspaceId) {
  return remoteAccess.source('workspace', workspaceId, 'session/create')
}

export function workspaceAccessSnapshot(remoteAccess, rows) {
  const sources = rows.map(row => workspaceCreateSource(remoteAccess, row.id))
  return {
    getSnapshot: () => sources.map(source => source.getSnapshot() ? '1' : '0').join(''),
    subscribe(listener) {
      const unsubscribers = sources.map(source => source.subscribe(listener))
      return () => { for (const unsubscribe of unsubscribers) unsubscribe() }
    },
  }
}

export function runNavigation(uiWorkspace, mode, id) {
  if (mode === 'sessions') uiWorkspace.openSession(id)
  else if (mode === 'workspaces') uiWorkspace.startSession(id)
}
