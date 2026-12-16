import { projectColor } from '../lib/palette'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router'
import { AnimatePresence, motion } from 'motion/react'
import {
  ArrowDownWideNarrow, ArrowLeft, ArrowRight, ArrowUpNarrowWide, Calendar, Palette, ChartNoAxesColumn, Columns3, NotebookText, Eye, EyeOff, Filter, Layers, List, Plus, Search, Settings2, SlidersHorizontal, SortAsc, Table2, Trash2, X,
} from 'lucide-react'
import { useStore } from '../lib/store'
import { useCardNav } from '../lib/nav'
import { projectProps } from '../lib/props'
import { deadlineKey } from '../lib/deadline'
import { DATE_FILTERS, VALUE_FILTERS, YESNO_FILTERS, applyFilter, filterCount, filterKind, groupLabels, projectGroups, projectViews, visibleCards } from '../lib/cards'
import { BoardView } from '../views/BoardView'
import { TableView } from '../views/TableView'
import { ListView } from '../views/ListView'
import { CalendarView, colorGroup } from '../views/CalendarView'
import { ReportView } from '../views/ReportView'
import { NotesBoard } from '../components/Notes'
import { SortEditor, sortName as sortNameOf } from '../components/SortEditor'
import { SortableList, SortableRow } from '../components/Sortable'
import { arrayMove } from '@dnd-kit/sortable'
import { Button, cx, Divider, IconButton, LabelChip, MenuItem, MenuLabel, Popover, spring, Toggle, usePopover } from '../components/ui'
import { ProjectIcon } from '../components/Icons'

export const VIEW_KINDS = [
  { id: 'board', name: 'Tablero', icon: Columns3 },
  { id: 'table', name: 'Tabla', icon: Table2 },
  { id: 'list', name: 'Lista', icon: List },
  { id: 'calendar', name: 'Calendario', icon: Calendar },
  { id: 'report', name: 'Informe de jornadas', icon: ChartNoAxesColumn },
]
const kindIcon = (k) => VIEW_KINDS.find((v) => v.id === k)?.icon || List

