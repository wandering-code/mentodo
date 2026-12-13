import { useMemo, useState } from 'react'
import { DndContext, DragOverlay, MouseSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors } from '@dnd-kit/core'
import { addDays, addMonths, endOfDay, endOfMonth, endOfWeek, isSameDay, isSameMonth, startOfMonth, startOfWeek, subMonths } from 'date-fns'
import { AnimatePresence, motion } from 'motion/react'
import { ChevronLeft, ChevronRight, Plus, Repeat } from 'lucide-react'
import { useStore } from '../lib/store'
import { haptic } from '../lib/layers'
import { allDayIso, fmt } from '../lib/dates'
import { dateInfo, deadlineKey, deadlineOf, readDate, useDeadlineKey } from '../lib/deadline'
import { Button, cx, IconButton, LabelChip, useIsMobile } from '../components/ui'
import { CardRow } from '../components/CardRow'
import { upcoming } from '../lib/recurrence'
import { cardMenu } from '../components/CardMenu'

const key = (d) => fmt(d, 'yyyy-MM-dd')

/* La fecha que muestra el calendario: la principal («due») o una propiedad
   de fecha propia («f:<id>»), según elija la vista */
export { readDate }

/* La propiedad que da color a las tarjetas del calendario: la que elija la
   vista (`color_by`: id del grupo, o 'none'), o «Tipo» si el proyecto la tiene */
export function colorGroup(s, projectId, cfg) {
  const groups = Object.values(s.groups).filter((g) => g.project_id === projectId)
  if (cfg?.color_by === 'none') return null
  if (cfg?.color_by != null) return groups.find((g) => g.id === cfg.color_by) || null
  return groups.find((g) => g.name.trim().toLowerCase() === 'tipo') || null
}

// Color de la tarjeta según su etiqueta de esa propiedad (la primera, si hay varias)
function colorOf(card, group, labels) {
  if (!group) return null
  const l = card.label_ids.map((id) => labels[id]).filter((x) => x && x.group_id === group.id).sort((a, b) => a.position - b.position)[0]
  return l || null
}

export function dateBody(dateKey, at, allDay) {
  if (!dateKey || dateKey === 'due') return { due_at: at, due_all_day: allDay }
  return { values: { [dateKey.slice(2)]: { at, all_day: allDay } } }
}

function Chip({ card, onOpen, overlay, dateKey, group }) {
  const dt = readDate(card, dateKey)
  // En rojo solo si lo que se pasó es la entrega (no un inicio, por ejemplo)
  const late = useDeadlineKey(card.project_id) === dateKey && dateInfo(dt, card.done)?.overdue
  const label = colorOf(card, group, useStore((s) => s.labels))
  const { setNodeRef, attributes, listeners, isDragging } = useDraggable({ id: card.id, disabled: overlay })
  return (
    <button
      data-c={label ? label.color : 'rojo'}
      title={[card.title || 'Sin título', label?.name, late && 'atrasada'].filter(Boolean).join(' · ')}
      ref={overlay ? undefined : setNodeRef}
      {...(overlay ? {} : attributes)}
      {...(overlay ? {} : listeners)}
      onClick={(e) => (e.stopPropagation(), onOpen?.(card))}
      onContextMenu={overlay ? undefined : cardMenu(card)}
      className={cx(
        'touch-drag flex w-full items-center gap-1.5 truncate rounded-md px-1.5 py-[3px] text-left text-[12px] leading-tight transition-colors [touch-action:manipulation]',
        // Con color: el de su etiqueta (si está atrasada, un punto rojo delante)
        card.done ? (label ? 'lbl line-through opacity-50' : 'text-faint line-through') : label ? 'lbl hover:brightness-95' : late ? 'lbl text-danger' : 'bg-accent-soft text-ink hover:brightness-95',
        isDragging && 'opacity-30',
        overlay && 'shadow-float bg-surface',
      )}
    >
      {label && late && !card.done && <span className="size-1.5 shrink-0 rounded-full bg-danger" />}
      {dt && !dt.allDay && <span className={cx('shrink-0 tabular-nums', label ? 'opacity-70' : 'text-muted')}>{fmt(new Date(dt.at), 'HH:mm')}</span>}
      <span className="truncate">{card.title || 'Sin título'}</span>
    </button>
  )
}

/* Repetición futura de una tarea: aún no existe como tarjeta (se crea al
   terminar la anterior). Al pulsarla se abre la tarea actual. */
function Ghost({ card, onOpen }) {
  return (
    <button
      onClick={(e) => (e.stopPropagation(), onOpen?.(card))}
      title="Próxima repetición"
      className="flex w-full items-center gap-1.5 truncate rounded-md border border-dashed border-line px-1.5 py-[2px] text-left text-[12px] leading-tight text-muted transition-colors hover:bg-hover"
    >
      <Repeat size={11} className="shrink-0 text-faint" />
      <span className="truncate">{card.title || 'Sin título'}</span>
    </button>
  )
}

