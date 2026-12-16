import { useMemo, useState } from 'react'
import { AnimatePresence } from 'motion/react'
import { addDays, endOfDay, isBefore, isToday, startOfDay } from 'date-fns'
import { CircleCheckBig, Plus, SlidersHorizontal, X } from 'lucide-react'
import { useStore } from '../lib/store'
import { deadlineOf } from '../lib/deadline'
import { useCardNav } from '../lib/nav'
import { fmt } from '../lib/dates'
import { CardRow } from '../components/CardRow'
import { Block, StatPill, Divider, MenuItem, MenuLabel, Popover, cx, usePopover } from '../components/ui'
import { isInactive } from '../lib/cards'
import { PageHeader } from '../components/PageHeader'
import { ProjectIcon } from '../components/Icons'

function greeting(name) {
  const h = new Date().getHours()
  const first = (name || '').split(' ')[0]
  if (h < 6) return `Buenas noches, ${first}`
  if (h < 14) return `Buenos días, ${first}`
  if (h < 21) return `Buenas tardes, ${first}`
  return `Buenas noches, ${first}`
}

function Section({ title, tone, cards, onOpen, collapsed = false }) {
  if (!cards.length) return null
  return (
    <Block title={title} tone={tone} count={cards.length} collapsible defaultOpen={!collapsed}>
      <AnimatePresence initial={false}>
        {cards.map((c) => (
          <CardRow key={c.id} card={c} onOpen={onOpen} showProject />
        ))}
      </AnimatePresence>
    </Block>
  )
}