export function ProjectPage() {
  const { projectId } = useParams()
  const id = Number(projectId)
  const s = useStore()
  const project = s.projects[id]
  const views = useMemo(() => projectViews(s, id), [s.views, id]) // eslint-disable-line react-hooks/exhaustive-deps
  const [params, setParams] = useSearchParams()
  const nav = useNavigate()
  const storedView = (() => {
    try {
      return localStorage.getItem(`mentodo:view:${id}`)
    } catch {
      return null
    }
  })()
  const rawView = params.get('v') || storedView
  // «Apuntes» es una pestaña fija del proyecto, no una vista guardada
  const notesTab = rawView === 'notes'
  const view = notesTab ? null : views.find((v) => v.id === Number(rawView)) || views[0]
  const [search, setSearch] = useState('')
  const [searching, setSearching] = useState(false)
  const notesCount = useMemo(() => Object.values(s.notes).filter((n) => n.project_id === id).length, [s.notes, id])

  // Pestañas en su orden: las vistas por su posición y «Apuntes» donde se
  // haya colocado (al final si nunca se ha movido)
  const tabs = useMemo(() => {
    const list = views.map((v) => ({ id: `v${v.id}`, view: v, pos: v.position }))
    list.push({ id: 'notes', pos: project?.notes_tab_position ?? Infinity })
    return list.sort((a, b) => a.pos - b.pos)
  }, [views, project?.notes_tab_position])
  const tabIds = tabs.map((t) => t.id)
  const reorderTabs = (ids) =>
    ids.forEach((tid, i) => {
      if (tid === 'notes') {
        if (project.notes_tab_position !== i) s.updateProject(project.id, { notes_tab_position: i })
      } else {
        const v = s.views[Number(tid.slice(1))]
        if (v && v.position !== i) s.updateView(v.id, { position: i })
      }
    })
  const moveTab = (tid, dir) => {
    const i = tabIds.indexOf(tid)
    if (i + dir < 0 || i + dir >= tabIds.length) return
    reorderTabs(arrayMove(tabIds, i, i + dir))
  }

  useEffect(() => {
    try {
      localStorage.setItem(`mentodo:view:${id}`, notesTab ? 'notes' : String(view?.id ?? ''))
    } catch {}
  }, [view, id, notesTab])

  useEffect(() => {
    setSearch('')
    setSearching(false)
  }, [id])

  const cards = useMemo(() => {
    if (!view) return []
    const filter = { ...(view.config.filter || {}), hide_done: view.config.hide_done, text: search }
    return applyFilter(visibleCards(s, id), filter, s)
  }, [s.cards, s.hidden, s.labels, view, id, search]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!project) return s.status === 'ready' ? <Navigate to="/" replace /> : null

  const selectView = (v) => {
    const p = new URLSearchParams(params)
    p.delete('nota')
    p.set('v', v.id)
    setParams(p, { replace: true })
  }
  const { open: openCard } = useCardNav()

  const total = visibleCards(s, id)
  const done = total.filter((c) => c.done).length

  return (
    <div className="flex min-h-full flex-1 flex-col">
      <ProjectHeader project={project} done={done} total={total.length} onSettings={() => nav(`/p/${id}/ajustes`)} />

      {/* Pestañas tipo carpeta: la activa se funde con el lienzo de debajo,
          donde va la vista. Arriba se elige qué ver; abajo, la vista. La fila
          baja 1px (-mb-px) para que la pestaña activa tape el borde del lienzo; su
          fondo no cubre ese último píxel, para que bajo las demás se vea la línea */}
      <div data-sticky-bar className="sticky top-0 z-10 -mb-px bg-[linear-gradient(var(--bg),var(--bg))] bg-no-repeat [background-size:100%_calc(100%-1px)] pl-2.5 pt-3 [@media(hover:none)]:pr-2.5">
        <div className="flex h-10 items-end gap-1 overflow-x-auto touch-pan-x overflow-y-hidden overscroll-x-contain pr-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {/* Las pestañas se ordenan arrastrando (en el móvil, manteniendo
                pulsada) o con «Mover…» en su menú */}
            <SortableList ids={tabIds} onReorder={reorderTabs} handle={false} horizontal>
              {() =>
                tabs.map((t, i) => (
                  <SortableRow key={t.id} id={t.id} handle={false} className="shrink-0 touch-drag">
                    {() => {
                      const move = { left: i > 0 ? () => moveTab(t.id, -1) : null, right: i < tabs.length - 1 ? () => moveTab(t.id, 1) : null }
                      return t.id === 'notes' ? (
                        <NotesTab active={notesTab} count={notesCount} onSelect={() => selectView({ id: 'notes' })} move={move} />
                      ) : (
                        <ViewTab view={t.view} active={t.view.id === view?.id} onSelect={() => selectView(t.view)} canDelete={views.length > 1} move={move} />
                      )
                    }}
                  </SortableRow>
                ))
              }
            </SortableList>
            <div className="self-center">
              <NewViewButton project={project} onCreated={selectView} />
            </div>
        </div>
      </div>

      {/* Lienzo de la vista: su barra de opciones arriba (fija al hacer scroll) y la vista */}
      <div className="mb-2.5 ml-2.5 flex flex-1 flex-col rounded-2xl rounded-tl-none [@media(hover:none)]:mr-2.5 border border-[color-mix(in_oklab,var(--ink)_14%,transparent)] bg-surface shadow-soft">
        {!notesTab && (
          <div data-sticky-bar className="sticky top-[52px] z-[9] flex min-h-12 items-center gap-2 rounded-tr-2xl border-b border-line bg-[color-mix(in_oklab,var(--surface)_92%,transparent)] px-3 py-2 backdrop-blur-md sm:px-4">
            <SearchField value={search} onChange={setSearch} />
            {view && (
              <Toolbar
                project={project}
                view={view}
                count={cards.length}
                onNew={async () => {
                  const c = await s.createCard({ project_id: project.id, title: '' })
                  if (c) openCard(c)
                }}
              />
            )}
          </div>
        )}

      <div key={notesTab ? 'notes' : view?.id} className="entra flex flex-1 flex-col pt-3" style={{ '--entra-desde': 'translateY(6px)', '--entra-dura': '240ms' }}>
          {notesTab && (
            <div className="px-4 pb-16 pt-2 sm:px-8">
              <NotesBoard projectId={project.id} />
            </div>
          )}
          {view?.kind === 'board' && <BoardView project={project} view={view} cards={cards} onOpen={openCard} />}
          {view?.kind === 'table' && <TableView project={project} view={view} cards={cards} onOpen={openCard} />}
          {view?.kind === 'list' && <ListView project={project} view={view} cards={cards} onOpen={openCard} />}
          {view?.kind === 'calendar' && <CalendarView project={project} view={view} cards={cards} onOpen={openCard} />}
          {view?.kind === 'report' && <ReportView project={project} view={view} onOpen={openCard} />}
      </div>
      </div>
    </div>
  )
}

