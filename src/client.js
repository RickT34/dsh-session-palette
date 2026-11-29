import { createShortcut, modalId, openNativeSettings, openNativeWorkspacePicker, openSidebarTab, runNavigation, runSessionFork, runSessionMenuCommand,
  workspaceAccessSnapshot, workspaceCreateSource } from './actions.js'
import { contentSearchQuery, contentSessionRows, scheduleContentSearch } from './content-search.js'
import { createFocusShortcut, handleFocusShortcutKey } from './focus.js'
import { dictionaries } from './locales.js'
import { commandCompletion, commands, createCatalogs, currentSession, matches, missingCommandSession, parseQuery, searchCommands, searchSessionRows,
  sessionNumberKey, sessionNumberTarget, sessionRowStatus, stepSelection } from './model.js'
import { createSpacePreference, canOpenWithSpace } from './space.js'
import css from './palette.css'
import settingsCss from './settings.css'

const ns = 'dsh-session-palette'
const emptyRows = []
const emptyStatuses = new Map()
const sessionStatusLabels = {
  approval: 'sessionWaitingApproval',
  question: 'sessionWaitingAnswer',
  'plan-review': 'sessionPlanReview',
  running: 'sessionRunning',
  'subagent-running': 'sessionSubagentRunning',
  'completed-unread': 'sessionCompletedUnread',
  idle: 'sessionIdle',
}
const labels = {
  sessions: ['sessionQuery', 'recent', 'noSessions'],
  content: ['contentQuery', 'contentResults', 'contentEmpty'],
  workspaces: ['workspaceQuery', 'workspaces', 'noWorkspaces'],
  commands: ['commandQuery', 'commands', 'noCommands'],
}

