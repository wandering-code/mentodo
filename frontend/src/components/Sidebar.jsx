import { useMemo, useState } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router'
import { motion } from 'motion/react'
import { SortableList, SortableRow } from './Sortable'
import { Archive, Bell, ChevronRight, Plus, Search } from 'lucide-react'
import { useStore } from '../lib/store'
import { Collapse, cx, IS_MAC, Kbd, SectionIcon, spring } from './ui'
import { Logo, Wordmark } from './Logo'
import { isInactive } from '../lib/cards'
import { useMenu } from '../lib/menu'
import { colorHex } from '../lib/palette'
import { ProjectIcon } from './Icons'

export function useNav() {
  const cards = useStore((s) => s.cards)
  const hidden = useStore((s) => s.hidden)
  const labels = useStore((s) => s.labels)
  return useMemo(() => {
    const list = Object.values(cards).filter((c) => !hidden[c.id])
    return {
      inbox: list.filter((c) => c.project_id === null && !c.done).length,
      todo: list.filter((c) => c.in_todo && !c.done && !isInactive({ labels }, c)).length,
    }
  }, [cards, hidden, labels])
}

/* Menú lateral. Desplegado y plegado (barra de iconos, como en VS Code) son
   el MISMO componente con la misma geometría: filas de 44 px y el icono en un
   cuadradito de 28 px siempre en la misma x (centro a 32 px del borde, igual
   que el botón de plegar del Shell). Al plegar solo se recorta el ancho: los
   textos se desvanecen y cada icono se queda donde estaba, sin saltos.

   En el móvil (cajón, `touch`) es el mismo menú, siempre desplegado. */

/* Marca de la entrada activa: fondo del tono de acento y una barrita a la
   izquierda. Se desliza de una entrada a otra (layoutId) en escritorio. */
function ActiveMark({ touch }) {
  return (
    <motion.span layoutId={touch ? 'nav-active-t' : 'nav-active'} transition={touch ? { duration: 0 } : spring} className="absolute inset-0 rounded-xl bg-accent-soft">
      <span className="absolute -left-2.5 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-accent" />
    </motion.span>
  )
}

// Texto de una fila: se desvanece al plegar (el ancho ya lo recorta)
function Label({ rail, className, children }) {
  return <span className={cx('relative min-w-0 flex-1 truncate text-left transition-opacity duration-200', rail && 'opacity-0', className)}>{children}</span>
}

// Contador: a la derecha desplegado; plegado, globito en la esquina del icono
function Count({ n, active, rail }) {
  if (!(n > 0)) return null
  return rail ? (
    <span className="absolute right-0.5 top-0.5 z-[1] grid h-4 min-w-4 place-items-center rounded-full border border-line bg-surface px-1 text-[10px] font-semibold tabular-nums text-muted">
      {n > 99 ? '99+' : n}
    </span>
  ) : (
    <span
      className={cx(
        'relative mr-2 grid h-[22px] min-w-[26px] shrink-0 place-items-center rounded-full px-2 text-[12px] font-semibold tabular-nums transition-colors',
        active ? 'bg-accent text-accent-ink shadow-sm' : 'bg-[color-mix(in_oklab,var(--ink)_7%,transparent)] text-muted',
      )}
    >
      {n > 99 ? '99+' : n}
    </span>
  )
}

const ROW = 'group relative flex h-11 shrink-0 items-center gap-3 overflow-hidden rounded-xl pl-2 text-[15px] whitespace-nowrap transition-colors duration-150'
// Hueco del icono: 28 px, empieza a 8 px del borde de la fila
const SLOT = 'relative grid size-7 shrink-0 place-items-center'

function NavRow({ to, end, label, count, onClick, touch, rail, icon, activeAlso, muted }) {
  const loc = useLocation()
  return (
    <NavLink
      to={to}
      end={end}
      onClick={onClick}
      draggable={false}
      title={rail ? label : undefined}
      className={({ isActive }) => {
        const on = isActive || activeAlso?.(loc.pathname)
        return cx(ROW, on ? 'font-medium text-ink' : cx(muted ? 'text-faint' : 'text-muted', 'hover:bg-hover hover:text-ink'))
      }}
    >
      {({ isActive }) => {
        const on = isActive || activeAlso?.(loc.pathname)
        return (
          <>
            {on && <ActiveMark touch={touch} />}
            <span className={SLOT}>{icon}</span>
            <Label rail={rail}>{label}</Label>
            <Count n={count} active={on} rail={rail} />
          </>
        )
      }}
    </NavLink>
  )
}

