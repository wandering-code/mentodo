import { motion } from 'motion/react'
import { CalendarClock, CircleCheckBig, Clock3, ListTree, Lock, MoreHorizontal, Repeat, Sunrise } from 'lucide-react'
import { useStore } from '../lib/store'
import { checklist, DueBadge, usePriorityTone } from './CardTile'
import { Checkbox, cx, LabelChip } from './ui'
import { CheckBadge, useCardMeta } from './Properties'
import { humanDate } from '../lib/dates'
import { badgesFromKey, linkBadgesKey } from '../lib/links'
import { cardMenu } from './CardMenu'
import { addDays } from 'date-fns'
import { allDayIso } from '../lib/dates'
import { useDeadlineKey } from '../lib/deadline'
import { colorHex } from '../lib/palette'
import { ProjectIcon } from './Icons'

/* Acciones rápidas al pasar el ratón (solo con ratón): pasar a mañana,
   meter o sacar de To Do, y el menú de la tarjeta */
function RowActions({ card, beside }) {
  const updateCard = useStore((s) => s.updateCard)
  const key = useDeadlineKey(card.project_id)
  const stop = (fn) => (e) => {
    e.stopPropagation()
    fn(e)
  }
  const btn = 'inline-flex h-7 items-center justify-center rounded-md text-muted transition-colors hover:bg-hover hover:text-ink'
  if (card.done) return null
  return (
    <div className={cx('pointer-events-none absolute top-1/2 flex -translate-y-1/2', beside ? 'right-full mr-1.5' : 'right-2')}>
    <div className="pointer-events-none flex items-center gap-0.5 rounded-lg border border-line bg-surface p-0.5 opacity-0 shadow-soft transition-opacity duration-150 group-hover:pointer-events-auto group-hover:opacity-100 [@media(hover:none)]:hidden">
      {key === 'due' && (
        <button
          title="Pasar a mañana"
          className={cx(btn, 'flex gap-1 px-1.5 text-[12px] font-medium')}
          onClick={stop(() => {
            const d = addDays(new Date(), 1)
            if (card.due_at && !card.due_all_day) {
              const t = new Date(card.due_at)
              d.setHours(t.getHours(), t.getMinutes(), 0, 0)
              updateCard(card.id, { due_at: d.toISOString(), due_all_day: false })
            } else updateCard(card.id, { due_at: allDayIso(d), due_all_day: true })
          })}
        >
          <Sunrise size={14} /> Mañana
        </button>
      )}
      <button
        title={card.in_todo ? 'Quitar de To Do' : 'Añadir a To Do'}
        className={cx(btn, 'w-7', card.in_todo && 'text-accent')}
        onClick={stop(() => updateCard(card.id, { in_todo: !card.in_todo }))}
      >
        <CircleCheckBig size={15} />
      </button>
      <button title="Más" className={cx(btn, 'w-7')} onClick={stop(cardMenu(card))}>
        <MoreHorizontal size={15} />
      </button>
    </div>
    </div>
  )
}

/* Fila de tarjeta para listas (To Do, bandeja, vista lista). `aside`: un
   control fijo a la derecha (en la bandeja, «Mover a…»); las acciones rápidas
   aparecen entonces a su izquierda */
