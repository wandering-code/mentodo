import { lazy, Suspense, useMemo, useRef, useState, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { useLocation, useNavigate, useSearchParams } from 'react-router'
import { formatDistanceToNowStrict } from 'date-fns'
import { es } from 'date-fns/locale'
import { ArrowLeft, FileText, Folder, KeyRound, LayoutGrid, List, ListRestart, MoreHorizontal, Pin, PinOff, Plus, Search, Trash2, X } from 'lucide-react'
import { useStore } from '../lib/store'
import { ProjectPicker } from './Pickers'
import { SortableList, SortableRow } from './Sortable'
import { Attachments, useUploader } from './Attachments'
import { Button, cx, Empty, IconButton, MenuItem, Popover, Scrim, useDragToClose, useIsMobile, usePopover } from './ui'
import { colorHex } from '../lib/palette'
import { SECTIONS } from '../lib/sections'
import { ARRIVE, css, LEAVE, useLatest, usePresence } from '../lib/layers'
import { NOTE_ICONS } from '../lib/icons'
import { IconGrid, NoteIcon, ProjectIcon } from './Icons'

const Editor = lazy(() => import('./Editor').then((m) => ({ default: m.Editor })))


export function noteText(n) {
  const out = []
  const walk = (x) => {
    if (x.text) out.push(x.text)
    if (x.type === 'secret' && x.attrs?.label) out.push(x.attrs.label)
    x.content?.forEach(walk)
  }
  if (n.content) walk(n.content)
  return out.join(' ')
}

/* Las primeras líneas de un apunte, con su forma (título, casilla, viñeta,
   código, secreto), para la vista de tarjetas */
function notePreview(content, max = 9) {
  const out = []
  const textOf = (x) => {
    const t = []
    const w = (y) => {
      if (y.text) t.push(y.text)
      if (y.type === 'secret') t.push(y.attrs?.label || 'Secreto')
      y.content?.forEach(w)
    }
    w(x)
    return t.join('').trim()
  }
  const walk = (x) => {
    if (out.length >= max) return
    if (x.type === 'taskItem' || x.type === 'listItem') {
      const [first, ...rest] = x.content || []
      const text = first ? textOf(first) : ''
      if (text) out.push({ kind: x.type === 'taskItem' ? 'task' : 'li', checked: !!x.attrs?.checked, text })
      rest.forEach(walk)
      return
    }
    if (x.type === 'heading' || x.type === 'paragraph' || x.type === 'codeBlock' || x.type === 'secret') {
      const text = textOf(x)
      if (text) out.push({ kind: x.type === 'heading' ? 'h' : x.type === 'codeBlock' ? 'code' : x.type === 'secret' ? 'secret' : 'p', text })
      return
    }
    x.content?.forEach(walk)
  }
  if (content) walk(content)
  return out
}

const MORADO = colorHex(SECTIONS.apuntes.color)

function GroupLabel({ icon: Icon, n, className, children }) {
  return (
    <div className={cx('flex items-center gap-1.5 px-2.5 pb-1 pt-1 text-[12px] font-semibold text-muted', className)}>
      {Icon && <Icon size={12} />} {children}
      <span className="font-medium tabular-nums text-faint">{n}</span>
    </div>
  )
}

export function notePath(n) {
  return n.project_id ? `/p/${n.project_id}?v=notes&nota=${n.id}` : `/apuntes?nota=${n.id}`
}

function hasChecked(content) {
  let found = false
  const walk = (x) => {
    if (x.type === 'taskItem' && x.attrs?.checked) found = true
    x.content?.forEach(walk)
  }
  if (content) walk(content)
  return found
}

function uncheckAll(content) {
  const walk = (x) => ({
    ...x,
    ...(x.type === 'taskItem' ? { attrs: { ...x.attrs, checked: false } } : {}),
    ...(x.content ? { content: x.content.map(walk) } : {}),
  })
  return walk(content)
}

const LAYOUT_KEY = 'mentodo:notes-layout'
const RELIEVE = 'bg-surface font-semibold text-ink shadow-[0_1px_2px_rgb(0_0_0/0.08),0_0_0_1px_var(--line)]'

/* Apuntes: lista + apunte abierto, o tarjetas (al estilo de Keep) que se
   abren en un panel a la derecha, como las tareas. scope = null (generales y
   de todos los proyectos, con filtro) o el id de un proyecto (solo los suyos). */
export function NotesBoard({ projectId = null }) {
  const notesMap = useStore((s) => s.notes)
  const projects = useStore((s) => s.projects)
  const createNote = useStore((s) => s.createNote)
  const updateNote = useStore((s) => s.updateNote)
  const [params] = useSearchParams()
  const mobile = useIsMobile(768)
  const nav = useNavigate()
  const loc = useLocation()
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState('all') // all | general | <projectId>
  const [layout, setLayout] = useState(() => (localStorage.getItem(LAYOUT_KEY) === 'cards' ? 'cards' : 'list'))
  const cards = layout === 'cards'
  const openId = Number(params.get('nota')) || null

  const changeLayout = (l) => {
    setLayout(l)
    try {
      localStorage.setItem(LAYOUT_KEY, l)
    } catch {}
  }

  const notes = useMemo(() => {
    let list = Object.values(notesMap)
    if (projectId) list = list.filter((n) => n.project_id === projectId)
    else if (filter === 'general') list = list.filter((n) => n.project_id === null)
    else if (filter !== 'all') list = list.filter((n) => n.project_id === Number(filter))
    const term = q.trim().toLowerCase()
    if (term) list = list.filter((n) => n.title.toLowerCase().includes(term) || noteText(n).toLowerCase().includes(term))
    // Orden manual: primero los fijados y luego el resto, cada grupo en el
    // orden en que se hayan colocado arrastrando
    return list.sort((a, b) => Number(b.pinned) - Number(a.pinned) || a.position - b.position || b.id - a.id)
  }, [notesMap, projectId, filter, q])

  const open = (n) => {
    const p = new URLSearchParams(params)
    p.set('nota', n.id)
    if (cards) {
      // Tarjetas: el apunte se abre en un panel encima; cerrarlo deshace la
      // entrada del historial (como las tareas)
      if (openId) return nav({ pathname: loc.pathname, search: `?${p}` }, { replace: true, state: loc.state })
      return nav({ pathname: loc.pathname, search: `?${p}` }, { state: { noteFromApp: true } })
    }
    // En el móvil abrir es "entrar" (el gesto de volver regresa a la lista);
    // en escritorio solo cambia el panel de la derecha
    nav({ pathname: loc.pathname, search: `?${p}` }, { replace: !mobile && !!openId })
  }
  const closePanel = () => {
    if (loc.state?.noteFromApp) return nav(-1)
    const p = new URLSearchParams(params)
    p.delete('nota')
    nav({ pathname: loc.pathname, search: p.size ? `?${p}` : '' }, { replace: true })
  }
  const create = async () => {
    const n = await createNote({ title: '', project_id: projectId ?? (filter !== 'all' && filter !== 'general' ? Number(filter) : null) })
    if (n) open(n)
  }

  const current = openId ? notesMap[openId] : null
  const projectsWithNotes = useMemo(() => {
    const ids = new Set(Object.values(notesMap).map((n) => n.project_id).filter(Boolean))
    return Object.values(projects).filter((p) => ids.has(p.id))
  }, [notesMap, projects])

  // El color del recuadro: el de la sección en Apuntes, el del proyecto dentro
  // de un proyecto
  const tone = projectId && projects[projectId] ? colorHex(projects[projectId].color) : MORADO
  // En Apuntes (no dentro de un proyecto) y en escritorio: lista y editor en
  // un mismo lienzo, la lista teñida del color de la sección
  const framed = !projectId && !mobile
  const pinned = notes.filter((n) => n.pinned)
  const others = notes.filter((n) => !n.pinned)

  // Reordenar dentro de un grupo reparte entre esos apuntes las MISMAS
  // posiciones que ya tenían: así no se descoloca nada respecto a los apuntes
  // que no se ven (otros proyectos, otro filtro)
  const reorder = (group) => (ids) => {
    const slots = group.map((n) => n.position).sort((a, b) => a - b)
    ids.forEach((id, i) => {
      const n = notesMap[id]
      if (n && n.position !== slots[i]) updateNote(id, { position: slots[i] })
    })
  }

  const projectChip = (p) =>
    p ? (
      <span className="inline-flex min-w-0 items-center gap-1 truncate rounded-[5px] px-1.5 py-px" style={{ background: `color-mix(in oklab, ${colorHex(p.color)} 14%, transparent)` }}>
        <ProjectIcon project={p} size={11} /> <span className="truncate">{p.name}</span>
      </span>
    ) : (
      <span>General</span>
    )
  const ago = (n) => `hace ${formatDistanceToNowStrict(new Date(n.updated_at), { locale: es })}`

  // Funciones de pintado (no componentes): si fueran componentes definidos
  // aquí dentro, cada render los recrearía y un arrastre en curso se perdería
  const noteRow = (n) => {
    const sel = current?.id === n.id && !mobile
    const p = n.project_id ? projects[n.project_id] : null
    const text = noteText(n).trim()
    return (
      <button
        key={n.id}
        onClick={() => open(n)}
        className={cx(
          'flex w-full items-start gap-3 rounded-xl px-2.5 py-2.5 text-left transition-[background-color,box-shadow] active:bg-hover',
          sel ? 'bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.06),0_0_0_1px_var(--line)]' : 'hover:bg-[color-mix(in_oklab,var(--ink)_4%,transparent)]',
        )}
      >
        <span className="grid size-9 shrink-0 place-items-center rounded-[10px] bg-surface shadow-[inset_0_0_0_1px_var(--line)]">
          <NoteIcon note={n} size={17} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className={cx('truncate text-[15px] font-medium leading-5 sm:text-[14px]', !n.title && 'text-faint')}>{n.title || 'Sin título'}</span>
            {n.pinned && <Pin size={12} className="shrink-0 text-accent" />}
          </span>
          {text && <span className="mt-0.5 block truncate text-[12.5px] leading-[18px] text-muted">{text}</span>}
          <span className="mt-1 flex items-center gap-1.5 text-[11.5px] leading-4 text-faint">
            {!projectId && projectChip(p)}
            {!projectId && <span>·</span>}
            <span className="shrink-0">{ago(n)}</span>
          </span>
        </span>
      </button>
    )
  }

  // Tarjeta de la vista de tarjetas: título y las primeras líneas con su forma.
  // Los apuntes de un proyecto llevan un toque de su color (como los colores
  // de las notas de Keep); los generales, el fondo normal
  const noteCard = (n) => {
    const sel = current?.id === n.id
    const p = n.project_id ? projects[n.project_id] : null
    const lines = notePreview(n.content)
    const pc = p && !projectId ? colorHex(p.color) : null
    return (
      <button
        key={n.id}
        onClick={() => open(n)}
        className={cx(
          'mb-2.5 flex w-full break-inside-avoid flex-col rounded-2xl border p-3 sm:p-3.5 text-left shadow-soft transition-[box-shadow,transform,border-color] duration-150 active:scale-[0.985] sm:mb-3 sm:hover:-translate-y-px sm:hover:shadow-[var(--shadow-lg)]',
          sel ? 'border-[color-mix(in_oklab,var(--accent)_55%,var(--line))] shadow-[0_0_0_3px_color-mix(in_oklab,var(--accent)_16%,transparent)]' : 'border-line',
        )}
        style={{ background: pc ? `color-mix(in oklab, ${pc} 6%, var(--surface))` : 'var(--surface)' }}
      >
        <span className="flex items-start gap-2">
          <NoteIcon note={n} size={16} className="mt-1" />
          <span className={cx('line-clamp-2 min-w-0 flex-1 text-[14.5px] font-semibold leading-6 tracking-[-0.01em]', !n.title && 'text-faint')}>{n.title || 'Sin título'}</span>
          {n.pinned && <Pin size={13} className="mt-[5px] shrink-0 text-accent" />}
        </span>
        {lines.length > 0 && (
          <span className="mt-1.5 flex flex-col gap-[3px] text-[13px] leading-[19px] text-muted">
            {lines.map((l, i) =>
              l.kind === 'task' ? (
                <span key={i} className="flex items-start gap-1.5">
                  <span
                    className={cx('mt-[3px] grid size-[13px] shrink-0 place-items-center rounded-[4px] border-[1.5px]', l.checked ? 'border-[var(--accent)] bg-accent' : 'border-[var(--faint)]')}
                  >
                    {l.checked && (
                      <svg viewBox="0 0 16 16" className="size-[9px]">
                        <path d="M3.5 8.4l3 3 6-6.6" fill="none" stroke="var(--accent-ink)" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    )}
                  </span>
                  <span className={cx('line-clamp-2 min-w-0', l.checked && 'text-faint line-through')}>{l.text}</span>
                </span>
              ) : l.kind === 'li' ? (
                <span key={i} className="flex items-start gap-1.5">
                  <span className="mt-[8px] size-[4px] shrink-0 rounded-full bg-[var(--faint)]" />
                  <span className="line-clamp-2 min-w-0">{l.text}</span>
                </span>
              ) : l.kind === 'h' ? (
                <span key={i} className="line-clamp-2 pt-0.5 font-semibold text-ink">{l.text}</span>
              ) : l.kind === 'secret' ? (
                <span key={i} className="flex items-center gap-1.5">
                  <KeyRound size={12} className="shrink-0 text-faint" />
                  <span className="truncate">{l.text}</span>
                  <span className="tracking-[0.15em] text-faint">••••</span>
                </span>
              ) : l.kind === 'code' ? (
                <span key={i} className="truncate rounded-md bg-sunken px-1.5 py-0.5 font-mono text-[11.5px]">{l.text}</span>
              ) : (
                <span key={i} className="line-clamp-3">{l.text}</span>
              ),
            )}
          </span>
        )}
        {/* En el móvil (dos columnas estrechas) solo el proyecto, sin la fecha */}
        <span className="mt-2.5 flex items-center gap-1.5 text-[11.5px] leading-4 text-faint">
          {!projectId && projectChip(p)}
          {!projectId && <span className="max-sm:hidden">·</span>}
          <span className={cx('shrink-0', !projectId && 'max-sm:hidden')}>{ago(n)}</span>
        </span>
      </button>
    )
  }

  const sortableNotes = (group) => (
    <SortableList ids={group.map((n) => n.id)} onReorder={reorder(group)} handle={false}>
      {() =>
        group.map((n) => (
          <SortableRow key={n.id} id={n.id} handle={false} className="touch-drag rounded-xl data-[dragging]:bg-surface data-[dragging]:shadow-float">
            {() => noteRow(n)}
          </SortableRow>
        ))
      }
    </SortableList>
  )

  const empty = notes.length === 0 && (
    <Empty icon={FileText} title={q ? 'Nada coincide' : 'Sin apuntes todavía'}>
      {q ? 'Prueba con otras palabras.' : 'Instrucciones, referencias, cuentas… lo que no es una tarea.'}
    </Empty>
  )

  // Buscar, vista, nuevo y filtro por proyecto, en un recuadro del color de
  // la sección (como en Hoy, To Do, Bandeja…)
  const filters = [
    { id: 'all', name: 'Todos' },
    { id: 'general', name: 'Generales' },
    ...projectsWithNotes.map((p) => ({
      id: String(p.id),
      name: (
        <span className="inline-flex items-center gap-1">
          <ProjectIcon project={p} size={12} /> {p.name}
        </span>
      ),
    })),
  ]
  const toolbar = (
    <div className="entra rounded-2xl p-3 sm:p-4" style={{ '--entra-espera': '60ms', background: `color-mix(in oklab, ${tone} 12%, var(--surface))` }}>
      <div className="flex items-center gap-2">
        <div className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-xl border border-line bg-surface px-3 shadow-soft transition-shadow focus-within:shadow-[0_0_0_3px_color-mix(in_oklab,var(--accent)_14%,transparent)] sm:h-9">
          <Search size={15} className="shrink-0 text-faint" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar en apuntes…" className="min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-faint sm:text-[14px]" />
          {q && (
            <button onClick={() => setQ('')} aria-label="Borrar búsqueda" className="-mr-1 grid size-6 shrink-0 place-items-center rounded-md text-faint hover:text-ink">
              <X size={14} />
            </button>
          )}
        </div>
        <div className="inline-flex shrink-0 gap-0.5 rounded-xl bg-[color-mix(in_oklab,var(--surface)_55%,transparent)] p-0.5">
          {[
            { id: 'list', icon: List, label: 'Lista' },
            { id: 'cards', icon: LayoutGrid, label: 'Tarjetas' },
          ].map((o) => (
            <button
              key={o.id}
              onClick={() => changeLayout(o.id)}
              aria-pressed={layout === o.id}
              aria-label={`Ver en ${o.label.toLowerCase()}`}
              title={`Ver en ${o.label.toLowerCase()}`}
              className={cx(
                'grid h-9 w-10 place-items-center rounded-[10px] transition-[background-color,color,box-shadow] sm:h-8 sm:w-9',
                layout === o.id ? RELIEVE : 'text-muted hover:text-ink',
              )}
            >
              <o.icon size={16} />
            </button>
          ))}
        </div>
        <Button variant="primary" aria-label="Nuevo apunte" title="Nuevo apunte" onClick={create} className="shrink-0 max-sm:w-10 max-sm:px-0!">
          <Plus size={18} /> <span className="hidden sm:inline">Nuevo</span>
        </Button>
      </div>
      {!projectId && projectsWithNotes.length > 0 && (
        <div className={cx('mt-2.5 flex gap-1', mobile ? '-mx-1 overflow-x-auto touch-pan-x overflow-y-hidden overscroll-x-contain px-1 pb-0.5 [scrollbar-width:none]' : 'flex-wrap')}>
          {filters.map((f) => (
            <button
              key={f.id}
              onClick={() => setFilter(f.id)}
              aria-pressed={filter === f.id}
              className={cx(
                'h-7 shrink-0 whitespace-nowrap rounded-full px-2.5 text-[12.5px] transition-[background-color,color,box-shadow]',
                filter === f.id ? RELIEVE : 'bg-[color-mix(in_oklab,var(--surface)_45%,transparent)] text-muted hover:bg-[color-mix(in_oklab,var(--surface)_75%,transparent)] hover:text-ink',
              )}
            >
              {f.name}
            </button>
          ))}
        </div>
      )}
    </div>
  )

  if (cards) {
    const grid = (group) => <div className="columns-2 gap-2.5 sm:columns-[230px] sm:gap-3">{group.map((n) => noteCard(n))}</div>
    return (
      <div>
        {toolbar}
        <div className="mt-5">
          {q.trim() || !pinned.length ? (
            grid(notes)
          ) : (
            <>
              <GroupLabel icon={Pin} n={pinned.length} className="px-0.5">Fijados</GroupLabel>
              <div className="mt-1">{grid(pinned)}</div>
              {others.length > 0 && (
                <>
                  <GroupLabel n={others.length} className="px-0.5 pt-3">Otros</GroupLabel>
                  <div className="mt-1">{grid(others)}</div>
                </>
              )}
            </>
          )}
          {empty}
        </div>
        <NotePanel note={current} onClose={closePanel} />
      </div>
    )
  }

  const list = (
    <div
      className={cx('flex min-w-0 flex-col', framed ? 'w-[320px] shrink-0 border-r p-2' : !mobile && 'w-[300px] shrink-0 border-r border-line pr-3')}
      // La lista, teñida del color de la sección y con un borde de ese tono:
      // se distingue de un vistazo de la hoja donde se lee el apunte
      style={framed ? { background: `color-mix(in oklab, ${tone} 10%, var(--surface))`, borderColor: `color-mix(in oklab, ${tone} 28%, var(--line))` } : undefined}
    >
      <div className={cx('flex flex-col', mobile && 'rounded-2xl border border-line bg-surface p-1.5 shadow-soft')}>
        {q.trim() ? (
          // Buscando: lista filtrada, sin arrastrar (sería reordenar sobre una
          // lista incompleta)
          notes.map((n) => noteRow(n))
        ) : (
          <>
            {pinned.length > 0 && (
              <>
                <GroupLabel icon={Pin} n={pinned.length}>Fijados</GroupLabel>
                {sortableNotes(pinned)}
                {others.length > 0 && <GroupLabel n={others.length} className="pt-3">Otros</GroupLabel>}
              </>
            )}
            {sortableNotes(others)}
          </>
        )}
        {empty}
      </div>
    </div>
  )

  if (mobile) {
    return current ? (
      <div key={current.id} className="entra">
        <button onClick={() => nav(-1)} className="mb-3 inline-flex h-9 items-center gap-1.5 rounded-lg pr-2 text-[14px] text-muted">
          <ArrowLeft size={16} /> Apuntes
        </button>
        <NoteEditor note={current} />
      </div>
    ) : (
      <div>
        {toolbar}
        <div className="mt-4">{list}</div>
      </div>
    )
  }

  return (
    <div>
      {toolbar}
      <div className={cx('mt-4 flex', framed ? 'min-h-[70vh] overflow-hidden rounded-2xl border border-line bg-surface shadow-soft' : 'min-h-[60vh] gap-6')}>
        {list}
        <div className={cx('min-w-0 flex-1', framed && 'px-8 py-6')}>
          {current ? (
            <div key={current.id} className="entra mx-auto max-w-3xl" style={{ '--entra-desde': 'translateY(4px)', '--entra-dura': '200ms' }}>
              <NoteEditor note={current} />
            </div>
          ) : (
            <Empty icon={FileText} title="Elige un apunte">
              O crea uno nuevo con el +.
            </Empty>
          )}
        </div>
      </div>
    </div>
  )
}

/* Apunte abierto desde la vista de tarjetas: panel a la derecha, igual que
   el de las tareas (hoja desde abajo en el móvil) */
function NotePanel({ note, onClose }) {
  const shownNote = useLatest(note)
  const open = !!note
  const { mounted, shown } = usePresence(open)
  const mobile = useIsMobile()
  const drag = useDragToClose(onClose)

  useEffect(() => {
    if (!open) return
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!mounted || !shownNote) return null
  const t = shown ? ARRIVE : LEAVE
  return createPortal(
    <>
      <Scrim shown={shown} onClick={onClose} z="z-40" />
      <section
        role="dialog"
        aria-label={shownNote.title || 'Apunte'}
        className={cx(
          'fixed z-40 flex flex-col bg-surface shadow-float',
          mobile ? 'inset-x-0 bottom-0 top-[max(env(safe-area-inset-top),10px)] rounded-t-[20px] border-t border-line' : 'inset-y-2 right-2 w-[min(680px,calc(100vw-16px))] rounded-2xl border border-line',
        )}
        style={
          mobile
            ? { transform: shown ? `translateY(${drag.offset}px)` : 'translateY(100%)', transition: drag.dragging ? 'none' : css(t, ['transform']), willChange: 'transform' }
            : { transform: shown ? 'none' : 'translateX(28px)', opacity: shown ? 1 : 0, transition: css(t) }
        }
      >
        <div {...(mobile ? drag.handlers : {})} className={cx('shrink-0', mobile && 'cursor-grab')}>
          {mobile && (
            <div className="flex justify-center pb-1 pt-2.5">
              <div className="h-[5px] w-10 rounded-full bg-line" />
            </div>
          )}
          <header className="flex items-center justify-end px-2 pt-1 sm:px-3 sm:pt-3">
            <IconButton label="Cerrar" onClick={onClose}>
              <X size={18} />
            </IconButton>
          </header>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div key={shownNote.id} className="px-5 pb-8 pt-1 sm:px-8">
            <NoteEditor note={shownNote} />
          </div>
        </div>
      </section>
    </>,
    document.body,
  )
}

function NoteEditor({ note }) {
  const s = useStore()
  const [title, setTitle] = useState(note.title)
  const titleRef = useRef(null)
  const icon = usePopover()
  const more = usePopover()
  const move = usePopover()
  const [params, setParams] = useSearchParams()
  const project = note.project_id ? s.projects[note.project_id] : null

  useEffect(() => {
    if (document.activeElement !== titleRef.current) setTitle(note.title)
  }, [note.title])
  useEffect(() => {
    const el = titleRef.current
    if (el) {
      el.style.height = 'auto'
      el.style.height = el.scrollHeight + 'px'
    }
  }, [title])
  useEffect(() => {
    if (!note.title) setTimeout(() => titleRef.current?.focus(), 200)
  }, [note.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const [resetKey, setResetKey] = useState(0)
  const restart = () => {
    s.updateNote(note.id, { content: uncheckAll(note.content) })
    setResetKey((k) => k + 1)
  }

  const uploader = useUploader({ note_id: note.id })
  return (
    <article {...uploader.dropProps}>
      <div className="flex items-start gap-2">
        <button onClick={icon.toggle} aria-label="Cambiar icono" className="grid size-11 shrink-0 place-items-center rounded-xl transition-colors hover:bg-hover">
          <NoteIcon note={note} size={24} />
        </button>
        <textarea
          ref={titleRef}
          rows={1}
          value={title}
          placeholder="Sin título"
          onChange={(e) => setTitle(e.target.value.replace(/\n/g, ''))}
          onBlur={() => title !== note.title && s.updateNote(note.id, { title })}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              e.currentTarget.blur()
            }
          }}
          className="mt-1 min-w-0 flex-1 resize-none overflow-hidden bg-transparent text-[24px] font-semibold leading-tight tracking-[-0.022em] outline-none placeholder:text-faint sm:text-[28px]"
        />
        <IconButton label={note.pinned ? 'Desfijar' : 'Fijar arriba'} onClick={() => s.updateNote(note.id, { pinned: !note.pinned })} className={cx(note.pinned && 'text-accent')}>
          {note.pinned ? <PinOff size={16} /> : <Pin size={16} />}
        </IconButton>
        <IconButton label="Más" onClick={more.toggle}>
          <MoreHorizontal size={17} />
        </IconButton>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2 pl-[52px] text-[12.5px] text-faint">
        <button onClick={move.toggle} className="inline-flex h-7 items-center gap-1.5 rounded-md px-1.5 hover:bg-hover hover:text-muted">
          {project ? (
            <>
              <ProjectIcon project={project} size={13} /> {project.name}
            </>
          ) : (
            <>
              <Folder size={13} /> General
            </>
          )}
        </button>
        <span>· editado hace {formatDistanceToNowStrict(new Date(note.updated_at), { locale: es })}</span>
        {hasChecked(note.content) && (
          <Button size="sm" variant="soft" onClick={restart} className="ml-auto">
            <ListRestart size={14} /> Empezar de nuevo
          </Button>
        )}
      </div>
      <Attachments noteId={note.id} />
      <div className="mt-5 border-t border-line pt-5">
        <Suspense fallback={<div className="min-h-[200px]" />}>
          <Editor
            key={`${note.id}:${resetKey}`}
            cardId={`note-${note.id}:${resetKey}`}
            content={note.content}
            placeholder="Escribe aquí. Con «/» añades títulos, pasos con casillas, código, secretos…"
            onSave={(content) => s.updateNote(note.id, { content })}
          />
        </Suspense>
      </div>

      <Popover open={icon.open} anchor={icon.anchor} onClose={icon.close} width={260}>
        <div className="p-1">
          <IconGrid options={NOTE_ICONS} value={note.icon} onPick={(i) => (s.updateNote(note.id, { icon: i }), icon.close())} color={MORADO} />
        </div>
      </Popover>
      <Popover open={move.open} anchor={move.anchor} onClose={move.close} width={240}>
        <ProjectPicker
          value={note.project_id}
          generalLabel="General"
          generalIcon={<FileText size={15} className="text-muted" />}
          onChange={(project_id) => {
            move.close()
            s.updateNote(note.id, { project_id })
          }}
        />
      </Popover>
      <Popover open={more.open} anchor={more.anchor} onClose={more.close} align="end" width={220}>
        <MenuItem
          icon={Trash2}
          danger
          onClick={() => {
            more.close()
            if (!confirm(`¿Borrar «${note.title || 'Sin título'}»?`)) return
            const p = new URLSearchParams(params)
            p.delete('nota')
            setParams(p, { replace: true })
            s.deleteNote(note.id)
          }}
        >
          Borrar apunte
        </MenuItem>
      </Popover>
    </article>
  )
}
