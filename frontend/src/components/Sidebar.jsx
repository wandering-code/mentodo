import { useMemo, useState } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router'
import { motion } from 'motion/react'
import { SortableList, SortableRow } from './Sortable'
import { Archive, Bell, ChevronRight, PanelLeft, Plus, Search } from 'lucide-react'
import { useStore } from '../lib/store'
import { Collapse, cx, IconButton, IS_MAC, Kbd, SectionIcon, shortcut, spring } from './ui'
import { Logo, Wordmark } from './Logo'
import { isInactive } from '../lib/cards'
import { useMenu } from '../lib/menu'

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

/* Marca de la entrada activa: fondo del tono de acento y una barrita a la
   izquierda. Se desliza de una entrada a otra (layoutId) en escritorio. */
function ActiveMark({ touch, rail }) {
  return (
    <motion.span
      layoutId={touch ? 'nav-active-t' : rail ? 'nav-active-r' : 'nav-active'}
      transition={touch ? { duration: 0 } : spring}
      className={cx('absolute inset-0 bg-accent-soft', rail ? 'rounded-xl' : 'rounded-lg')}
    >
      <span className={cx('absolute top-1/2 w-[3px] -translate-y-1/2 rounded-r-full bg-accent', rail ? '-left-2.5 h-5' : '-left-2 h-4')} />
    </motion.span>
  )
}

function NavItem({ to, section, children, count, onClick, end, touch }) {
  return (
    <NavLink
      to={to}
      end={end}
      onClick={onClick}
      className={({ isActive }) =>
        cx(
          'group relative flex items-center rounded-lg transition-colors duration-150',
          touch ? 'h-11 gap-3 px-2.5 text-[15.5px]' : 'h-8 gap-2.5 px-2 text-[14px]',
          isActive ? 'font-medium text-ink' : 'text-muted hover:bg-hover hover:text-ink',
        )
      }
    >
      {({ isActive }) => (
        <>
          {isActive && <ActiveMark touch={touch} />}
          <SectionIcon section={section} size={touch ? 26 : 21} className="relative" />
          <span className="relative flex-1 truncate">{children}</span>
          {count > 0 && <span className={cx('relative text-[12px] tabular-nums', isActive ? 'text-accent' : 'text-faint')}>{count}</span>}
        </>
      )}
    </NavLink>
  )
}