/* Buscar por título dentro del proyecto: siempre a la vista; «/» lo enfoca */
function SearchField({ value, onChange }) {
  const ref = useRef(null)
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return
      const t = e.target
      if (t.closest?.('input, textarea, select, [contenteditable="true"]')) return
      e.preventDefault()
      ref.current?.focus()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  return (
    <label className="group/search relative flex h-8 w-36 shrink-0 items-center rounded-lg bg-[color-mix(in_oklab,var(--ink)_5%,transparent)] transition-[width,background-color] focus-within:w-56 focus-within:bg-sunken focus-within:ring-2 focus-within:ring-[color-mix(in_oklab,var(--accent)_35%,transparent)] sm:w-48 sm:focus-within:w-64">
      <Search size={14} className="pointer-events-none absolute left-2.5 text-faint" />
      <input
        ref={ref}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => e.key === 'Escape' && (onChange(''), e.currentTarget.blur())}
        placeholder="Buscar…"
        className="h-full w-full min-w-0 bg-transparent pl-8 pr-7 text-[16px] outline-none placeholder:text-faint sm:text-[13px]"
      />
      {value ? (
        <button type="button" aria-label="Borrar búsqueda" onClick={() => onChange('')} className="absolute right-1.5 grid size-5 place-items-center rounded text-faint hover:text-ink">
          <X size={13} />
        </button>
      ) : (
        <kbd className="pointer-events-none absolute right-2 rounded border border-line px-1 font-sans text-[10.5px] leading-4 text-faint max-sm:hidden group-focus-within/search:hidden">/</kbd>
      )}
    </label>
  )
}

/* Texto editable en el sitio que crece hacia abajo en vez de cortarse */
function AutoText({ defaultValue, onCommit, className, placeholder }) {
  const ref = useRef(null)
  const fit = () => {
    const el = ref.current
    if (el) {
      el.style.height = 'auto'
      // Vacío, se mide con el texto de ejemplo: si no, en pantallas
      // estrechas el ejemplo salía cortado en una sola línea
      if (!el.value && el.placeholder) {
        el.value = el.placeholder
        el.style.height = el.scrollHeight + 'px'
        el.value = ''
      } else el.style.height = el.scrollHeight + 'px'
    }
  }
  useLayoutEffect(fit, [])
  useEffect(() => {
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [])
  return (
    <textarea
      ref={ref}
      rows={1}
      defaultValue={defaultValue}
      placeholder={placeholder}
      onInput={fit}
      onBlur={(e) => onCommit(e.target.value.replace(/\n/g, ' '))}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          e.currentTarget.blur()
        }
      }}
      className={cx('block resize-none overflow-hidden bg-transparent outline-none', className)}
    />
  )
}