window.__ModuleLoader__.load({
  id: ns,
  factory(require) {
    const { createElement: h, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } = require('react')

    function useHostSnapshot(source) {
      // Host observables can be class instances whose methods need their receiver.
      const [subscribe, getSnapshot] = useMemo(() => [
        listener => source.subscribe(listener), () => source.getSnapshot(),
      ], [source])
      return useSyncExternalStore(subscribe, getSnapshot)
    }

    function LivePalette({ useSessionStatus, ...props }) {
      const statuses = useSessionStatus(snapshot => snapshot)
      return h(Palette, { ...props, statuses })
    }

    function Palette({ ctx, t, dismiss, statuses = emptyStatuses }) {
      const sessions = useHostSnapshot(ctx.sessions.list)
      const workspaces = useHostSnapshot(ctx.workspaces.list)
      const panel = useHostSnapshot(ctx.layout.panelInfo)
      const catalogs = useMemo(() => createCatalogs(sessions, workspaces), [sessions, workspaces])
      const current = currentSession(sessions, panel)
      const [query, setQuery] = useState('')
      const [composing, setComposing] = useState(false)
      const [searchResult, setSearchResult] = useState(null)
      const [selection, setSelection] = useState(null)
      const [error, setError] = useState(null)
      const dialog = useRef(null)
      const input = useRef(null)
      const activeRow = useRef(null)
      const listId = useId()
      const { mode, filter } = parseQuery(query)
      const [queryLabel, sectionLabel, emptyLabel] = labels[mode]
      const catalogReady = sessions.phase === 'ready' && workspaces.phase === 'ready'
      const localRows = mode === 'sessions' ? searchSessionRows(catalogs.sessions, filter, current?.id) : emptyRows
      const contentQuery = contentSearchQuery(mode, filter, localRows.length, catalogReady)
      const request = useMemo(() => composing || contentQuery === null ? null : { query: contentQuery }, [composing, contentQuery])
      const content = request !== null && searchResult?.request === request ? searchResult.value : null
      useEffect(() => {
        if (request !== null) {
          return scheduleContentSearch(ctx.sessions, request.query, value => setSearchResult({ request, value }))
        }
      }, [ctx, request])

      const workspaceRows = mode === 'workspaces' ? catalogs.workspaces : emptyRows
      const access = useMemo(() => workspaceAccessSnapshot(ctx.remoteAccess, workspaceRows), [ctx, workspaceRows])
      const grants = useSyncExternalStore(access.subscribe, access.getSnapshot)
      const showingContent = mode === 'content' || contentQuery !== null
      const rows = mode === 'commands'
        ? searchCommands(filter, t).map(row => ({
          ...row, title: t(row.label), disabled: missingCommandSession(row, current),
        }))
        : mode === 'workspaces'
          ? workspaceRows.filter((row, index) => grants[index] === '1' && matches(filter, row.title, row.detail))
          : showingContent
            ? content?.status === 'ready' ? contentSessionRows(catalogs.sessions, content.items, current?.id) : emptyRows
            : localRows
      const activeIndex = Math.max(0, rows.findIndex(row => row.id === selection))
      const active = rows[activeIndex]
      const loading = mode === 'workspaces' ? workspaces.phase !== 'ready'
        : mode === 'content' || mode === 'sessions' ? !catalogReady : false
      const searching = request !== null && content === null
      const section = showingContent ? 'contentResults' : sectionLabel
      const optionId = index => `${listId}-option-${index}`

      useLayoutEffect(() => {
        const node = dialog.current
        node.showModal()
        input.current.focus({ preventScroll: true })
        return () => { if (node.open) node.close() }
      }, [])
      useEffect(() => {
        activeRow.current?.scrollIntoView({ block: 'nearest' })
      }, [mode, active?.id, activeIndex])

      function close() {
        dialog.current?.close()
        dismiss()
      }

      function changeQuery(value) {
        setQuery(value)
        setSelection(null)
        setError(null)
      }

      function selectCommand(command) {
        if (command.id === 'new' || command.id === 'search-content') {
          changeQuery(`${command.token} `)
          input.current?.focus({ preventScroll: true })
          return
        }
        const target = currentSession(ctx.sessions.list.getSnapshot(), ctx.layout.panelInfo.getSnapshot())
        if (missingCommandSession(command, target)) {
          setError('sessionRequired')
          return
        }
        let started
        if (command.id === 'settings') {
          started = openNativeSettings(ctx.slots, close)
        } else if (command.id === 'open') {
          const collapsed = Boolean(dialog.current?.closest('[data-sidebar-collapsed]'))
          started = openNativeWorkspacePicker(ctx.slots, close, collapsed ? () => ctx.layout.toggleSidebar() : undefined)
        } else if (command.id === 'fork') {
          started = ctx.remoteAccess.source('session', target.id, 'session/fork').getSnapshot()
          if (started) {
            close()
            void runSessionFork(ctx.uiWorkspace, target.id, key => ctx.contextMenus.notify(t(key)))
          }
        } else if (command.scope === 'session') {
          started = openSidebarTab(ctx.get('sidebarRight'), ctx.get('sidebarRightTabs'), command.id, target, close,
            ctx.get('webTerminals'))
        } else {
          started = runSessionMenuCommand(ctx.contextMenus, command.id, target, close)
        }
        if (!started) {
          setError('commandUnavailable')
          input.current?.focus({ preventScroll: true })
        }
      }

      function select(row) {
        if (!row) return
        if (mode === 'commands') selectCommand(row)
        else {
          if (mode === 'workspaces' && !workspaceCreateSource(ctx.remoteAccess, row.id).getSnapshot()) {
            setError('workspaceUnavailable')
            return
          }
          close()
          runNavigation(ctx.uiWorkspace, mode, row.id)
        }
      }

      function handleKey(event) {
        if (composing || event.nativeEvent.isComposing || event.keyCode === 229) return
        if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
        if (event.key === ' ' && event.repeat && query === '') {
          event.preventDefault()
          return
        }
        const numbered = mode === 'sessions' ? sessionNumberTarget(rows, query, event.key) : undefined
        if (numbered) {
          event.preventDefault()
          if (!event.repeat) select(numbered)
          return
        }
        switch (event.key) {
          case 'ArrowDown':
          case 'ArrowUp': {
            if (rows.length === 0) return
            event.preventDefault()
            const index = stepSelection(activeIndex, rows.length, event.key === 'ArrowDown' ? 1 : -1)
            setSelection(rows[index].id)
            break
          }
          case 'Enter': {
            event.preventDefault()
            if (event.repeat) return
            const completion = mode === 'commands' ? commandCompletion(active, filter) : undefined
            if (completion) changeQuery(completion)
            else select(active)
            break
          }
        }
      }

      function renderSearchStatus() {
        if (mode === 'content' && !filter) return h('p', { className: 'dsh-sp-message' }, t('contentPrompt'))
        if (searching) return h('p', { className: 'dsh-sp-message dsh-sp-loading' },
          h('span', { className: 'dsh-sp-spinner', 'aria-hidden': true }), t('contentLoading'))
        if (content?.status === 'unavailable') return h('div', { className: 'dsh-sp-message dsh-sp-config' },
          h('p', null, t('contentUnavailable')), h('p', null, t('contentConfig')))
        if (showingContent && composing) return null
        const message = content?.status === 'error' ? 'contentFailed'
          : content?.hasMore ? 'contentMore'
            : content?.status === 'ready' && rows.length > 0 ? 'contentFound'
              : rows.length === 0 ? loading ? 'loading' : showingContent ? 'contentEmpty' : emptyLabel : null
        return message && h('p', { className: 'dsh-sp-message' }, t(message, { count: rows.length }))
      }

      return h('dialog', {
        ref: dialog, className: 'dsh-sp', role: 'dialog', 'aria-label': t('title'), 'aria-modal': true,
        'data-shortcut-modal': modalId,
        onCancel(event) { event.preventDefault(); close() },
        onClick(event) {
          if (event.target !== event.currentTarget) return
          const bounds = event.currentTarget.getBoundingClientRect()
          if (event.clientX < bounds.left || event.clientX > bounds.right
            || event.clientY < bounds.top || event.clientY > bounds.bottom) close()
        },
      },
      h('style', null, css),
      h('div', { className: 'dsh-sp-head' },
        h('input', {
          ref: input, className: 'dsh-sp-input', value: query, placeholder: t(queryLabel),
          role: 'combobox', 'aria-label': t(queryLabel), 'aria-autocomplete': 'list',
          'aria-controls': listId, 'aria-expanded': true,
          'aria-activedescendant': active ? optionId(activeIndex) : undefined,
          spellCheck: false, autoComplete: 'off',
          onCompositionStart: () => setComposing(true), onCompositionEnd: () => setComposing(false),
          onChange: event => changeQuery(event.target.value), onKeyDown: handleKey,
        }),
        h('button', { type: 'button', className: 'dsh-sp-btn dsh-sp-close', onClick: close,
          'aria-label': t('close'), title: t('close') }, '×'),
      ),
      h('div', { className: 'dsh-sp-scroll' },
        h('p', { className: 'dsh-sp-section' }, t(section)),
        h('div', { role: 'status' }, renderSearchStatus()),
        h('div', { id: listId, role: 'listbox', 'aria-label': t(section), 'aria-busy': loading || searching || undefined }, rows.map((row, index) => {
          const digit = mode === 'sessions' ? sessionNumberKey(query, index) : undefined
          const status = mode === 'sessions' || mode === 'content' ? sessionRowStatus(row, sessions, statuses) : undefined
          const statusLabel = status && t(sessionStatusLabels[status])
          const line = [
            mode === 'sessions' && query === '' && h('kbd', {
              className: `dsh-sp-token dsh-sp-number${digit ? '' : ' dsh-sp-number-empty'}`, 'aria-hidden': true,
            }, digit),
            row.token && h('kbd', { className: 'dsh-sp-token' }, row.token),
            h('span', { className: 'dsh-sp-title', title: row.title }, row.title),
            row.detail && h('span', { className: 'dsh-sp-detail', title: row.detail }, row.detail),
            status && h('span', { className: 'dsh-sp-status', 'data-status': status, title: statusLabel },
              h('span', { className: 'dsh-sp-status-dot', 'aria-hidden': true }),
              h('span', { className: 'dsh-sp-status-label' }, statusLabel)),
          ]
          return h('div', {
            key: row.id, id: optionId(index), ref: index === activeIndex ? activeRow : undefined,
            className: showingContent ? 'dsh-sp-option dsh-sp-content-option' : 'dsh-sp-option',
            role: 'option', 'aria-selected': index === activeIndex,
            'aria-disabled': row.disabled || undefined, 'aria-keyshortcuts': digit,
            onPointerMove: event => { if (event.pointerType === 'mouse') setSelection(row.id) },
            onMouseDown: event => event.preventDefault(), onClick: () => select(row),
          }, ...(showingContent ? [h('span', { className: 'dsh-sp-option-line' }, ...line),
            row.snippet && h('span', { className: 'dsh-sp-snippet', title: row.snippet }, row.snippet)] : line))
        })),
      ),
      error && h('p', { className: 'dsh-sp-message dsh-sp-error', role: 'status' }, t(error)),
      h('div', { className: 'dsh-sp-foot' }, commands.filter(row => row.footer).map(row => h('button', {
        key: row.id, type: 'button', className: 'dsh-sp-btn',
        disabled: missingCommandSession(row, current),
        onClick: () => selectCommand(row),
      }, h('kbd', { className: 'dsh-sp-token' }, row.token), t(row.label)))),
      )
    }

    return {
      inject: ['slots', 'locale', 'shortcuts', 'layout', 'sessions', 'workspaces', 'uiWorkspace', 'contextMenus', 'remoteAccess'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(ns, dictionaries), `${ns}: dictionaries`)
        const t = ctx.locale.bind(ns)
        const space = createSpacePreference(() => window.localStorage)
        ctx.effect(() => {
          window.addEventListener('storage', space.onStorage)
          return () => window.removeEventListener('storage', space.onStorage)
        }, `${ns}: preference sync`)
        ctx.slots.inject('settings.general.item', () => ctx.slots.register({
          name: 'settings.general.item', id: `${ns}.space`, order: 17, locale: ns,
        }, function SpaceSetting({ t }) {
          const enabled = useSyncExternalStore(space.subscribe, space.getSnapshot)
          const [failed, setFailed] = useState(false)
          const label = useId()
          return h('div', { className: 'dsh-sp-setting' },
            h('style', null, settingsCss),
            h('div', null, h('div', { id: label }, t('spaceSetting')),
              failed && h('div', { className: 'dsh-sp-setting-error', role: 'alert' }, t('spaceSaveFailed'))),
            h('button', {
              type: 'button', role: 'switch', className: 'dsh-sp-switch', 'aria-checked': enabled, 'aria-labelledby': label,
              onClick: () => setFailed(!space.save(!space.getSnapshot())),
            }),
          )
        }))
        ctx.slots.inject('shell.overlay', function* () {
          let visible = false
          const listeners = new Set()
          const subscribe = listener => { listeners.add(listener); return () => listeners.delete(listener) }
          const snapshot = () => visible
          const update = value => {
            if (value === visible) return
            visible = value
            for (const listener of listeners) listener()
          }
          yield ctx.slots.register({ name: 'shell.overlay', id: ns, locale: ns }, function PaletteOverlay({ t, useSessionStatus }) {
            if (!useSyncExternalStore(subscribe, snapshot)) return null
            const props = { ctx, t, dismiss: () => update(false) }
            return typeof useSessionStatus === 'function' ? h(LivePalette, { ...props, useSessionStatus }) : h(Palette, props)
          })
          yield ctx.shortcuts.register(createShortcut(() => t('title'), () => update(!visible)))
          const focusShortcut = createFocusShortcut(ctx, window.document, () => t('focusComposer'))
          yield ctx.shortcuts.register(focusShortcut)
          if (ctx.shortcuts.runtime === 'web') {
            const keydown = event => {
              if (!visible) handleFocusShortcutKey(event, ctx.shortcuts, focusShortcut)
            }
            window.addEventListener('keydown', keydown, true)
            yield () => window.removeEventListener('keydown', keydown, true)
          }
          yield ctx.shortcuts.observeFixedInput(input => {
            if (visible || !space.getSnapshot()) return
            const canOpen = canOpenWithSpace(input, sessionId => {
              const binding = ctx.sessions.binding(sessionId)
              return binding && ctx.get('conversation')?.input.for(binding.ctx).state.getSnapshot()
            })
            if (!canOpen) return
            input.consume()
            update(true)
          })
        })
      },
    }
  },
})
