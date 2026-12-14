import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { motion } from 'motion/react'
import { ArrowDown, ArrowUp, Plus } from 'lucide-react'
import { useStore } from '../lib/store'
import { sortCards } from '../lib/cards'
import { hiddenInCard, hiddenInProject, projectProps } from '../lib/props'
import { PropValue } from '../components/Properties'
import { TemplateButton } from '../components/Templates'
import { Checkbox, cx } from '../components/ui'
import { cardMenu } from '../components/CardMenu'

function HeaderCell({ field, children, view, className }) {
  const updateView = useStore((s) => s.updateView)
  if (!field)
    return (
      <th className={cx('h-10 border-b border-line bg-[color-mix(in_oklab,var(--ink)_3%,var(--bg))] px-3 text-left text-[12.5px] font-semibold text-faint first:rounded-tl-xl last:rounded-tr-xl relative z-[8] will-change-transform', className)}>
        <span className="inline-flex items-center gap-1 whitespace-nowrap">{children}</span>
      </th>
    )
  const sort = view.config.sort || []
  const current = sort[0]?.field === field ? sort[0].dir : null
  const cycle = () => {
    const next = current === null ? 'asc' : current === 'asc' ? 'desc' : null
    updateView(view.id, { config: { ...view.config, sort: next ? [{ field, dir: next }] : [] } })
  }
  return (
    <th className={cx('h-10 border-b border-line bg-[color-mix(in_oklab,var(--ink)_3%,var(--bg))] px-3 text-left text-[12.5px] font-semibold text-faint first:rounded-tl-xl last:rounded-tr-xl relative z-[8] will-change-transform', className)}>
      <button onClick={cycle} className="inline-flex items-center gap-1 whitespace-nowrap transition-colors hover:text-ink">
        {children}
        {current === 'asc' && <ArrowUp size={12} className="text-accent" />}
        {current === 'desc' && <ArrowDown size={12} className="text-accent" />}
      </button>
    </th>
  )
}

function TitleCell({ card, onOpen }) {
  const updateCard = useStore((s) => s.updateCard)
  const [editing, setEditing] = useState(false)
  return (
    <td className="border-b border-line px-3">
      <div className="flex min-h-9 items-center gap-2.5">
        <Checkbox checked={card.done} onChange={(done) => updateCard(card.id, { done })} size={16} />
        {editing ? (
          <input
            autoFocus
            defaultValue={card.title}
            onBlur={(e) => {
              setEditing(false)
              if (e.target.value !== card.title) updateCard(card.id, { title: e.target.value })
            }}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === 'Escape') && e.currentTarget.blur()}
            className="h-8 flex-1 bg-transparent text-[14px] outline-none"
          />
        ) : (
          <button
            onClick={() => onOpen(card)}
            onDoubleClick={(e) => (e.preventDefault(), setEditing(true))}
            className={cx('min-w-0 flex-1 truncate py-2 text-left text-[14px] hover:underline hover:decoration-line hover:underline-offset-4', card.done && 'text-faint line-through')}
          >
            {card.title || <span className="text-faint">Sin título</span>}
          </button>
        )}
      </div>
    </td>
  )
}

const SORT_KEY = { due: 'due_at', remind: 'remind_at', estimate: 'estimate_minutes', todo: 'in_todo' }
const sortKey = (p) => (p.group ? `group:${p.group.id}` : p.field ? `f:${p.field.id}` : SORT_KEY[p.key])

export function TableView({ project, view, cards, onOpen }) {
  const s = useStore()
  const props = useMemo(
    () => projectProps(s, project.id).filter((p) => !hiddenInProject(project, p.key)),
    [s.groups, s.fields, project], // eslint-disable-line react-hooks/exhaustive-deps
  )
  const sorted = useMemo(() => sortCards(cards, view.config.sort, s), [cards, view.config.sort, s.labels, s.fields]) // eslint-disable-line react-hooks/exhaustive-deps
  const [draft, setDraft] = useState('')

  // Cabecera fija al hacer scroll: se desplaza con transform en vez de
  // sticky, porque el scroll horizontal de la tabla (no cabe a lo ancho con
  // el menú abierto, ni en el móvil) anula el sticky. Se queda bajo las
  // pestañas y la barra de herramientas del proyecto, que también son fijas.
  const tableRef = useRef(null)
  useLayoutEffect(() => {
    const table = tableRef.current
    const root = document.getElementById('scroller')
    if (!table || !root) return
    let raf = 0
    const place = () => {
      raf = 0
      const head = table.tHead
      if (!head) return
      const bars = [...root.querySelectorAll('[data-sticky-bar]')].reduce((m, el) => Math.max(m, el.getBoundingClientRect().bottom), root.getBoundingClientRect().top)
      const top = table.getBoundingClientRect().top
      const max = table.offsetHeight - head.offsetHeight - 40
      const y = Math.max(0, Math.min(max, bars - top))
      for (const th of head.rows[0]?.cells || []) th.style.transform = y ? `translateY(${y}px)` : ''
      head.toggleAttribute('data-floating', y > 0)
    }
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(place)
    }
    place()
    root.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      root.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
      cancelAnimationFrame(raf)
    }
  }, [])

  const add = async (e) => {
    e.preventDefault()
    if (!draft.trim()) return
    await s.createCard({ project_id: project.id, title: draft.trim() })
    setDraft('')
  }

  return (
    <div className="overflow-x-auto px-4 pb-16 sm:px-8">
      <table
        ref={tableRef}
        className="w-full min-w-[720px] border-separate border-spacing-0 rounded-xl border border-line bg-surface shadow-soft [&_tbody_tr:last-child_td]:border-b-0 [&_tbody_tr:last-child_td:first-child]:rounded-bl-xl [&_tbody_tr:last-child_td:last-child]:rounded-br-xl [&_thead[data-floating]_th]:rounded-none [&_thead[data-floating]_th]:shadow-[0_1px_0_var(--line),0_4px_10px_-6px_rgb(0_0_0/0.18)]"
      >
        <thead>
          <tr>
            <HeaderCell field="title" view={view} className="w-[34%] min-w-60">
              Título
            </HeaderCell>
            {props.map((p) => (
              <HeaderCell key={p.key} field={sortKey(p)} view={view} className="min-w-28">
                <p.icon size={13} className="text-faint" />
                {p.name}
              </HeaderCell>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((c, i) => (
            <motion.tr
              key={c.id}
              layout="position"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.2, delay: Math.min(i, 20) * 0.012 }}
              onContextMenu={cardMenu(c)}
              className="group transition-colors hover:bg-[color-mix(in_oklab,var(--hover)_60%,transparent)]"
            >
              <TitleCell card={c} onOpen={onOpen} />
              {props.map((p) => (
                <td key={p.key} className="border-b border-line px-1.5">
                  {!hiddenInCard(c, p.key) && <PropValue prop={p} card={c} compact />}
                </td>
              ))}
            </motion.tr>
          ))}
        </tbody>
      </table>
      <form onSubmit={add} className="mt-1 flex h-10 items-center gap-2.5 rounded-xl px-3 text-faint transition-colors focus-within:bg-surface hover:bg-hover">
        <Plus size={16} />
        <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Nueva tarjeta" className="flex-1 bg-transparent text-[14px] text-ink outline-none placeholder:text-faint" />
        <TemplateButton projectId={project.id} />
      </form>
    </div>
  )
}
