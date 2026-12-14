import { useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { FolderInput, Inbox, Plus } from 'lucide-react'
import { useStore } from '../lib/store'
import { useCardNav } from '../lib/nav'
import { CardRow } from '../components/CardRow'
import { ProjectPicker } from '../components/Pickers'
import { Block, cx, Empty, Popover, shortcut, usePopover } from '../components/ui'
import { colorHex } from '../lib/palette'
import { SECTIONS } from '../lib/sections'
import { differenceInCalendarDays } from 'date-fns'
import { PageHeader } from '../components/PageHeader'

const AZUL = colorHex(SECTIONS.bandeja.color)

/* Bandeja: todo lo capturado sin decidir aún dónde va. La idea es vaciarla
   de vez en cuando moviendo cada cosa a su proyecto (o borrándola). */
export function InboxPage() {
  const s = useStore()
  const [draft, setDraft] = useState('')
  const cards = useMemo(
    () => Object.values(s.cards).filter((c) => c.project_id === null && !s.hidden[c.id] && !c.done).sort((a, b) => b.created_at.localeCompare(a.created_at)),
    [s.cards, s.hidden],
  )
  // En bloques según cuándo se capturó: lo reciente arriba
  const groups = useMemo(() => {
    const out = [['Hoy', []], ['Ayer', []], ['Esta semana', []], ['Antes', []]]
    const now = new Date()
    for (const c of cards) {
      const d = differenceInCalendarDays(now, new Date(c.created_at))
      out[d <= 0 ? 0 : d === 1 ? 1 : d < 7 ? 2 : 3][1].push(c)
    }
    return out.filter(([, list]) => list.length)
  }, [cards])
  const oldest = cards.length ? differenceInCalendarDays(new Date(), new Date(cards[cards.length - 1].created_at)) : 0
  const { open: openCard } = useCardNav()
  const add = async (e) => {
    e.preventDefault()
    if (!draft.trim()) return
    const title = draft.trim()
    setDraft('')
    await s.createCard({ title, project_id: null })
  }
  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-16 pt-6 sm:px-8 lg:pt-12">
      <PageHeader section="bandeja" title="Bandeja" subtitle="Primero captura, después organiza. Mueve cada cosa a su sitio cuando tengas un momento." />
      {/* Captura y lo que queda por clasificar, en el color de la sección */}
      <div className="entra mt-5 rounded-2xl p-3 sm:p-4" style={{ background: `color-mix(in oklab, ${AZUL} 14%, var(--surface))` }}>
        <form onSubmit={add} className="flex h-11 items-center gap-3 rounded-xl bg-surface px-3.5 shadow-soft transition-shadow focus-within:shadow-[0_0_0_3px_color-mix(in_oklab,var(--accent)_16%,transparent)]">
          <Plus size={17} className="text-faint" />
          <input autoFocus={window.innerWidth > 640} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="¿Qué tienes en la cabeza?" className="flex-1 bg-transparent text-[15px] outline-none placeholder:text-faint" />
        </form>
        <p className="mt-2.5 px-1 text-[13px] text-muted">
          {cards.length === 0 ? (
            'Nada por clasificar.'
          ) : (
            <>
              <span className="font-semibold tabular-nums text-ink">{cards.length}</span> por clasificar
              {oldest > 0 && <> · la más antigua, de hace {oldest === 1 ? '1 día' : `${oldest} días`}</>}
            </>
          )}
        </p>
      </div>
      <div className="mt-2">
        {groups.map(([title, list]) => (
          <Block key={title} title={title} count={list.length}>
            <AnimatePresence initial={false}>
              {list.map((c) => (
                <motion.div key={c.id} layout="position" exit={{ opacity: 0, transform: 'translateX(40px)', transition: { duration: 0.2 } }}>
                  <CardRow card={c} onOpen={openCard} aside={<MoveButton card={c} />} />
                </motion.div>
              ))}
            </AnimatePresence>
          </Block>
        ))}
        {cards.length === 0 && (
          <Empty icon={Inbox} title="Bandeja vacía">
            Mente despejada. Usa {shortcut('K')} o el botón + para capturar algo al vuelo.
          </Empty>
        )}
      </div>
    </div>
  )
}

/* Clasificar: siempre a la vista en cada fila, no solo al pasar el ratón */
function MoveButton({ card }) {
  const pop = usePopover()
  const updateCard = useStore((s) => s.updateCard)
  return (
    <>
      <button
        onClick={pop.toggle}
        title="Mover a un proyecto"
        className={cx(
          'inline-flex h-7 items-center gap-1.5 rounded-lg border px-2 text-[12.5px] font-medium transition-colors',
          pop.open
            ? 'border-[color-mix(in_oklab,var(--accent)_40%,var(--line))] bg-accent-soft text-accent'
            : 'border-line bg-surface text-muted hover:border-[color-mix(in_oklab,var(--accent)_40%,var(--line))] hover:text-accent group-hover:text-ink',
        )}
      >
        <FolderInput size={14} />
        <span className="max-sm:hidden">Mover a…</span>
      </button>
      <Popover open={pop.open} anchor={pop.anchor} onClose={pop.close} width={240} align="end">
        <ProjectPicker
          value={null}
          onChange={(project_id) => {
            pop.close()
            if (project_id) updateCard(card.id, { project_id })
          }}
        />
      </Popover>
    </>
  )
}