export function TodoPage() {
  const s = useStore()
  const pop = usePopover()
  const [draft, setDraft] = useState('')
  const selected = s.user?.todo_projects // null = todos

  const projects = useMemo(() => Object.values(s.projects).filter((p) => !p.archived).sort((a, b) => a.position - b.position), [s.projects])

  const groups = useMemo(() => {
    const now = new Date()
    const today0 = startOfDay(now)
    const weekEnd = endOfDay(addDays(now, 7))
    const list = Object.values(s.cards).filter(
      (c) =>
        c.in_todo &&
        !s.hidden[c.id] &&
        !isInactive(s, c) &&
        (c.project_id === null || !s.projects[c.project_id]?.archived) &&
        (selected == null || selected.includes(c.project_id ?? 0)),
    )
    const out = { overdue: [], today: [], week: [], later: [], nodate: [], doneToday: [] }
    for (const c of list) {
      if (c.done) {
        if (c.completed_at && isToday(new Date(c.completed_at))) out.doneToday.push(c)
        continue
      }
      const dl = deadlineOf(s, c)
      if (!dl) out.nodate.push(c)
      else {
        const d = new Date(dl.at)
        if (isBefore(d, today0)) out.overdue.push(c)
        else if (isToday(d)) out.today.push(c)
        else if (isBefore(d, weekEnd)) out.week.push(c)
        else out.later.push(c)
      }
    }
    const dueAt = (c) => deadlineOf(s, c)?.at || ''
    const byDue = (a, b) => dueAt(a).localeCompare(dueAt(b)) || a.position - b.position
    for (const k in out) out[k].sort(k === 'nodate' ? (a, b) => (b.updated_at || '').localeCompare(a.updated_at || '') : byDue)
    out.doneToday.sort((a, b) => (b.completed_at || '').localeCompare(a.completed_at || ''))
    return out
  }, [s.cards, s.hidden, s.projects, s.fields, s.labels, selected])

  const pending = groups.overdue.length + groups.today.length + groups.week.length + groups.later.length + groups.nodate.length
  const { open: openCard } = useCardNav()

  const toggleProject = (pid) => {
    const all = [0, ...projects.map((p) => p.id)]
    const cur = selected == null ? all : selected
    const next = cur.includes(pid) ? cur.filter((x) => x !== pid) : [...cur, pid]
    if (next.length === all.length) s.updateMe({ clear_todo_projects: true })
    else s.updateMe({ todo_projects: next })
  }

  const add = async (e) => {
    e.preventDefault()
    const title = draft.trim()
    if (!title) return
    setDraft('')
    await s.createCard({ title, project_id: null, in_todo: true })
  }

  const todayDone = groups.doneToday.length
  const todayTotal = todayDone + groups.today.length + groups.overdue.length

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-16 pt-6 sm:px-8 lg:pt-12">
      <PageHeader section="todo" eyebrow={fmt(new Date(), "EEEE, d 'de' MMMM")} title={greeting(s.user?.display_name)} barTitle="To Do" />

      {/* Resumen, captura y filtro de proyectos, en el color de la sección */}
      <div className="entra mt-5 rounded-2xl p-3 sm:p-4" style={{ background: 'color-mix(in oklab, var(--accent) 12%, var(--surface))' }}>
        <div className="flex flex-wrap items-center gap-1.5 px-0.5 pb-3">
          {pending === 0 && todayDone === 0 ? (
            <span className="px-0.5 text-[14px] text-muted">Nada pendiente en tu lista. Disfrútalo.</span>
          ) : (
            <>
              {groups.overdue.length > 0 && <StatPill n={groups.overdue.length} label={groups.overdue.length === 1 ? 'atrasada' : 'atrasadas'} danger />}
              {groups.today.length > 0 && <StatPill n={groups.today.length} label="para hoy" />}
              <StatPill n={pending} label={pending === 1 ? 'pendiente en total' : 'pendientes en total'} />
            </>
          )}
        </div>
        {todayTotal > 0 && (
          <div className="mb-3.5 flex items-center gap-3 px-0.5">
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-[color-mix(in_oklab,var(--surface)_65%,transparent)]">
              <div
                className="h-full origin-left rounded-full bg-accent"
                style={{ transform: `scaleX(${todayDone / todayTotal})`, transition: 'transform .6s cubic-bezier(.32,.72,0,1)' }}
              />
            </div>
            <span className="text-[12.5px] leading-5 tabular-nums text-muted">
              <span className="font-semibold text-ink">{todayDone}</span> de {todayTotal} de hoy hechas
            </span>
          </div>
        )}
        <div className="flex items-center gap-2">
          <form onSubmit={add} className="flex h-11 flex-1 items-center gap-3 rounded-xl bg-surface px-3.5 shadow-soft transition-shadow focus-within:shadow-[0_0_0_3px_color-mix(in_oklab,var(--accent)_16%,transparent)]">
            <Plus size={17} className="text-faint" />
            <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Añadir a To Do…" className="flex-1 bg-transparent text-[15px] outline-none placeholder:text-faint" />
          </form>
          <button
            onClick={pop.toggle}
            className={cx('flex h-11 shrink-0 items-center gap-2 rounded-xl bg-surface px-3 text-[13px] font-medium shadow-soft transition-colors hover:text-ink', selected != null ? 'text-accent' : 'text-muted')}
            aria-label="Elegir proyectos"
          >
            <SlidersHorizontal size={16} />
            <span className="max-sm:hidden">{selected == null ? 'Todos los proyectos' : `${selected.length} ${selected.length === 1 ? 'proyecto' : 'proyectos'}`}</span>
            {selected != null && <span className="sm:hidden tabular-nums">{selected.length}</span>}
          </button>
        </div>
        {selected != null && (() => {
          // Se enseña la lista más corta: los elegidos, o los ocultos si son menos
          const all = [{ id: 0, inbox: true, name: 'Bandeja' }, ...projects]
          const hidden = all.filter((p) => !selected.includes(p.id))
          const showHidden = hidden.length < all.length - hidden.length
          const list = showHidden ? hidden : all.filter((p) => selected.includes(p.id))
          return (
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              <span className="px-0.5 text-[12.5px] text-muted">{showHidden ? 'Ocultos:' : 'Solo:'}</span>
              {list.map((p) => (
                <span key={p.id} className={cx('inline-flex h-7 items-center gap-1 rounded-full bg-[color-mix(in_oklab,var(--surface)_70%,transparent)] pl-2.5 pr-1 text-[12.5px]', showHidden ? 'text-faint' : 'text-muted')}>
                  <ProjectIcon project={p.inbox ? null : p} size={13} /> <span className={cx(showHidden && 'line-through decoration-[var(--faint)]')}>{p.name}</span>
                  <button
                    onClick={() => toggleProject(p.id)}
                    aria-label={showHidden ? `Mostrar ${p.name}` : `Quitar ${p.name}`}
                    title={showHidden ? 'Volver a mostrar' : 'Quitar'}
                    className="grid size-5 place-items-center rounded-full text-faint hover:bg-hover hover:text-ink"
                  >
                    <X size={12} />
                  </button>
                </span>
              ))}
            </div>
          )
        })()}
      </div>

      <div className="mt-2">
        <Section title="Atrasadas" tone="text-danger" cards={groups.overdue} onOpen={openCard} />
        <Section title="Hoy" tone="text-accent" cards={groups.today} onOpen={openCard} />
        <Section title="Próximos 7 días" cards={groups.week} onOpen={openCard} />
        <Section title="Más adelante" cards={groups.later} onOpen={openCard} />
        <Section title="Sin fecha" tone="text-muted" cards={groups.nodate} onOpen={openCard} />
        <Section title="Terminadas hoy" tone="text-faint" cards={groups.doneToday} onOpen={openCard} collapsed />
        {pending === 0 && todayDone === 0 && (
          <div className="mt-10 text-center">
            <div className="mx-auto mb-4 grid size-12 place-items-center rounded-2xl bg-accent-soft text-accent">
              <CircleCheckBig size={22} />
            </div>
            <p className="text-[15px] font-medium">Tu To Do está vacío</p>
            <p className="mx-auto mt-1 max-w-sm text-sm text-muted">Activa «En To Do» en cualquier tarjeta de tus proyectos para traerla aquí, o añade algo arriba.</p>
          </div>
        )}
      </div>

      <Popover open={pop.open} anchor={pop.anchor} onClose={pop.close} width={260} align="end">
        <MenuLabel>Mostrar tarjetas de</MenuLabel>
        <MenuItem active={selected == null || selected.includes(0)} onClick={() => toggleProject(0)}>
          <span className="inline-flex items-center gap-2">
            <ProjectIcon project={null} size={15} /> Bandeja
          </span>
        </MenuItem>
        {projects.map((p) => (
          <MenuItem key={p.id} active={selected == null || selected.includes(p.id)} onClick={() => toggleProject(p.id)}>
            <span className="inline-flex min-w-0 items-center gap-2">
              <ProjectIcon project={p} size={15} /> <span className="truncate">{p.name}</span>
            </span>
          </MenuItem>
        ))}
        <Divider />
        <MenuItem onClick={() => s.updateMe({ clear_todo_projects: true })}>Todos los proyectos</MenuItem>
      </Popover>
    </div>
  )
}
