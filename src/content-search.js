const debounceMs = 250

export function contentSearchQuery(mode, filter, localMatches, catalogReady) {
  if (!catalogReady || !filter) return null
  if (mode === 'content' || (mode === 'sessions' && localMatches === 0)) return filter
  return null
}

function isUnavailable(error) {
  // The rc.5 search remote wraps provider errors in gateway/internal and sends the cause as text.
  return error?.code === 'SESSION_QUERY_SEARCH_DISABLED'
    || /\bsession search is (?:disabled|unavailable): this deployment\b/iu.test(error?.message ?? '')
}

async function searchContent(sessions, query, signal) {
  if (typeof sessions.search !== 'function') return { status: 'unavailable' }
  try {
    const result = await sessions.search(query, signal)
    if (!result.ok) return { status: isUnavailable(result.error) ? 'unavailable' : 'error' }
    return { status: 'ready', items: result.value.items, hasMore: result.value.hasMore }
  } catch (error) {
    return { status: isUnavailable(error) ? 'unavailable' : 'error' }
  }
}

export function scheduleContentSearch(sessions, query, onResult, delay = debounceMs) {
  const controller = new AbortController()
  const timer = setTimeout(async () => {
    const result = await searchContent(sessions, query, controller.signal)
    if (!controller.signal.aborted) onResult(result)
  }, delay)
  return () => {
    clearTimeout(timer)
    controller.abort()
  }
}

export function contentSessionRows(rows, hits, currentId) {
  const eligible = new Map(rows.filter(row => row.id !== currentId).map(row => [row.id, row]))
  const found = []
  for (const { sessionId, snippet } of hits) {
    const row = eligible.get(sessionId)
    if (!row) continue
    found.push({ ...row, snippet })
    eligible.delete(sessionId)
  }
  return found
}