function ProjectHeader({ project, done, total, onSettings }) {
  const updateProject = useStore((s) => s.updateProject)
  const pct = total ? Math.round((done / total) * 100) : 0
  const c = projectColor(project)
  return (
    // Portada: recuadro de color plano del proyecto con todo lo suyo dentro
    <div className="pb-1 pl-2.5 pt-2.5 [@media(hover:none)]:pr-2.5">
      <div className="relative rounded-2xl px-4 py-4 sm:px-6 sm:py-5" style={{ background: `color-mix(in oklab, ${c} 22%, var(--surface))` }}>
        <div className="flex items-center gap-4">
          <div
            className="grid size-14 shrink-0 place-items-center rounded-2xl shadow-[0_1px_2px_rgb(0_0_0/0.06)] sm:size-16"
            style={{ background: `color-mix(in oklab, ${c} 8%, var(--surface))` }}
          >
            <ProjectIcon project={project} size={28} className="sm:size-8" />
          </div>
          <div className="min-w-0 flex-1">
            <AutoText
              key={project.id + project.name}
              defaultValue={project.name}
              onCommit={(v) => v.trim() && v !== project.name && updateProject(project.id, { name: v.trim() })}
              className="w-full text-[24px] font-semibold leading-[32px] tracking-[-0.03em] sm:text-[28px] sm:leading-[36px]"
            />
            <AutoText
              key={project.id + 'd' + project.description}
              defaultValue={project.description}
              placeholder="Añade una descripción o el porqué del proyecto…"
              onCommit={(v) => v !== project.description && updateProject(project.id, { description: v })}
              className="mt-0.5 w-full text-[14.5px] leading-[22px] text-muted placeholder:text-[color-mix(in_oklab,var(--ink)_45%,transparent)]"
            />
          </div>
          <IconButton label="Ajustes del proyecto" onClick={onSettings} className="self-start bg-[color-mix(in_oklab,var(--surface)_60%,transparent)]">
            <Settings2 size={17} />
          </IconButton>
        </div>
        {total > 0 && (
          <div className="mt-4 flex items-center gap-3">
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-[color-mix(in_oklab,var(--surface)_65%,transparent)]">
              <div
                className="h-full origin-left rounded-full"
                style={{ background: c, transform: `scaleX(${pct / 100})`, transition: 'transform .6s cubic-bezier(.32,.72,0,1)' }}
              />
            </div>
            <span className="text-[12.5px] leading-5 tabular-nums text-muted">
              <span className="font-semibold text-ink">{pct}%</span> · {done} de {total} terminadas
            </span>
            {project.archived && <span className="rounded-md bg-[color-mix(in_oklab,var(--surface)_65%,transparent)] px-2 py-0.5 text-[12px] text-muted">Aparcado</span>}
          </div>
        )}
      </div>
    </div>
  )
}

function ViewTab({ view, active, onSelect, canDelete, move }) {
  const Icon = kindIcon(view.kind)
  const menu = usePopover()
  const { updateView, deleteView } = useStore.getState()
  return (
    <div className="relative">
      <button
        onClick={(e) => (active ? menu.toggle(e) : onSelect())}
        className={cx('relative isolate flex h-10 items-center gap-1.5 whitespace-nowrap rounded-t-xl px-3.5 text-[13.5px] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-accent', active ? 'font-semibold text-ink' : 'text-muted hover:bg-hover hover:text-ink')}
      >
        <Icon size={15} />
        {view.name}
        {active && (
          <>
            {/* Carpeta de la pestaña activa (se desliza de una a otra) */}
            <motion.span layoutId="view-bg" transition={spring} className="absolute inset-0 -z-10 rounded-t-xl border border-b-0 border-[color-mix(in_oklab,var(--ink)_14%,transparent)] bg-surface" />
          </>
        )}
      </button>
      <Popover open={menu.open} anchor={menu.anchor} onClose={menu.close} width={230}>
        <div className="px-1 pb-1">
          <input
            defaultValue={view.name}
            onBlur={(e) => e.target.value.trim() && e.target.value !== view.name && updateView(view.id, { name: e.target.value.trim() })}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
            className="h-9 w-full rounded-lg bg-sunken px-2.5 text-[14px] outline-none"
          />
        </div>
        <MoveItems move={move} close={menu.close} />
        <MenuLabel>Tipo de vista</MenuLabel>
        {VIEW_KINDS.map((k) => (
          <MenuItem key={k.id} icon={k.icon} active={view.kind === k.id} onClick={() => updateView(view.id, { kind: k.id })}>
            {k.name}
          </MenuItem>
        ))}
        {canDelete && (
          <>
            <Divider />
            <MenuItem icon={Trash2} danger onClick={() => (menu.close(), deleteView(view.id))}>
              Eliminar vista
            </MenuItem>
          </>
        )}
      </Popover>
    </div>
  )
}

function NotesTab({ active, count, onSelect, move }) {
  const menu = usePopover()
  return (
    <>
      <button
        onClick={(e) => (active ? menu.toggle(e) : onSelect())}
        className={cx('relative isolate flex h-10 items-center gap-1.5 whitespace-nowrap rounded-t-xl px-3.5 text-[13.5px] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-accent', active ? 'font-semibold text-ink' : 'text-muted hover:bg-hover hover:text-ink')}
      >
        <NotebookText size={15} />
        Apuntes
        {count > 0 && <span className="text-[12px] tabular-nums text-faint">{count}</span>}
        {active && (
          <>
            {/* Carpeta de la pestaña activa (se desliza de una a otra) */}
            <motion.span layoutId="view-bg" transition={spring} className="absolute inset-0 -z-10 rounded-t-xl border border-b-0 border-[color-mix(in_oklab,var(--ink)_14%,transparent)] bg-surface" />
          </>
        )}
      </button>
      <Popover open={menu.open} anchor={menu.anchor} onClose={menu.close} width={230}>
        <MoveItems move={move} close={menu.close} />
      </Popover>
    </>
  )
}