export function CardRow({ card, onOpen, hideGroupId, showProject, aside }) {
  const labels = useStore((s) => s.labels)
  const meta = useCardMeta(card)
  const badges = badgesFromKey(useStore((s) => linkBadgesKey(s, card.id)))
  const project = useStore((s) => (card.project_id ? s.projects[card.project_id] : null))
  const updateCard = useStore((s) => s.updateCard)
  const chips = card.label_ids
    .map((id) => labels[id])
    .filter((l) => l && meta.show(`g:${l.group_id}`) && l.group_id !== hideGroupId && !l.marks_done)
    .slice(0, 3)
  const cl = checklist(card)
  const tone = usePriorityTone(card)
  return (
    <motion.div
      layout="position"
      initial={{ opacity: 0, transform: 'translateY(-4px)' }}
      animate={{ opacity: 1, transform: 'translateY(0px)' }}
      exit={{ opacity: 0, transform: 'translateX(14px)', transition: { duration: 0.16 } }}
      transition={{ duration: 0.24, ease: [0.32, 0.72, 0, 1] }}
      onClick={() => onOpen(card)}
      onContextMenu={cardMenu(card)}
      className="group relative flex min-h-12 cursor-pointer items-start gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-hover active:bg-hover sm:min-h-11 sm:py-2"
    >
      <Checkbox checked={card.done} onChange={(done) => updateCard(card.id, { done })} size={19} className="mt-px" tone={tone} />
      <div className="min-w-0 flex-1">
        <div className={cx('text-[15px] leading-snug transition-colors duration-300 line-clamp-2 sm:text-[14.5px]', card.done ? 'text-faint line-through decoration-[var(--faint)]' : 'text-ink')}>
          {card.title || <span className="text-faint">Sin título</span>}
        </div>
        {(showProject || chips.length > 0 || card.due_at || Object.keys(card.values || {}).length > 0 || badges.blocked || badges.subtasks || meta.dates.length > 0 || cl || card.estimate_minutes) && (
          // El título manda: los datos van siempre debajo, nunca le quitan sitio
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
            <Meta card={card} chips={chips} cl={cl} meta={meta} badges={badges} project={showProject && project} />
          </div>
        )}
      </div>
      {aside ? (
        <div className="relative flex shrink-0 items-center self-center" onClick={(e) => e.stopPropagation()}>
          <RowActions card={card} beside />
          {aside}
        </div>
      ) : (
        <RowActions card={card} />
      )}
    </motion.div>
  )
}

function Meta({ card, chips, cl, meta, badges, project }) {
  return (
    <>
      {chips.map((l) => (
        <LabelChip key={l.id} label={l} size="sm" />
      ))}
      {cl && (
        <span className="text-[12px] tabular-nums text-muted">
          {cl.done}/{cl.total}
        </span>
      )}
      {meta.show('estimate') && card.estimate_minutes && (
        <span className="inline-flex items-center gap-1 text-[12px] text-muted">
          <Clock3 size={12} />
          {card.estimate_minutes < 60 ? `${card.estimate_minutes}m` : `${card.estimate_minutes / 60}h`}
        </span>
      )}
      {meta.show(meta.deadline) && <DueBadge card={card} pill />}
      {card.recurrence && <Repeat size={12} className="text-muted" />}
      {badges.blocked && !card.done && <Lock size={12} className="text-danger" />}
      {badges.subtasks && (
        <span className="inline-flex items-center gap-1 text-[12px] tabular-nums text-muted">
          <ListTree size={12} />
          {badges.subtasks.done}/{badges.subtasks.total}
        </span>
      )}
      {meta.checks.map(({ field: f, on }) => (
        <CheckBadge key={f.id} field={f} on={on} />
      ))}
      {meta.dates.map(({ field, value }) => (
        <span key={field.id} className="inline-flex items-center gap-1 text-[12px] text-muted" title={field.name}>
          <CalendarClock size={12} />
          <span className="text-faint">{field.name}</span> {humanDate(value.at, value.all_day)}
        </span>
      ))}
      {project && <ProjectChip project={project} />}
    </>
  )
}

/* Proyecto de la tarjeta, con su cuadradito de color como en el menú lateral */
function ProjectChip({ project }) {
  const c = colorHex(project.color)
  return (
    <span className="inline-flex h-[20px] max-w-44 items-center gap-1.5 rounded-md pr-1.5 text-[12px] text-muted">
      <span
        className="grid size-[18px] shrink-0 place-items-center rounded-[5px]"
        style={{ background: `color-mix(in oklab, ${c} 16%, transparent)`, boxShadow: `inset 0 0 0 1px color-mix(in oklab, ${c} 12%, transparent)` }}
      >
        <ProjectIcon project={project} size={11} />
      </span>
      <span className="truncate">{project.name}</span>
    </span>
  )
}
