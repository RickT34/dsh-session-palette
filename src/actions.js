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

const sessionCommands = {
  rename: { actionId: 'session.rename/rename', commandId: 'session.rename' },
  pin: { actionId: 'session.pin/pin' },
  archive: { actionId: 'session.archive/archive', commandId: 'session.archive' },
  'copy-id': { actionId: 'session.id/copy' },
  'copy-markdown': { actionId: 'session-log-download.export/copy', header: true },
}

// The native contributions resolve synchronously. Other menu providers need
// not finish before the original action can be selected.
export function runSessionMenuCommand(contextMenus, command, session, beforeRun) {
  const entry = sessionCommands[command]
  if (!entry || !session || session.blank) return false
  const value = { sessionId: session.id }
  const target = entry.header
    ? { kind: 'sessionHeader', value }
    : { kind: 'session', value: { ...value, displayTitle: session.displayTitle } }
  const menu = contextMenus.resolve(target)
  try {
    const action = menu.source.getSnapshot().find(item => item.id === entry.actionId
      && (!entry.commandId || entry.commandId === item.commandId) && !item.disabled)
    if (!action) return false
    beforeRun()
    menu.select(action.id)
    return true
  } finally {
    menu.dispose()
  }
}

export function openNativeSettings(slots, beforeOpen) {
  // In rc.5 the winning sidebar.settings registration returns the same root
  // store instance used by SettingsRoot and the built-in settings shortcut.
  const entry = slots.entriesOfSlot?.('sidebar.settings')[0]
  const actions = entry?.store?.create()?.actions
  if (typeof actions?.open !== 'function' || typeof actions.openSection !== 'function') return false
  beforeOpen()
  actions.open()
  return true
}

export function openNativeWorkspacePicker(slots, beforeOpen, revealSidebar) {
  const directorySlot = 'sidebar.workspaces.directoryFlow'
  if (!slots.entriesOfSlot(directorySlot).length) return false
  // The declaration belongs to DSH even when an extension shadows the sidebar.
  const entry = slots.entries('sidebar.workspaces').find(row => row.locale === 'workspace'
    && row.children?.[directorySlot] && typeof row.inject === 'function')
  const face = entry?.inject()
  const state = face?.hooks?.workspaceShortcuts?.getSnapshot()
  if (!state || state.addRequested || state.directoryBusy || typeof face.requestAddWorkspace !== 'function') return false
  beforeOpen()
  revealSidebar?.()
  face.requestAddWorkspace()
  return true
}

export async function runSessionFork(uiWorkspace, sessionId, notify) {
  try {
    await uiWorkspace.forkSession(sessionId)
  } catch (error) {
    notify(error?.rpcError?.code === 'session/fork-unavailable' ? 'forkNoCompletedTurn' : 'forkFailed')
  }
}

function reusableTerminal(webTerminals, sessionId, tab) {
  // Do not instantiate a view for an unbound, pending terminal tab. A view
  // of an existing binding can inspect the saved terminal without creating one.
  if (!webTerminals?.boundTerminal(sessionId, tab.contentId)) return true
  const { phase, issue, info } = webTerminals.view(sessionId, tab.id, tab.contentId).state.getSnapshot()
  return phase !== 'closed' && issue !== 'missingTerminal' && (!info || info.state === 'running')
}

export function openSidebarTab(sidebar, tabRegistry, kind, session, beforeOpen, webTerminals) {
  if (!session || !sidebar || !tabRegistry?.get(kind)) return false
  const target = sidebar.commandTarget(null)
  if (target?.sessionId !== session.id) return false
  const canReuse = tab => tab?.kind === kind && (kind !== 'terminal' || reusableTerminal(webTerminals, session.id, tab))
  const active = sidebar.active()
  const existing = canReuse(active) ? active : sidebar.tabsIn(session.id).find(tab => tab !== active && canReuse(tab))
  beforeOpen()
  if (existing) {
    sidebar.focus(existing.id)
    if (!sidebar.isExpanded()) sidebar.toggleExpanded()
  } else {
    sidebar.openTabFromTarget(kind, target)
  }
  return true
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
  if (mode === 'sessions' || mode === 'content') uiWorkspace.openSession(id)
  else if (mode === 'workspaces') uiWorkspace.startSession(id)
}