function Day({ day, month, cards, ghosts = [], onOpen, onAdd, compact, selected, onSelect, dateKey, group }) {
  const labels = useStore((s) => s.labels)
  const { setNodeRef, isOver } = useDroppable({ id: key(day) })
  const today = isSameDay(day, new Date())
  return (
    <div
      ref={setNodeRef}
      onDoubleClick={() => !compact && onAdd(day)}
      onClick={() => compact && onSelect(day)}
      className={cx(
        'group relative flex flex-col gap-0.5 border-b border-r border-line p-1 transition-colors',
        compact ? 'min-h-[54px] items-center' : 'min-h-[118px]',
        // Fuera del mes, más apagado; el fin de semana, sombreado suave; hoy, con un toque del acento
        !isSameMonth(day, month)
          ? 'bg-[color-mix(in_oklab,var(--sunken)_60%,transparent)]'
          : today
            ? 'bg-[color-mix(in_oklab,var(--accent)_6%,transparent)]'
            : (day.getDay() === 0 || day.getDay() === 6) && 'bg-[color-mix(in_oklab,var(--ink)_4%,transparent)]',
        (isOver || (compact && selected)) && 'bg-accent-soft',
      )}
    >
      <div className="flex items-center justify-between px-1 pb-0.5">
        <span
          className={cx(
            'grid size-6 place-items-center rounded-full text-[12.5px] tabular-nums',
            today ? 'bg-accent font-semibold text-accent-ink' : isSameMonth(day, month) ? 'text-ink' : 'text-faint',
          )}
        >
          {fmt(day, 'd')}
        </span>
        {!compact && (
          <button onClick={() => onAdd(day)} className="hidden text-[16px] leading-none text-faint hover:text-ink group-hover:block" aria-label="Añadir">
            +
          </button>
        )}
      </div>
      {compact && cards.length + ghosts.length > 0 && (
        <div className="flex gap-[3px]">
          {cards.slice(0, 3).map((c) => (
            <span
              key={c.id}
              data-c={colorOf(c, group, labels)?.color}
              className={cx('size-[5px] rounded-full', c.done ? 'bg-line' : dateInfo(deadlineOf(useStore.getState(), c), c.done)?.overdue ? 'bg-danger' : colorOf(c, group, labels) ? 'lbl-dot' : 'bg-accent')}
            />
          ))}
          {ghosts.slice(0, Math.max(0, 3 - cards.length)).map((c) => (
            <span key={`g${c.id}`} className="size-[5px] rounded-full border border-faint" />
          ))}
        </div>
      )}
      {!compact && cards.slice(0, 4).map((c) => (
        <Chip key={c.id} card={c} onOpen={onOpen} dateKey={dateKey} group={group} />
      ))}
      {!compact && ghosts.slice(0, Math.max(0, 4 - cards.length)).map((c) => (
        <Ghost key={`g${c.id}`} card={c} onOpen={onOpen} />
      ))}
      {!compact && cards.length + ghosts.length > 4 && <span className="px-1.5 text-[11.5px] text-faint">+{cards.length + ghosts.length - 4} más</span>}
    </div>
  )
}

