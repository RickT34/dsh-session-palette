import { createShortcut, modalId, openNativeRename, runNavigation, workspaceAccessSnapshot, workspaceCreateSource } from './actions.js'
import { dictionaries } from './locales.js'
import { commands, createCatalogs, currentSession, matches, matchesCommand, parseQuery, searchSessionRows,
  sessionNumberKey, sessionNumberTarget, stepSelection } from './model.js'
import css from './palette.css'

const ns = 'dsh-session-palette'
const emptyRows = []
const labels = {
  sessions: ['sessionQuery', 'recent', 'noSessions'],
  workspaces: ['workspaceQuery', 'workspaces', 'noWorkspaces'],
  commands: ['commandQuery', 'commands', 'noCommands'],
}

window.__ModuleLoader__.load({
  id: ns,
  factory(require) {
    const { createElement: h, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } = require('react')

    function Palette({ ctx, t, dismiss }) {
      const sessions = useSyncExternalStore(ctx.sessions.list.subscribe, ctx.sessions.list.getSnapshot)
      const workspaces = useSyncExternalStore(ctx.workspaces.list.subscribe, ctx.workspaces.list.getSnapshot)
      const panel = useSyncExternalStore(ctx.layout.panelInfo.subscribe, ctx.layout.panelInfo.getSnapshot)
      const catalogs = useMemo(() => createCatalogs(sessions, workspaces), [sessions, workspaces])
      const current = currentSession(sessions, panel)
      const [query, setQuery] = useState('')
      const [selection, setSelection] = useState(null)
      const [error, setError] = useState(null)
      const dialog = useRef(null)
      const input = useRef(null)
      const activeRow = useRef(null)
      const listId = useId()
      const { mode, filter } = parseQuery(query)
      const [queryLabel, sectionLabel, emptyLabel] = labels[mode]
      const workspaceRows = mode === 'workspaces' ? catalogs.workspaces : emptyRows
      const access = useMemo(() => workspaceAccessSnapshot(ctx.remoteAccess, workspaceRows), [ctx, workspaceRows])
      const grants = useSyncExternalStore(access.subscribe, access.getSnapshot)
      const rows = mode === 'commands'
        ? commands.filter(row => matchesCommand(filter, row, t(row.label))).map(row => ({
          ...row, title: t(row.label), disabled: row.id === 'rename' && (!current || current.blank),
        }))
        : mode === 'workspaces'
          ? workspaceRows.filter((row, index) => grants[index] === '1' && matches(filter, row.title, row.detail))
          : searchSessionRows(catalogs.sessions, filter, current?.id)
      const activeIndex = Math.max(0, rows.findIndex(row => row.id === selection))
      const active = rows[activeIndex]
      const loading = mode === 'workspaces' ? workspaces.phase !== 'ready' : mode === 'sessions' && sessions.phase !== 'ready'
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

      function selectCommand(id) {
        if (id === 'new') {
          changeQuery('/n ')
          input.current?.focus({ preventScroll: true })
        } else if (id === 'rename') {
          const target = currentSession(ctx.sessions.list.getSnapshot(), ctx.layout.panelInfo.getSnapshot())
          if (!openNativeRename(ctx.contextMenus, target, close)) {
            setError('renameUnavailable')
            input.current?.focus({ preventScroll: true })
          }
        }
      }

      function select(row) {
        if (!row || row.disabled) return
        if (mode === 'commands') selectCommand(row.id)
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
        if (event.nativeEvent.isComposing || event.keyCode === 229) return
        if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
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
          case 'Enter':
            event.preventDefault()
            select(active)
            break
        }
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
          onChange: event => changeQuery(event.target.value), onKeyDown: handleKey,
        }),
        h('button', { type: 'button', className: 'dsh-sp-btn dsh-sp-close', onClick: close,
          'aria-label': t('close'), title: t('close') }, '×'),
      ),
      h('div', { className: 'dsh-sp-scroll' },
        h('p', { className: 'dsh-sp-section' }, t(sectionLabel)),
        rows.length === 0 && h('p', { className: 'dsh-sp-message', role: 'status' }, t(loading ? 'loading' : emptyLabel)),
        h('div', { id: listId, role: 'listbox', 'aria-label': t(sectionLabel) }, rows.map((row, index) => {
          const digit = mode === 'sessions' ? sessionNumberKey(query, index) : undefined
          return h('div', {
            key: row.id, id: optionId(index), ref: index === activeIndex ? activeRow : undefined,
            className: 'dsh-sp-option', role: 'option', 'aria-selected': index === activeIndex,
            'aria-disabled': row.disabled || undefined, 'aria-keyshortcuts': digit,
            onPointerMove: event => { if (event.pointerType === 'mouse') setSelection(row.id) },
            onMouseDown: event => event.preventDefault(), onClick: () => select(row),
          }, mode === 'sessions' && query === '' && h('kbd', {
            className: `dsh-sp-token dsh-sp-number${digit ? '' : ' dsh-sp-number-empty'}`, 'aria-hidden': true,
          }, digit), row.token && h('kbd', { className: 'dsh-sp-token' }, row.token),
          h('span', { className: 'dsh-sp-title', title: row.title }, row.title),
          row.detail && h('span', { className: 'dsh-sp-detail', title: row.detail }, row.detail))
        })),
      ),
      error && h('p', { className: 'dsh-sp-message dsh-sp-error', role: 'status' }, t(error)),
      h('div', { className: 'dsh-sp-foot' }, commands.map(row => h('button', {
        key: row.id, type: 'button', className: 'dsh-sp-btn',
        disabled: row.id === 'rename' && (!current || current.blank),
        onClick: () => selectCommand(row.id),
      }, h('kbd', { className: 'dsh-sp-token' }, row.token), t(row.label)))),
      )
    }

    return {
      inject: ['slots', 'locale', 'shortcuts', 'layout', 'sessions', 'workspaces', 'uiWorkspace', 'contextMenus', 'remoteAccess'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(ns, dictionaries), `${ns}: dictionaries`)
        const t = ctx.locale.bind(ns)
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
          yield ctx.slots.register({ name: 'shell.overlay', id: ns, locale: ns }, function PaletteOverlay({ t }) {
            return useSyncExternalStore(subscribe, snapshot) ? h(Palette, { ctx, t, dismiss: () => update(false) }) : null
          })
          yield ctx.shortcuts.register(createShortcut(() => t('title'), () => update(!visible)))
        })
      },
    }
  },
})
