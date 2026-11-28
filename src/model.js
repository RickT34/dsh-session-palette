export const commands = [
  { id: 'new', token: '/n', label: 'newSession', aliases: ['new'] },
  { id: 'rename', token: '/r', label: 'renameSession', aliases: ['rename'] },
]

export function parseQuery(input) {
  const query = input.trimStart()
  if (!/^[／/]/u.test(query)) return { mode: 'sessions', filter: query.trim() }
  const [head] = query.split(/\s/u, 1)
  const command = normalize(head)
  const filter = query.slice(head.length).trim()
  if (command === '/n' || command === '/new') return { mode: 'workspaces', filter }
  return { mode: 'commands', filter: normalize(query.trim()).slice(1) }
}

export function matchesCommand(filter, row, label) {
  if (filter.length <= 1) return row.token.slice(1).startsWith(filter)
  return matches(filter, label, ...row.aliases)
}

function normalize(value = '') {
  return value.normalize('NFKC').toLowerCase()
}

export function matches(query, ...fields) {
  const text = fields.map(normalize).join('\n')
  return normalize(query).split(/\s+/u).every(word => text.includes(word))
}

export function currentSession(sessions, panel) {
  if (panel.activePanelId !== null) return undefined
  return Object.values(sessions.byId).find(row => (row.retainedBy.mainView ?? 0) > 0)
}

function activity(value) {
  const time = typeof value === 'string' ? Date.parse(value) : value
  return Number.isFinite(time) ? time : -Infinity
}

export function createCatalogs(sessions, workspaces) {
  const membership = new Map()
  const archived = new Set(workspaces.archivedSessionIds)
  const visible = new Map()
  for (const id of sessions.ids) {
    const session = sessions.byId[id]
    if (session && !session.blank && session.origin !== 'subagent' && !archived.has(id)) {
      visible.set(id, session)
    }
  }
  const workspaceRows = workspaces.items.map(workspace => {
    let lastActivity = activity(workspace.createdAt)
    for (const id of workspace.sessionIds) {
      const session = visible.get(id)
      if (!session) continue
      lastActivity = Math.max(lastActivity, activity(session.updatedAt))
      if (!membership.has(id)) membership.set(id, workspace.title)
    }
    return {
      id: workspace.workspaceId, title: workspace.title, detail: workspace.path, lastActivity,
    }
  })
  const sessionRows = Array.from(visible, ([id, session]) => ({
    id, title: session.displayTitle, detail: membership.get(id) ?? session.cwd,
    lastActivity: activity(session.updatedAt),
  }))
  const newestFirst = (a, b) => a.lastActivity === b.lastActivity ? 0 : a.lastActivity > b.lastActivity ? -1 : 1
  return { sessions: sessionRows.sort(newestFirst), workspaces: workspaceRows.sort(newestFirst) }
}

export function searchSessionRows(rows, filter, currentId) {
  return rows.filter(row => row.id !== currentId && matches(filter, row.title, row.detail))
}

const sessionNumberKeys = '1234567890'

export function sessionNumberKey(query, index) {
  return query === '' ? sessionNumberKeys[index] : undefined
}

export function sessionNumberTarget(rows, query, key) {
  if (query !== '' || key.length !== 1) return undefined
  return rows[sessionNumberKeys.indexOf(key)]
}

export function stepSelection(index, length, direction) {
  if (length === 0) return 0
  return (index + direction + length) % length
}