export function CalendarView({ project, view, cards, onOpen }) {
  const s = useStore()
  const dateKey = view?.config?.date_key || deadlineKey(s, project.id)
  const group = colorGroup(s, project.id, view?.config)
  const legend = group ? Object.values(s.labels).filter((l) => l.group_id === group.id).sort((a, b) => a.position - b.position) : []
  const [month, setMonth] = useState(() => startOfMonth(new Date()))
  // En el móvil no caben los títulos en cada día: puntos en la rejilla y,
  // debajo, la agenda del día elegido (como el calendario del sistema)
  const compact = useIsMobile()
  const [selected, setSelected] = useState(() => new Date())
  const [dir, setDir] = useState(0)
  const [active, setActive] = useState(null)
  const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 5 } }), useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }))

  const days = useMemo(() => {
    const out = []
    let d = startOfWeek(startOfMonth(month), { weekStartsOn: 1 })
    const end = endOfWeek(endOfMonth(month), { weekStartsOn: 1 })
    while (d <= end) {
      out.push(d)
      d = addDays(d, 1)
    }
    return out
  }, [month])

  const byDay = useMemo(() => {
    const m = {}
    for (const c of cards) {
      const d = readDate(c, dateKey)
      if (d) (m[key(new Date(d.at))] ||= []).push(c)
    }
    const at = (c) => readDate(c, dateKey)
    for (const k in m) m[k].sort((a, b) => Number(a.done) - Number(b.done) || (at(a).allDay ? 0 : 1) - (at(b).allDay ? 0 : 1) || at(a).at.localeCompare(at(b).at))
    return m
  }, [cards, dateKey])
  // Próximas repeticiones, en la fecha que muestra el calendario
  const ghostsByDay = useMemo(() => {
    const m = {}
    const until = endOfDay(days[days.length - 1])
    for (const c of cards) for (const d of upcoming(c, until, dateKey)) (m[key(d)] ||= []).push(c)
    return m
  }, [cards, dateKey, days])
  const undated = cards.filter((c) => !readDate(c, dateKey) && !c.done).length

  const go = (n) => {
    setDir(n)
    setMonth((m) => (n > 0 ? addMonths(m, 1) : subMonths(m, 1)))
  }

  const onDragEnd = ({ active, over }) => {
    setActive(null)
    if (!over) return
    const card = s.cards[active.id]
    const [y, mo, d] = over.id.split('-').map(Number)
    const target = new Date(y, mo - 1, d)
    const cur = readDate(card, dateKey)
    if (!cur || cur.allDay) s.updateCard(card.id, dateBody(dateKey, allDayIso(target), true))
    else {
      const old = new Date(cur.at)
      target.setHours(old.getHours(), old.getMinutes())
      s.updateCard(card.id, dateBody(dateKey, target.toISOString(), false))
    }
  }

  const add = async (day) => {
    const iso = allDayIso(day)
    const c = await s.createCard(
      dateKey === 'due'
        ? { project_id: project.id, title: '', due_at: iso, due_all_day: true }
        : { project_id: project.id, title: '', values: { [dateKey.slice(2)]: { at: iso, all_day: true } } },
    )
    if (c) onOpen(c)
  }

  return (
    <div className="px-4 pb-16 sm:px-8">
      <div className="mb-3 flex items-center gap-1">
        <h3 className="mr-2 text-[17px] font-semibold capitalize tracking-[-0.01em]">{fmt(month, 'MMMM yyyy')}</h3>
        <IconButton label="Mes anterior" onClick={() => go(-1)}>
          <ChevronLeft size={17} />
        </IconButton>
        <IconButton label="Mes siguiente" onClick={() => go(1)}>
          <ChevronRight size={17} />
        </IconButton>
        <Button size="sm" variant="outline" onClick={() => (setDir(0), setMonth(startOfMonth(new Date())))}>
          Hoy
        </Button>
        <span className="flex-1" />
        {undated > 0 && <span className="text-[12.5px] text-faint">{undated} sin fecha</span>}
      </div>
      <DndContext sensors={sensors} onDragStart={(e) => (haptic(10), setActive(e.active.id))} onDragEnd={onDragEnd} onDragCancel={() => setActive(null)}>
        <div className="overflow-hidden rounded-2xl border-l border-t border-line bg-surface">
          <div className="grid grid-cols-7 border-b border-line">
            {['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map((d) => (
              <div key={d} className="border-r border-line px-1 py-1.5 text-center text-[11.5px] font-medium uppercase tracking-wide text-faint sm:px-2 sm:text-left">
                {d}
              </div>
            ))}
          </div>
          <AnimatePresence mode="popLayout" initial={false} custom={dir}>
            <motion.div
              key={key(month)}
              custom={dir}
              initial={{ opacity: 0, transform: `translateX(${dir * 24}px)` }}
              animate={{ opacity: 1, transform: 'translateX(0px)' }}
              exit={{ opacity: 0, transform: `translateX(${dir * -24}px)` }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="grid grid-cols-7"
            >
              {days.map((d) => (
                <Day
                  key={key(d)}
                  day={d}
                  month={month}
                  cards={byDay[key(d)] || []}
                  ghosts={ghostsByDay[key(d)]}
                  onOpen={onOpen}
                  onAdd={add}
                  compact={compact}
                  dateKey={dateKey}
                  group={group}
                  selected={isSameDay(d, selected)}
                  onSelect={setSelected}
                />
              ))}
            </motion.div>
          </AnimatePresence>
        </div>
        {/* Qué color es cada etiqueta */}
        {legend.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5 px-1">
            <span className="mr-1 text-[12px] text-faint">{group.name}:</span>
            {legend.map((l) => (
              <LabelChip key={l.id} label={l} size="sm" />
            ))}
          </div>
        )}
        {compact && (
          <div key={key(selected)} className="entra mt-5" style={{ '--entra-dura': '220ms' }}>
            <div className="mb-1 flex items-center px-1">
              <h4 className="flex-1 text-[14px] font-semibold first-letter:uppercase">{fmt(selected, "EEEE d 'de' MMMM")}</h4>
              <Button size="sm" variant="ghost" onClick={() => add(selected)}>
                <Plus size={15} /> Añadir
              </Button>
            </div>
            {(byDay[key(selected)] || []).map((c) => (
              <CardRow key={c.id} card={c} onOpen={onOpen} />
            ))}
            {(ghostsByDay[key(selected)] || []).map((c) => (
              <button key={`g${c.id}`} onClick={() => onOpen(c)} className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-[15px] text-muted hover:bg-hover">
                <Repeat size={15} className="shrink-0 text-faint" />
                <span className="min-w-0 flex-1 truncate">{c.title || 'Sin título'}</span>
                <span className="text-[12px] text-faint">se repetirá</span>
              </button>
            ))}
            {!(byDay[key(selected)] || []).length && !(ghostsByDay[key(selected)] || []).length && <p className="px-1 py-3 text-[14px] text-faint">Nada para este día.</p>}
          </div>
        )}
        <DragOverlay dropAnimation={null}>{active ? <div className="w-36"><Chip card={s.cards[active]} overlay dateKey={dateKey} group={group} /></div> : null}</DragOverlay>
      </DndContext>
    </div>
  )
}