function MoveItems({ move, close }) {
  if (!move || (!move.left && !move.right)) return null
  return (
    <>
      <MenuItem icon={ArrowLeft} onClick={() => (close(), move.left())} className={move.left ? '' : 'pointer-events-none opacity-40'}>
        Mover a la izquierda
      </MenuItem>
      <MenuItem icon={ArrowRight} onClick={() => (close(), move.right())} className={move.right ? '' : 'pointer-events-none opacity-40'}>
        Mover a la derecha
      </MenuItem>
      <Divider />
    </>
  )
}

function NewViewButton({ project, onCreated }) {
  const pop = usePopover()
  const s = useStore()
  const create = async (kind) => {
    pop.close()
    const groups = projectGroups(s, project.id)
    const k = VIEW_KINDS.find((x) => x.id === kind)
    const v = await s.createView({
      project_id: project.id,
      name: k.name,
      kind,
      config: { group_by: kind === 'board' ? groups[0]?.id : null, sort: [], filter: {}, hide_done: false },
    })
    if (v) onCreated(v)
  }
  return (
    <>
      <IconButton label="Nueva vista" size="sm" onClick={pop.toggle} className="ml-1 shrink-0">
        <Plus size={15} />
      </IconButton>
      <Popover open={pop.open} anchor={pop.anchor} onClose={pop.close} width={200}>
        <MenuLabel>Nueva vista</MenuLabel>
        {VIEW_KINDS.map((k) => (
          <MenuItem key={k.id} icon={k.icon} onClick={() => create(k.id)}>
            {k.name}
          </MenuItem>
        ))}
      </Popover>
    </>
  )
}