export function Sidebar({ onSearch, onNewProject, onNotifications, onNavigate, touch }) {
  const user = useStore((s) => s.user)
  // Qué secciones salen y en qué orden: Ajustes → Menú lateral (lib/menu.js)
  const menu = useMenu()
  const projectsMap = useStore((s) => s.projects)
  const notifications = useStore((s) => s.notifications)
  const updateProject = useStore((s) => s.updateProject)
  const { inbox, todo } = useNav()
  const counts = { todo, bandeja: inbox }
  const [showArchived, setShowArchived] = useState(false)
  const loc = useLocation()
  const nav = useNavigate()

  const projects = useMemo(
    () => Object.values(projectsMap).filter((p) => !p.archived).sort((a, b) => a.position - b.position),
    [projectsMap],
  )
  const archived = useMemo(() => Object.values(projectsMap).filter((p) => p.archived), [projectsMap])
  const unread = notifications.filter((n) => !n.read).length
  const shown = projects

  const reorder = (ids) =>
    ids.forEach((id, i) => {
      if (projectsMap[id] && projectsMap[id].position !== i) updateProject(id, { position: i })
    })

  return (
    <div className="flex h-full flex-col">
      <div className={cx("flex items-center gap-2 px-3 pb-2", touch ? "pt-5" : "pt-4")}>
        <button onClick={() => nav('/')} className="flex items-center gap-2 rounded-lg px-1 py-0.5">
          <Logo size={22} />
          <Wordmark height={15} className="mt-0.5" />
        </button>
        <div className="flex-1" />
        {!touch && <IconButton label="Avisos" size="sm" onClick={onNotifications} className="relative">
          <Bell size={16} />
          {unread > 0 && <span className="absolute right-1 top-1 size-2 rounded-full bg-accent ring-2 ring-[var(--bg)]" />}
        </IconButton>}
      </div>

      <div className="px-2">
        <button
          onClick={onSearch}
          className={cx('mb-2 flex w-full items-center gap-2.5 rounded-lg border border-line bg-surface px-2.5 text-faint shadow-soft transition-colors hover:text-muted', touch ? 'h-11 text-[15px]' : 'h-8 text-[13.5px]')}
        >
          <Search size={touch ? 17 : 15} />
          <span className="flex-1 text-left">Buscar o capturar…</span>
          {!touch && <Kbd>{IS_MAC ? '⌘K' : 'Ctrl K'}</Kbd>}
        </button>
        {menu.filter((m) => !m.hidden).map((m) => (
          <NavItem key={m.id} touch={touch} to={m.to} end={m.end} section={m.id} count={counts[m.id]} onClick={onNavigate}>
            {m.label}
          </NavItem>
        ))}
      </div>

      <div className="mt-5 flex items-center px-4 pb-1">
        <span className="flex-1 text-[11.5px] font-medium uppercase tracking-wide text-faint">Proyectos</span>
        <IconButton label="Nuevo proyecto" size="sm" onClick={onNewProject} className="-mr-1.5 size-6">
          <Plus size={15} />
        </IconButton>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        <div className="flex flex-col">
        <SortableList ids={shown.map((p) => p.id)} onReorder={reorder} handle={false}>
          {() => shown.map((p) => (
            <SortableRow key={p.id} id={p.id} handle={false} className="relative">
              {() => (
              <NavLink
                to={`/p/${p.id}`}
                onClick={onNavigate}
                draggable={false}
                className={({ isActive }) =>
                  cx(
                    'group relative flex items-center rounded-lg transition-colors duration-150',
                    touch ? 'h-11 gap-3 px-2.5 text-[15.5px]' : 'h-8 gap-2.5 px-2 text-[14px]',
                    isActive || loc.pathname.startsWith(`/p/${p.id}/`) ? 'font-medium text-ink' : 'text-muted hover:bg-hover hover:text-ink',
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    {(isActive || loc.pathname.startsWith(`/p/${p.id}/`)) && (
                      <ActiveMark touch={touch} />
                    )}
                    <span className={cx('relative grid shrink-0 place-items-center leading-none', touch ? 'size-[26px] text-[17px]' : 'size-[21px] text-[14px]')}>{p.icon}</span>
                    <span className="relative flex-1 truncate">{p.name}</span>
                  </>
                )}
              </NavLink>
              )}
            </SortableRow>
          ))}
        </SortableList>
        </div>
        {projects.length === 0 && (
          <button onClick={onNewProject} className="flex h-8 w-full items-center gap-2.5 rounded-lg px-2.5 text-[14px] text-faint hover:bg-hover hover:text-muted">
            <Plus size={15} /> Crea tu primer proyecto
          </button>
        )}
        {archived.length > 0 && (
          <div className="mt-3">
            <button
              onClick={() => setShowArchived((v) => !v)}
              className="flex h-7 w-full items-center gap-2 rounded-lg px-2.5 text-[13px] text-faint hover:text-muted"
            >
              <ChevronRight size={14} style={{ transform: `rotate(${showArchived ? 90 : 0}deg)`, transition: 'transform .25s cubic-bezier(.32,.72,0,1)' }} />
              <Archive size={14} /> Aparcados ({archived.length})
            </button>
            <Collapse open={showArchived}>
                  {archived.map((p) => (
                    <NavLink
                      key={p.id}
                      to={`/p/${p.id}`}
                      onClick={onNavigate}
                      className="flex h-8 items-center gap-2.5 rounded-lg px-2.5 text-[14px] text-faint hover:bg-hover hover:text-muted"
                    >
                      <span className="w-4 text-center opacity-60 grayscale">{p.icon}</span>
                      <span className="truncate">{p.name}</span>
                    </NavLink>
                  ))}
            </Collapse>
          </div>
        )}
      </div>

      <div className="border-t border-[color-mix(in_oklab,var(--line)_70%,transparent)] px-2 py-2">
        {user?.is_admin && (
          <NavItem touch={touch} to="/admin" section="admin" onClick={onNavigate}>
            Administración
          </NavItem>
        )}
        <NavItem touch={touch} to="/ajustes" section="ajustes" onClick={onNavigate}>
          Ajustes
        </NavItem>
        <div className="mt-1 flex items-center gap-2.5 px-2.5 py-1.5">
          <Avatar user={user} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[13.5px] font-medium">{user?.display_name}</div>
            <div className="truncate text-[12px] text-faint">@{user?.username}</div>
          </div>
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

/* Menú plegado en escritorio (como la barra de actividad de VS Code): solo
   los iconos, algo más grandes, con el nombre al pasar el ratón. Las mismas
   secciones y en el mismo orden que el menú desplegado. */
function RailLink({ to, end, label, count, onClick, children, activeAlso }) {
  const loc = useLocation()
  return (
    <NavLink
      to={to}
      end={end}
      onClick={onClick}
      title={label}
      aria-label={label}
      draggable={false}
      className={({ isActive }) =>
        cx('relative grid size-11 shrink-0 place-items-center rounded-xl transition-colors duration-150', !(isActive || activeAlso?.(loc.pathname)) && 'hover:bg-hover')
      }
    >
      {({ isActive }) => (
        <>
          {(isActive || activeAlso?.(loc.pathname)) && <ActiveMark rail />}
          <span className="relative">{children}</span>
          {count > 0 && (
            <span className="absolute right-0.5 top-0.5 grid h-4 min-w-4 place-items-center rounded-full border border-line bg-surface px-1 text-[10px] font-semibold tabular-nums text-muted">
              {count > 99 ? '99+' : count}
            </span>
          )}
        </>
      )}
    </NavLink>
  )
}

export function SidebarRail({ onSearch, onNotifications, onExpand }) {
  const user = useStore((s) => s.user)
  const menu = useMenu()
  const projectsMap = useStore((s) => s.projects)
  const unread = useStore((s) => s.notifications.filter((n) => !n.read).length)
  const { inbox, todo } = useNav()
  const counts = { todo, bandeja: inbox }
  const nav = useNavigate()
  const projects = useMemo(() => Object.values(projectsMap).filter((p) => !p.archived).sort((a, b) => a.position - b.position), [projectsMap])
  const sep = <div className="mx-auto my-2 h-px w-7 shrink-0 bg-[color-mix(in_oklab,var(--line)_80%,transparent)]" />

  return (
    <div className="flex h-full flex-col items-center py-3">
      <button onClick={() => nav('/')} title="Mentodo" className="grid size-11 shrink-0 place-items-center rounded-xl">
        <Logo size={26} />
      </button>
      <IconButton label={`Buscar o capturar (${IS_MAC ? '⌘K' : 'Ctrl K'})`} onClick={onSearch} className="mt-1 size-11 rounded-xl">
        <Search size={19} />
      </IconButton>
      <IconButton label="Avisos" onClick={onNotifications} className="relative size-11 rounded-xl">
        <Bell size={19} />
        {unread > 0 && <span className="absolute right-2.5 top-2.5 size-2 rounded-full bg-accent ring-2 ring-[var(--chrome)]" />}
      </IconButton>
      {sep}
      <div className="flex shrink-0 flex-col items-center gap-0.5">
        {menu.filter((m) => !m.hidden).map((m) => (
          <RailLink key={m.id} to={m.to} end={m.end} label={m.label} count={counts[m.id]}>
            <SectionIcon section={m.id} size={28} />
          </RailLink>
        ))}
      </div>
      {sep}
      <div className="flex min-h-0 w-full flex-1 flex-col items-center gap-0.5 overflow-y-auto [scrollbar-width:none]">
        {projects.map((p) => (
          <RailLink key={p.id} to={`/p/${p.id}`} label={p.name} activeAlso={(path) => path.startsWith(`/p/${p.id}/`)}>
            <span className="text-[19px] leading-none">{p.icon}</span>
          </RailLink>
        ))}
      </div>
      {sep}
      <div className="flex shrink-0 flex-col items-center gap-0.5">
        {user?.is_admin && (
          <RailLink to="/admin" label="Administración">
            <SectionIcon section="admin" size={28} />
          </RailLink>
        )}
        <RailLink to="/ajustes" label="Ajustes">
          <SectionIcon section="ajustes" size={28} />
        </RailLink>
        <IconButton label={`Mostrar barra lateral (${shortcut('\\')})`} onClick={onExpand} className="mt-1 size-11 rounded-xl">
          <PanelLeft size={19} />
        </IconButton>
        <span title={user?.display_name} className="mt-1">
          <Avatar user={user} size={30} />
        </span>
      </div>
    </div>
  )
}