// Icono de un proyecto en su cuadradito, teñido con el color del proyecto
function ProjectTile({ project, dim }) {
  const c = colorHex(project.color)
  return (
    <span
      className={cx('grid size-7 place-items-center rounded-lg', dim && 'opacity-60 grayscale')}
      style={{ background: `color-mix(in oklab, ${c} 16%, transparent)`, boxShadow: `inset 0 0 0 1px color-mix(in oklab, ${c} 12%, transparent)` }}
    >
      <ProjectIcon project={project} size={15} />
    </span>
  )
}

const Sep = () => <div className="mx-2.5 my-2 h-px shrink-0 bg-[color-mix(in_oklab,var(--line)_80%,transparent)]" />

export function Sidebar({ onSearch, onNewProject, onNotifications, onNavigate, touch, rail = false, reserveToggle }) {
  const user = useStore((s) => s.user)
  // Qué secciones salen y en qué orden: Ajustes → Menú lateral (lib/menu.js)
  const menu = useMenu()
  const projectsMap = useStore((s) => s.projects)
  const notifications = useStore((s) => s.notifications)
  const updateProject = useStore((s) => s.updateProject)
  const { inbox, todo } = useNav()
  const counts = { todo, bandeja: inbox }
  const [showArchived, setShowArchived] = useState(false)
  const nav = useNavigate()

  const projects = useMemo(
    () => Object.values(projectsMap).filter((p) => !p.archived).sort((a, b) => a.position - b.position),
    [projectsMap],
  )
  const archived = useMemo(() => Object.values(projectsMap).filter((p) => p.archived), [projectsMap])
  const unread = notifications.filter((n) => !n.read).length

  const reorder = (ids) =>
    ids.forEach((id, i) => {
      if (projectsMap[id] && projectsMap[id].position !== i) updateProject(id, { position: i })
    })

  return (
    <div className={cx('flex h-full w-full flex-col pb-2.5', touch ? 'pt-3' : 'pt-[10px]')}>
      {/* Logo; a su izquierda, en escritorio, el botón de plegar del Shell */}
      <div className={cx('flex h-11 shrink-0 items-center', reserveToggle ? 'pl-[60px]' : 'pl-[18px]')}>
        <button onClick={() => nav('/')} tabIndex={rail ? -1 : 0} className={cx('flex items-center gap-2 rounded-lg py-0.5 transition-opacity duration-200', rail && 'pointer-events-none opacity-0')}>
          <Logo size={22} />
          <Wordmark height={15} className="mt-0.5" />
        </button>
      </div>

      <div className="mt-1 flex shrink-0 flex-col gap-0.5 px-2.5">
        <button
          onClick={onSearch}
          title={rail ? 'Buscar o capturar' : undefined}
          className={cx(ROW, 'border border-line bg-surface pl-[7px] text-faint shadow-soft hover:text-muted')}
        >
          <span className={SLOT}>
            <Search size={18} />
          </span>
          <Label rail={rail} className="text-left text-[14.5px]">Buscar o capturar…</Label>
          {!touch && (
            <span className={cx('relative pr-2 transition-opacity duration-200', rail && 'opacity-0')}>
              <Kbd>{IS_MAC ? '⌘K' : 'Ctrl K'}</Kbd>
            </span>
          )}
        </button>
        {!touch && (
          <button onClick={onNotifications} title={rail ? 'Avisos' : undefined} className={cx(ROW, 'text-muted hover:bg-hover hover:text-ink')}>
            <span className={SLOT}>
              <Bell size={19} />
              {unread > 0 && <span className="absolute right-0.5 top-0.5 size-2 rounded-full bg-accent ring-2 ring-[var(--chrome)]" />}
            </span>
            <Label rail={rail}>Avisos</Label>
            <Count n={unread} rail={rail} />
          </button>
        )}
      </div>

      <Sep />
      <div className="flex shrink-0 flex-col gap-0.5 px-2.5">
        {menu.filter((m) => !m.hidden).map((m) => (
          <NavRow key={m.id} to={m.to} end={m.end} label={m.label} count={counts[m.id]} onClick={onNavigate} touch={touch} rail={rail} icon={<SectionIcon section={m.id} size={28} />} />
        ))}
      </div>

      {/* Cabecera de proyectos: el «+» como un cuadradito más (borde
          discontinuo) en el hueco del icono, y el título como el de una fila */}
      <div className="mt-3 flex shrink-0 flex-col px-2.5">
        <button onClick={onNewProject} title="Nuevo proyecto" className={cx(ROW, 'h-9 text-muted hover:bg-hover hover:text-ink')}>
          <span className={cx(SLOT, 'rounded-lg border border-dashed border-[color-mix(in_oklab,var(--muted)_45%,transparent)] transition-colors group-hover:border-solid group-hover:bg-surface')}>
            <Plus size={15} />
          </span>
          <Label rail={rail} className="text-[13px] font-semibold tracking-[-0.005em]">Proyectos</Label>
          <span className={cx('relative pr-2 text-[12px] text-faint opacity-0 transition-opacity group-hover:opacity-100', rail && 'hidden')}>Nuevo</span>
        </button>
      </div>
      <div className="relative min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-2.5 [scrollbar-width:none]">
        <div className="flex flex-col gap-0.5">
          <SortableList ids={projects.map((p) => p.id)} onReorder={reorder} handle={false}>
            {() =>
              projects.map((p) => (
                <SortableRow key={p.id} id={p.id} handle={false} className="relative">
                  {() => (
                    <NavRow
                      to={`/p/${p.id}`}
                      label={p.name}
                      onClick={onNavigate}
                      touch={touch}
                      rail={rail}
                      activeAlso={(path) => path.startsWith(`/p/${p.id}/`)}
                      icon={<ProjectTile project={p} />}
                    />
                  )}
                </SortableRow>
              ))
            }
          </SortableList>
        </div>
        {projects.length === 0 && !rail && (
          <button onClick={onNewProject} className={cx(ROW, 'w-full text-faint hover:bg-hover hover:text-muted')}>
            <span className={SLOT}>
              <Plus size={16} />
            </span>
            Crea tu primer proyecto
          </button>
        )}
        {archived.length > 0 && !rail && (
          <div className="mt-2">
            <button
              onClick={() => setShowArchived((v) => !v)}
              className="flex h-8 w-full items-center gap-2 whitespace-nowrap rounded-lg pl-3 text-[13px] text-faint hover:text-muted"
            >
              <ChevronRight size={14} style={{ transform: `rotate(${showArchived ? 90 : 0}deg)`, transition: 'transform .25s cubic-bezier(.32,.72,0,1)' }} />
              <Archive size={14} /> Aparcados ({archived.length})
            </button>
            <Collapse open={showArchived}>
              {archived.map((p) => (
                <NavRow key={p.id} to={`/p/${p.id}`} label={p.name} onClick={onNavigate} touch={touch} muted icon={<ProjectTile project={p} dim />} />
              ))}
            </Collapse>
          </div>
        )}
      </div>

      <Sep />
      <div className="flex shrink-0 flex-col gap-0.5 px-2.5">
        {user?.is_admin && <NavRow to="/admin" label="Administración" onClick={onNavigate} touch={touch} rail={rail} icon={<SectionIcon section="admin" size={28} />} />}
        <NavRow to="/ajustes" label="Ajustes" onClick={onNavigate} touch={touch} rail={rail} icon={<SectionIcon section="ajustes" size={28} />} />
        <div className={cx(ROW, 'cursor-default')} title={rail ? user?.display_name : undefined}>
          <span className={SLOT}>
            <Avatar user={user} size={28} />
          </span>
          <span className={cx('min-w-0 flex-1 leading-tight transition-opacity duration-200', rail && 'opacity-0')}>
            <span className="block truncate text-[13.5px] font-medium text-ink">{user?.display_name}</span>
            <span className="block truncate text-[12px] text-faint">@{user?.username}</span>
          </span>
        </div>
      </div>
    </div>
  )
}

export function Avatar({ user, size = 26 }) {
  const initial = (user?.display_name || '?').trim().charAt(0).toUpperCase()
  return (
    <span
      className="grid shrink-0 place-items-center rounded-full bg-accent-soft font-semibold text-accent"
      style={{ width: size, height: size, fontSize: size * 0.44 }}
    >
      {initial}
    </span>
  )
}