function Toolbar({ project, view, count, onNew }) {
  const s = useStore()
  const groups = useMemo(() => projectGroups(s, project.id), [s.groups, project.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const display = usePopover()
  const filter = usePopover()
  const cfg = view.config
  const dateProps = projectProps(s, project.id).filter((p) => p.key === 'due' || p.field?.kind === 'date')
  const setCfg = (patch) => s.updateView(view.id, { config: { ...cfg, ...patch } })
  const sorts = cfg.sort || []
  const filterLabels = cfg.filter?.labels || []
  const nFilters = filterCount(cfg.filter)
  const propFilters = cfg.filter?.props || {}
  const setPropFilter = (key, val) => {
    const next = { ...propFilters }
    if (val == null || val === '') delete next[key]
    else next[key] = val
    setCfg({ filter: { ...cfg.filter, props: next } })
  }
  const sortName = (f) => sortNameOf(s, project, f)

  // ¿La vista se aparta de lo de siempre? Un punto en «Vista» lo avisa
  const customized = sorts.length > 0 || !!cfg.hide_done || (view.kind === 'board' && cfg.stack === false)
  const kind = view.kind
  const ruleChip = 'inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg pl-2 pr-1 text-[12.5px] font-medium'
  const dropX = (onClick, label) => (
    <button type="button" aria-label={`Quitar ${label}`} onClick={onClick} className="grid size-5 place-items-center rounded-md opacity-60 hover:bg-[color-mix(in_oklab,var(--ink)_10%,transparent)] hover:opacity-100">
      <X size={12} />
    </button>
  )
  const propNames = Object.fromEntries(projectProps(s, project.id).map((p) => [p.key, p.name]))
  const optName = (v) => [...DATE_FILTERS, ...YESNO_FILTERS, ...VALUE_FILTERS].find(([id]) => id === v)?.[1] || (v?.startsWith('has:') ? `contiene «${v.slice(4)}»` : v)

  return (
    <>
      <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto touch-pan-x overflow-y-hidden overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <button
          onClick={filter.toggle}
          className={cx(
            'inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 text-[13px] transition-colors',
            nFilters ? 'font-medium text-ink hover:bg-hover' : 'text-muted hover:bg-hover hover:text-ink',
          )}
        >
          <Filter size={14} />
          Filtrar
          {nFilters > 0 && <span className="grid h-[18px] min-w-[18px] place-items-center rounded-full bg-accent px-1 text-[11px] font-semibold text-accent-ink">{nFilters}</span>}
        </button>
        {/* Informe: los meses, del más antiguo al más reciente o al revés
            (con el año avanzado, el mes actual quedaba muy abajo) */}
        {kind === 'report' && (
          <button
            onClick={() => setCfg({ month_order: cfg.month_order === 'desc' ? 'asc' : 'desc' })}
            title="Cambiar el orden de los meses"
            className={cx(
              'inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 text-[13px] transition-colors hover:bg-hover',
              cfg.month_order === 'desc' ? 'font-medium text-ink' : 'text-muted hover:text-ink',
            )}
          >
            {cfg.month_order === 'desc' ? <ArrowDownWideNarrow size={14} /> : <ArrowUpNarrowWide size={14} />}
            {cfg.month_order === 'desc' ? 'Más reciente primero' : 'Más antiguo primero'}
          </button>
        )}
        {/* Cada filtro activo, como pastilla que se quita con su ✕ */}
        {filterLabels.map((id) => {
          const l = s.labels[id]
          if (!l) return null
          return (
            <span key={id} data-c={l.color} className={cx('lbl', ruleChip)}>
              <span className="opacity-70">{s.groups[l.group_id]?.name}:</span> {l.name}
              {dropX(() => setCfg({ filter: { ...cfg.filter, labels: filterLabels.filter((x) => x !== id) } }), l.name)}
            </span>
          )
        })}
        {Object.entries(propFilters)
          .filter(([, v]) => v != null && v !== '' && v !== 'has:')
          .map(([key, v]) => (
            <span key={key} className={cx(ruleChip, 'bg-accent-soft text-accent')}>
              <span className="opacity-70">{propNames[key] || key}:</span> {optName(v)}
              {dropX(() => setPropFilter(key, null), propNames[key] || key)}
            </span>
          ))}
        {nFilters > 1 && (
          <button onClick={() => setCfg({ filter: { ...cfg.filter, labels: [], props: {} } })} className="h-7 shrink-0 whitespace-nowrap rounded-lg px-2 text-[12.5px] text-faint hover:bg-hover hover:text-ink">
            Quitar todos
          </button>
        )}
      </div>

      <span className="shrink-0 whitespace-nowrap text-[12.5px] tabular-nums text-faint max-sm:hidden">
        {count === 1 ? '1 tarjeta' : `${count} tarjetas`}
      </span>
      {kind !== 'report' && (
        <button
          onClick={display.toggle}
          className="relative inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-line px-2.5 text-[13px] text-ink transition-colors hover:bg-hover"
        >
          <SlidersHorizontal size={14} />
          <span className="max-sm:hidden">Vista</span>
          {customized && <span className="absolute -right-0.5 -top-0.5 size-2 rounded-full bg-accent ring-2 ring-surface" />}
        </button>
      )}
      {kind !== 'report' && (
        <Button variant="primary" size="sm" onClick={onNew} className="shrink-0 max-sm:hidden sm:h-8">
          <Plus size={15} />
          <span className="max-sm:hidden">Nueva</span>
        </Button>
      )}

      {/* «Vista»: cómo se ve (agrupar, ordenar, fecha, color, terminadas) */}
      <Popover open={display.open} anchor={display.anchor} onClose={display.close} width={320}>
        {(kind === 'board' || kind === 'list') && (
          <>
            <MenuLabel>Agrupar por</MenuLabel>
            <div className="flex flex-wrap gap-1 px-2 pb-2">
              {kind === 'list' && <button onClick={() => setCfg({ group_by: null })} className={optChip(!cfg.group_by)}>Sin agrupar</button>}
              {groups.map((g) => (
                <button key={g.id} onClick={() => setCfg({ group_by: g.id })} className={optChip(cfg.group_by === g.id)}>
                  {g.name}
                </button>
              ))}
            </div>
          </>
        )}
        {kind === 'calendar' && (
          <>
            <MenuLabel>Fecha que se muestra</MenuLabel>
            <div className="flex flex-wrap gap-1 px-2 pb-2">
              {dateProps.map((p) => (
                <button key={p.key} onClick={() => setCfg({ date_key: p.key })} className={optChip((cfg.date_key || deadlineKey(s, project.id)) === p.key)}>
                  {p.name}
                </button>
              ))}
            </div>
            <MenuLabel>Color de las tarjetas según</MenuLabel>
            <div className="flex flex-wrap gap-1 px-2 pb-2">
              {groups.map((g) => (
                <button key={g.id} onClick={() => setCfg({ color_by: g.id })} className={optChip(colorGroup(s, project.id, cfg)?.id === g.id)}>
                  {g.name}
                </button>
              ))}
              <button onClick={() => setCfg({ color_by: 'none' })} className={optChip(!colorGroup(s, project.id, cfg))}>
                Sin color
              </button>
            </div>
          </>
        )}
        {kind !== 'calendar' && (
          <>
            <Divider />
            <div>
              <SortEditor project={project} sorts={sorts} onChange={(v) => setCfg({ sort: v })} />
            </div>
          </>
        )}
        <Divider />
        <label className="flex items-center gap-2 px-2.5 py-1.5 text-[14px]">
          <span className="flex-1">Mostrar terminadas</span>
          <Toggle checked={!cfg.hide_done} onChange={(v) => setCfg({ hide_done: !v })} />
        </label>
        {kind === 'board' && (
          <label className="flex items-center gap-2 px-2.5 py-1.5 text-[14px]">
            <span className="flex-1">Apilar las que se llaman igual</span>
            <Toggle checked={cfg.stack !== false} onChange={(v) => setCfg({ stack: v })} />
          </label>
        )}
      </Popover>

      <Popover open={filter.open} anchor={filter.anchor} onClose={filter.close} width={330}>
        {groups.map((g) => (
          <div key={g.id} className="pb-1">
            <MenuLabel>{g.name}</MenuLabel>
            <div className="flex flex-wrap gap-1 px-2 pb-1">
              {groupLabels(s, g.id).map((l) => {
                const on = filterLabels.includes(l.id)
                return (
                  <button
                    key={l.id}
                    onClick={() => setCfg({ filter: { ...cfg.filter, labels: on ? filterLabels.filter((x) => x !== l.id) : [...filterLabels, l.id] } })}
                    className={cx('rounded-md transition-[opacity,box-shadow]', on ? 'ring-2 ring-[var(--accent)]' : 'opacity-70 hover:opacity-100')}
                  >
                    <LabelChip label={l} />
                  </button>
                )
              })}
            </div>
          </div>
        ))}
        {projectProps(s, project.id)
          .filter((p) => !p.group && filterKind(p.key, s))
          .map((p) => (
            <PropFilter key={p.key} prop={p} kind={filterKind(p.key, s)} value={propFilters[p.key]} onChange={(v) => setPropFilter(p.key, v)} />
          ))}
        {nFilters > 0 && <Divider />}
        {nFilters > 0 && <MenuItem onClick={() => setCfg({ filter: { ...cfg.filter, labels: [], props: {} } })}>Quitar filtros</MenuItem>}
      </Popover>
    </>
  )
}

const optChip = (on) =>
  cx('h-7 rounded-lg px-2.5 text-[12.5px] transition-colors', on ? 'bg-accent-soft font-medium text-accent' : 'bg-sunken text-muted hover:text-ink')


/* Filtro de una propiedad (no etiquetas) según su tipo */
function PropFilter({ prop, kind, value, onChange }) {
  const opts = kind === 'date' ? DATE_FILTERS : kind === 'yesno' ? YESNO_FILTERS : VALUE_FILTERS
  const text = kind === 'text' && value?.startsWith('has:') ? value.slice(4) : ''
  const chip = (on) =>
    cx('h-7 rounded-lg px-2 text-[12.5px] transition-colors', on ? 'bg-accent-soft font-medium text-accent' : 'bg-sunken text-muted hover:text-ink')
  return (
    <div className="pb-1">
      <MenuLabel>{prop.name}</MenuLabel>
      <div className="flex flex-wrap gap-1 px-2 pb-1">
        {opts.map(([id, name]) => (
          <button key={id} onClick={() => onChange(value === id ? null : id)} className={chip(value === id)}>
            {name}
          </button>
        ))}
        {kind === 'text' && (
          <input
            key={value?.startsWith('has:') ? 'has' : 'none'}
            defaultValue={text}
            placeholder="Contiene…"
            onBlur={(e) => onChange(e.target.value.trim() ? `has:${e.target.value.trim()}` : value?.startsWith('has:') ? null : value)}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
            className={cx('h-7 w-28 rounded-lg px-2 text-[16px] outline-none sm:text-[12.5px]', text ? 'bg-accent-soft text-accent' : 'bg-sunken')}
          />
        )}
      </div>
    </div>
  )
}
