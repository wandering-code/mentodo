import { useMemo, useState } from 'react'
import { AnimatePresence } from 'motion/react'
import { endOfDay, isBefore, isToday, startOfDay } from 'date-fns'
import { Coffee, Lock, Star, Timer } from 'lucide-react'
import { useStore } from '../lib/store'
import { useCardNav } from '../lib/nav'
import { fmt } from '../lib/dates'
import { linkBadges } from '../lib/links'
import { deadlineOf } from '../lib/deadline'
import { CardRow } from '../components/CardRow'
import { Block, cx } from '../components/ui'
import { isInactive } from '../lib/cards'
import { HoursToday } from '../components/HoursToday'
import { PageHeader } from '../components/PageHeader'
import { colorHex } from '../lib/palette'
import { SECTIONS } from '../lib/sections'

const AVAIL = [2, 4, 6, 8]
const QUICK = [10, 30, 60]
const fmtMin = (m) => (m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m / 60} h`)

/* Rango de prioridad de una tarjeta: posición de su etiqueta en el grupo
   «Prioridad» de su proyecto (0 = la más alta). Sin grupo o sin etiqueta,
   en medio. */
function priorityRank(s, card) {
  const groups = Object.values(s.groups).filter((g) => g.project_id === card.project_id && /prioridad|priority/i.test(g.name))
  for (const g of groups) {
    const labels = Object.values(s.labels).filter((l) => l.group_id === g.id).sort((a, b) => a.position - b.position)
    const i = labels.findIndex((l) => card.label_ids.includes(l.id))
    if (i >= 0) return i
    return labels.length ? (labels.length - 1) / 2 : 1
  }
  return 1
}

const HOY = colorHex(SECTIONS.hoy.color)

/* Cifra del resumen en una pastilla («3 atrasadas») */
function Stat({ n, label, danger }) {
  return (
    <span
      className={cx('inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[13px]', danger ? 'text-danger' : 'text-muted')}
      style={{ background: danger ? 'color-mix(in oklab, var(--danger) 14%, var(--surface))' : 'color-mix(in oklab, var(--surface) 70%, transparent)' }}
    >
      <span className={cx('font-semibold tabular-nums', !danger && 'text-ink')}>{n}</span> {label}
    </span>
  )
}

/* Control segmentado sobre el recuadro de color: la opción elegida en relieve;
   pulsarla otra vez la quita */
function Segmented({ options, value, onChange, label }) {
  return (
    <div className="inline-flex gap-0.5 rounded-lg bg-[color-mix(in_oklab,var(--surface)_55%,transparent)] p-0.5">
      {options.map((o) => (
        <button
          key={o}
          onClick={() => onChange(o)}
          aria-pressed={value === o}
          className={cx(
            'h-7 min-w-9 rounded-md px-2 text-[12.5px] tabular-nums transition-[background-color,color,box-shadow]',
            value === o ? 'bg-surface font-semibold text-ink shadow-[0_1px_2px_rgb(0_0_0/0.08),0_0_0_1px_var(--line)]' : 'text-muted hover:text-ink',
          )}
        >
          {label(o)}
        </button>
      ))}
    </div>
  )
}

function readAvail(userId) {
  try {
    const v = JSON.parse(localStorage.getItem(`mentodo:avail:${userId}`) || 'null')
    return v && v.day === fmt(new Date(), 'yyyy-MM-dd') ? v.hours : null
  } catch {
    return null
  }
}

export function TodayPage() {
  const s = useStore()
  const { open } = useCardNav()
  const userId = s.user?.id
  // Planificar el tiempo se puede apagar en Ajustes → Hoy
  const timeOn = s.user?.prefs?.today_time !== false
  const [availRaw, setAvail] = useState(() => readAvail(userId))
  const [quickRaw, setQuick] = useState(null)
  const avail = timeOn ? availRaw : null
  const quick = timeOn ? quickRaw : null

  const chooseAvail = (h) => {
    const v = avail === h ? null : h
    setAvail(v)
    try {
      localStorage.setItem(`mentodo:avail:${userId}`, JSON.stringify({ day: fmt(new Date(), 'yyyy-MM-dd'), hours: v }))
    } catch {}
  }

  const plan = useMemo(() => {
    const today0 = startOfDay(new Date())
    const today1 = endOfDay(new Date())
    const active = (c) => !s.hidden[c.id] && !isInactive(s, c) && (c.project_id === null || !s.projects[c.project_id]?.archived)
    const doneToday = []
    const items = []
    for (const c of Object.values(s.cards)) {
      if (!active(c)) continue
      if (c.done) {
        if (c.completed_at && isToday(new Date(c.completed_at))) doneToday.push(c)
        continue
      }
      const dl = deadlineOf(s, c)
      const due = dl ? new Date(dl.at) : null
      const overdue = due && isBefore(due, today0)
      const dueToday = due && !overdue && !isBefore(today1, due)
      const remindToday = c.remind_at && isToday(new Date(c.remind_at))
      const flagged = c.in_todo && !due
      if (!overdue && !dueToday && !remindToday && !flagged) continue
      items.push({ card: c, due: dl?.at || '9', overdue, rank: priorityRank(s, c), blocked: linkBadges(s, c.id).blocked, urgency: overdue ? 0 : dueToday || remindToday ? 1 : 2 })
    }
    items.sort((a, b) => a.rank - b.rank || a.urgency - b.urgency || a.due.localeCompare(b.due) || a.card.position - b.card.position)
    const ready = items.filter((x) => !x.blocked)
    const blocked = items.filter((x) => x.blocked)
    doneToday.sort((a, b) => (b.completed_at || '').localeCompare(a.completed_at || ''))
    return { ready, blocked, doneToday }
  }, [s.cards, s.hidden, s.projects, s.groups, s.labels, s.links, s.fields])

  // Con «tengo X minutos», solo lo que cabe (y tiene estimación)
  const ready = quick ? plan.ready.filter((x) => x.card.estimate_minutes && x.card.estimate_minutes <= quick) : plan.ready
  const main = ready[0]
  const next = ready.slice(1, 4)
  const rest = ready.slice(4)

  // Tiempo: lo estimado frente a lo disponible (por orden, lo que no cabe)
  const planned = plan.ready.reduce((a, x) => a + (x.card.estimate_minutes || 0), 0)
  const availMin = avail ? avail * 60 : null
  const overflowIds = useMemo(() => {
    if (!availMin) return new Set()
    let acc = 0
    const out = new Set()
    for (const x of plan.ready) {
      acc += x.card.estimate_minutes || 0
      if (acc > availMin) out.add(x.card.id)
    }
    return out
  }, [plan.ready, availMin])
  const doneN = plan.doneToday.length
  const counts = useMemo(() => {
    const all = [...plan.ready, ...plan.blocked]
    return { overdue: all.filter((x) => x.urgency === 0).length, today: all.filter((x) => x.urgency === 1).length, todo: all.filter((x) => x.urgency === 2).length }
  }, [plan])
  const totalN = doneN + plan.ready.length + plan.blocked.length

  const rowList = (list) => (
    <AnimatePresence initial={false}>
      {list.map((x) => (
        <div key={x.card.id} className={cx('relative', overflowIds.has(x.card.id) && 'opacity-55')}>
          <CardRow card={x.card} onOpen={open} showProject />
          {overflowIds.has(x.card.id) && <span className="pointer-events-none absolute right-3 top-1 text-[11px] text-faint">no cabe hoy</span>}
        </div>
      ))}
    </AnimatePresence>
  )

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-16 pt-6 sm:px-8 lg:pt-12">
      <PageHeader section="hoy" eyebrow={fmt(new Date(), "EEEE, d 'de' MMMM")} title="Hoy" />

      {/* Resumen del día en el color de la sección, como la portada de los
          proyectos: qué hay, cuánto va hecho y el tiempo que se tiene */}
      <div className="entra mt-5 rounded-2xl px-4 py-4 sm:px-5" style={{ background: `color-mix(in oklab, ${HOY} 17%, var(--surface))` }}>
        {totalN === 0 ? (
          <p className="text-[15px] text-muted">Nada para hoy. Buen momento para adelantar algo o descansar.</p>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-1.5">
              {counts.overdue > 0 && <Stat n={counts.overdue} label={counts.overdue === 1 ? 'atrasada' : 'atrasadas'} danger />}
              {counts.today > 0 && <Stat n={counts.today} label="para hoy" />}
              {counts.todo > 0 && <Stat n={counts.todo} label="de To Do" />}
              {plan.blocked.length > 0 && <Stat n={plan.blocked.length} label="esperando" />}
              {planned > 0 && <span className="ml-1 text-[13px] text-muted">{fmtMin(planned)} estimadas por delante</span>}
            </div>
            <div className="mt-3.5 flex items-center gap-3">
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-[color-mix(in_oklab,var(--surface)_65%,transparent)]">
                <div
                  className="h-full origin-left rounded-full"
                  style={{ background: HOY, transform: `scaleX(${doneN / totalN})`, transition: 'transform .6s cubic-bezier(.32,.72,0,1)' }}
                />
              </div>
              <span className="text-[12.5px] leading-5 tabular-nums text-muted">
                <span className="font-semibold text-ink">{doneN}</span> de {totalN} hechas
              </span>
            </div>
          </>
        )}

        {/* Tiempo disponible y «tengo X minutos» */}
        {timeOn && (
          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-[color-mix(in_oklab,var(--ink)_8%,transparent)] pt-3.5">
            <div className="flex items-center gap-2">
              <span className="text-[13px] text-muted">Hoy tengo</span>
              <Segmented options={AVAIL} value={avail} onChange={chooseAvail} label={(h) => `${h} h`} />
            </div>
            <div className="flex items-center gap-2">
              <span className="flex items-center gap-1 text-[13px] text-muted">
                <Timer size={14} className="text-faint" /> Solo un rato
              </span>
              <Segmented options={QUICK} value={quick} onChange={(m) => setQuick((q) => (q === m ? null : m))} label={(m) => (m < 60 ? `${m}′` : '1 h')} />
            </div>
          </div>
        )}
        {availMin != null && (
          <div className="mt-3">
            <div className="h-1.5 overflow-hidden rounded-full bg-[color-mix(in_oklab,var(--surface)_65%,transparent)]">
              <div
                className={cx('h-full origin-left rounded-full', planned > availMin ? 'bg-danger' : 'bg-accent')}
                style={{ transform: `scaleX(${Math.min(1, planned / availMin)})`, transition: 'transform .5s cubic-bezier(.32,.72,0,1)' }}
              />
            </div>
            <p className={cx('mt-1.5 text-[12.5px]', planned > availMin ? 'text-danger' : 'text-muted')}>
              {planned > availMin
                ? `Tienes ${fmtMin(planned)} de tareas para ${fmtMin(availMin)}: lo atenuado no cabe hoy.`
                : `${fmtMin(planned)} de ${fmtMin(availMin)}${planned < availMin ? ` · te sobran ${fmtMin(availMin - planned)}` : ''}`}
            </p>
          </div>
        )}
      </div>

      <HoursToday />

      {quick && ready.length === 0 && <p className="mt-8 text-center text-[14px] text-faint">Nada de {fmtMin(quick)} o menos con estimación. Pon estimaciones a tus tareas para usar esto.</p>}

      {/* Cada grupo en su bloque, como To Do y el informe de jornadas */}
      <div className="mt-3">
        {main && (
          <Block
            title={<span className="flex items-center gap-1.5"><Star size={14} /> Lo principal</span>}
            tone="text-accent"
            highlight
          >
            <div className={cx(overflowIds.has(main.card.id) && 'opacity-60')}>
              <CardRow card={main.card} onOpen={open} showProject />
            </div>
          </Block>
        )}
        {next.length > 0 && (
          <Block title="Después" count={next.length}>
            {rowList(next)}
          </Block>
        )}
        {rest.length > 0 && (
          <Block title={<span className="flex items-center gap-1.5"><Coffee size={14} /> Si sobra tiempo</span>} tone="text-muted" count={rest.length} collapsible>
            {rowList(rest)}
          </Block>
        )}
        {plan.blocked.length > 0 && !quick && (
          <Block title={<span className="flex items-center gap-1.5"><Lock size={14} /> Esperando a otras</span>} tone="text-danger" count={plan.blocked.length} collapsible>
            {rowList(plan.blocked)}
          </Block>
        )}
        {doneN > 0 && (
          <Block title="Hecho hoy" tone="text-faint" count={doneN} collapsible defaultOpen={false}>
            {plan.doneToday.map((c) => (
              <CardRow key={c.id} card={c} onOpen={open} showProject />
            ))}
          </Block>
        )}
      </div>
    </div>
  )
}
