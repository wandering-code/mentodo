import { colorHex } from '../lib/palette'
import { useMemo, useRef, useState } from 'react'
import { haptic } from '../lib/layers'
import {
  closestCorners, DndContext, DragOverlay, KeyboardSensor, MeasuringStrategy, MouseSensor, pointerWithin, TouchSensor,
  useDroppable, useSensor, useSensors,
} from '@dnd-kit/core'
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { AnimatePresence, motion } from 'motion/react'
import { ArrowDownUp, ChevronRight, Layers, MoreHorizontal, Plus } from 'lucide-react'
import { useStore } from '../lib/store'
import { between, groupLabels, sortCards } from '../lib/cards'
import { LABEL_COLORS } from '../lib/palette'
import { CardTile } from '../components/CardTile'
import { ColorPicker } from '../components/Pickers'
import { TemplateButton } from '../components/Templates'
import { SortEditor, sortSummary } from '../components/SortEditor'
import { cx, Divider, IconButton, MenuItem, Popover, Toggle, useIsMobile, usePopover } from '../components/ui'

// Botones de la cabecera: salen al pasar el ratón por la columna; en táctil, siempre
const COL_BTN = 'opacity-0 group-hover/col:opacity-100 focus-visible:opacity-100 max-sm:opacity-100 [@media(hover:none)]:opacity-100'

const NONE = 'none'

/* Tarjetas repetidas (p. ej. una tarea que se repite cada día): las que
   tienen el mismo título dentro de una columna se apilan en el sitio de la
   primera. Da igual mayúsculas y espacios de más. */
const titleKey = (c) => (c.title || '').trim().replace(/\s+/g, ' ').toLowerCase()

function stackItems(cards) {
  const byKey = {}
  for (const c of cards) {
    const k = titleKey(c)
    if (k) (byKey[k] ||= []).push(c)
  }
  const out = []
  for (const c of cards) {
    const k = titleKey(c)
    const same = k && byKey[k]
    if (!same || same.length < 2) out.push({ card: c })
    else if (same[0] === c) out.push({ key: k, cards: same })
  }
  return out
}

function SortableCard({ card, groupId, onOpen, disabled, stackCount, onStack }) {
  const { setNodeRef, attributes, listeners, transform, transition, isDragging } = useSortable({
    id: card.id,
    data: { type: 'card' },
    disabled,
  })
  return (
    <CardTile
      ref={setNodeRef}
      card={card}
      hideGroupId={groupId}
      onOpen={onOpen}
      dragging={isDragging}
      stackCount={stackCount}
      onStack={onStack}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      {...attributes}
      {...listeners}
    />
  )
}

function Column({ id, label, group, cards, onOpen, onAdd, project, collapsed, onToggle, stack, colSort, onColSort }) {
  const { setNodeRef, isOver } = useDroppable({ id: `col:${id}`, data: { type: 'column', col: id } })
  const [adding, setAdding] = useState(false)
  const [text, setText] = useState('')
  const menu = usePopover()
  const color = usePopover()
  const sortPop = usePopover()
  const s = useStore()
  const { updateLabel, deleteLabel } = useStore.getState()
  const inputRef = useRef(null)
  // Pilas abiertas en esta columna (por título); al recargar vuelven a apilarse
  const [open, setOpen] = useState(() => new Set())
  const flip = (k) => setOpen((prev) => {
    const next = new Set(prev)
    next.has(k) ? next.delete(k) : next.add(k)
    return next
  })
  const items = stack ? stackItems(cards) : cards.map((card) => ({ card }))
  // Solo se ordenan las tarjetas que se ven: de una pila cerrada, la de arriba
  const visible = items.flatMap((it) => (it.card ? [it.card.id] : open.has(it.key) ? it.cards.map((c) => c.id) : [it.cards[0].id]))

  const submit = async () => {
    const t = text.trim()
    if (!t) return setAdding(false)
    setText('')
    // Enter crea esta tarjeta y ya: no deja el campo abierto para otra
    setAdding(false)
    await onAdd(t, id)
  }

  const name = label ? label.name : `Sin ${group.name.toLowerCase()}`

  return (
    <div className="group/col flex w-[84vw] max-w-[300px] shrink-0 flex-col sm:w-[300px]">
      <div className="mb-2 flex h-8 items-center gap-2 px-1.5">
        <IconButton size="sm" label={collapsed ? `Desplegar «${name}»` : `Plegar «${name}»`} onClick={onToggle} className="-ml-1 -mr-1.5">
          <ChevronRight size={15} className="text-faint" style={{ transform: `rotate(${collapsed ? 0 : 90}deg)`, transition: 'transform .25s cubic-bezier(.32,.72,0,1)' }} />
        </IconButton>
        {/* Punto del color de la etiqueta, nombre y contador en pastilla */}
        {label ? (
          <span className="flex min-w-0 items-center gap-2">
            <span data-c={label.color} className="lbl-dot size-2.5 shrink-0 rounded-full" />
            <span className="truncate text-[13.5px] font-semibold tracking-[-0.005em]">{label.name}</span>
          </span>
        ) : (
          <span className="flex min-w-0 items-center gap-2">
            <span className="size-2.5 shrink-0 rounded-full border-[1.5px] border-dashed border-[var(--faint)]" />
            <span className="truncate text-[13.5px] font-semibold tracking-[-0.005em] text-muted">Sin {group.name.toLowerCase()}</span>
          </span>
        )}
        <span className="grid h-5 min-w-5 place-items-center rounded-full bg-[color-mix(in_oklab,var(--ink)_7%,transparent)] px-1.5 text-[11.5px] font-semibold tabular-nums text-muted">{cards.length}</span>
        {colSort && (
          // Orden propio de esta columna: discreto, y al tocarlo se cambia
          <button
            onClick={sortPop.toggle}
            title={`Orden de la columna: ${colSort.length ? sortSummary(s, project, colSort) : 'manual'}`}
            className="flex size-6 items-center justify-center rounded-md text-faint transition-colors hover:bg-hover hover:text-muted"
          >
            <ArrowDownUp size={13} />
          </button>
        )}
        <span className="flex-1" />
        <TemplateButton projectId={project.id} labelIds={id === NONE ? [] : [Number(id)]} className={COL_BTN} />
        <IconButton size="sm" label="Añadir tarjeta" onClick={() => setAdding(true)} className={COL_BTN}>
          <Plus size={15} />
        </IconButton>
        <IconButton size="sm" label="Opciones de columna" onClick={label ? menu.toggle : sortPop.toggle} className={COL_BTN}>
          <MoreHorizontal size={15} />
        </IconButton>
      </div>
      {collapsed ? (
        // Plegada: solo se ocultan las tarjetas; la franja sigue aceptando
        // tarjetas soltadas encima
        <button
          ref={setNodeRef}
          onClick={onToggle}
          className={cx(
            'entra flex h-11 items-center justify-center rounded-2xl text-[13px] text-faint transition-colors duration-200',
            isOver ? 'bg-accent-soft text-accent' : 'bg-[color-mix(in_oklab,var(--sunken)_70%,transparent)] hover:bg-sunken hover:text-muted',
          )}
          style={{ '--entra-dura': '200ms' }}
        >
          {cards.length === 0 ? 'Sin tarjetas' : cards.length === 1 ? '1 tarjeta' : `${cards.length} tarjetas`}
        </button>
      ) : (
      <div
        ref={setNodeRef}
        className={cx(
          'entra flex min-h-24 flex-1 flex-col gap-2 rounded-2xl p-1.5 transition-colors duration-200',
          isOver ? 'bg-accent-soft' : !label && 'border border-dashed border-line bg-[color-mix(in_oklab,var(--sunken)_45%,transparent)]',
        )}
        // Cada columna, con un fondo muy suave del color de su etiqueta
        style={!isOver && label ? { background: `color-mix(in oklab, ${colorHex(label.color)} 8%, var(--bg))`, boxShadow: `inset 0 0 0 1px color-mix(in oklab, ${colorHex(label.color)} 10%, transparent)` } : undefined}
      >
        <SortableContext items={visible} strategy={verticalListSortingStrategy}>
          {items.map((it) =>
            it.card ? (
              <SortableCard key={it.card.id} card={it.card} groupId={group.id} onOpen={onOpen} />
            ) : open.has(it.key) ? (
              <div key={`stack:${it.key}`} className="flex flex-col gap-2 rounded-[14px] bg-[color-mix(in_oklab,var(--ink)_4%,transparent)] p-1">
                <button
                  onClick={() => flip(it.key)}
                  className="flex h-7 items-center gap-1.5 rounded-lg px-2 text-left text-[12.5px] text-muted transition-colors hover:bg-hover hover:text-ink"
                >
                  <Layers size={13} />
                  <span className="min-w-0 flex-1 truncate">{it.cards.length} iguales</span>
                  <span className="text-faint">Apilar</span>
                </button>
                {it.cards.map((c) => (
                  <SortableCard key={c.id} card={c} groupId={group.id} onOpen={onOpen} />
                ))}
              </div>
            ) : (
              // Cerrada: la de arriba, con las demás asomando por debajo
              <div key={`stack:${it.key}`} className="relative pb-[9px]">
                <span aria-hidden className="absolute inset-x-3.5 bottom-0 top-3 rounded-xl border border-line bg-[color-mix(in_oklab,var(--surface)_70%,var(--sunken))] shadow-[0_1px_1.5px_rgb(0_0_0/0.04)]" />
                <span aria-hidden className="absolute inset-x-[7px] bottom-[4.5px] top-2 rounded-xl border border-line bg-surface shadow-[0_1px_1.5px_rgb(0_0_0/0.04)]" />
                <SortableCard card={it.cards[0]} groupId={group.id} onOpen={onOpen} stackCount={it.cards.length} onStack={() => flip(it.key)} />
              </div>
            ),
          )}
        </SortableContext>
        <AnimatePresence initial={false}>
          {adding ? (
            <motion.div key="add" initial={{ opacity: 0, transform: 'translateY(-4px)' }} animate={{ opacity: 1, transform: 'translateY(0px)' }} exit={{ opacity: 0 }} className="rounded-xl border border-line bg-surface p-2 shadow-soft">
              <textarea
                ref={inputRef}
                autoFocus
                rows={2}
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault()
                    submit()
                  }
                  if (e.key === 'Escape') setAdding(false)
                }}
                onBlur={() => !text.trim() && setAdding(false)}
                placeholder="Título de la tarjeta…"
                className="w-full resize-none bg-transparent text-[14px] outline-none placeholder:text-faint"
              />
            </motion.div>
          ) : (
            <motion.button
              key="btn"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              onClick={() => setAdding(true)}
              className="flex h-9 items-center gap-2 rounded-xl px-2.5 text-[13.5px] text-faint transition-colors hover:bg-hover hover:text-muted"
            >
              <Plus size={15} /> Nueva
            </motion.button>
          )}
        </AnimatePresence>
      </div>
      )}
      <Popover open={sortPop.open} anchor={sortPop.anchor} onClose={sortPop.close} width={300}>
        <SortEditor project={project} sorts={colSort} onChange={onColSort} inherit skipGroup={group.id} />
      </Popover>
      {label && (
        <>
          <Popover open={menu.open} anchor={menu.anchor} onClose={menu.close} width={230}>
            <div className="px-1 pb-1">
              <input
                defaultValue={label.name}
                onBlur={(e) => e.target.value.trim() && e.target.value !== label.name && updateLabel(label.id, { name: e.target.value.trim() })}
                onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                className="h-9 w-full rounded-lg bg-sunken px-2.5 text-[14px] outline-none"
              />
            </div>
            <MenuItem
              onClick={() => {
                const a = menu.anchor
                menu.close()
                color.openAt(a)
              }}
              right={<span data-c={label.color} className="lbl-dot size-3 rounded-full" />}
            >
              Color
            </MenuItem>
            <MenuItem
              onClick={() => {
                const a = menu.anchor
                menu.close()
                sortPop.openAt(a)
              }}
              right={<span className="max-w-[110px] truncate text-[12.5px] text-faint">{colSort ? (colSort.length ? sortSummary(s, project, colSort) : 'Manual') : 'Como el tablero'}</span>}
            >
              Ordenar
            </MenuItem>
            {group.is_status && (
              <div className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-[14px]">
                <span className="flex-1">Significa terminado</span>
                <Toggle checked={label.marks_done} onChange={(v) => updateLabel(label.id, { marks_done: v })} />
              </div>
            )}
            <Divider />
            <MenuItem
              danger
              onClick={() => {
                menu.close()
                if (confirm(`¿Borrar la etiqueta «${label.name}»? Las tarjetas se quedan, sin ella.`)) deleteLabel(label.id)
              }}
            >
              Borrar etiqueta
            </MenuItem>
          </Popover>
          <Popover open={color.open} anchor={color.anchor} onClose={color.close} width={200}>
            <ColorPicker
              value={label.color}
              onChange={(c) => {
                updateLabel(label.id, { color: c })
                color.close()
              }}
            />
          </Popover>
        </>
      )}
    </div>
  )
}

export function BoardView({ project, view, cards, onOpen }) {
  const s = useStore()
  const groupId = view.config.group_by
  const group = s.groups[groupId]
  const labels = useMemo(() => (group ? groupLabels(s, group.id) : []), [s.labels, group]) // eslint-disable-line react-hooks/exhaustive-deps
  // Orden propio de cada columna (si lo tiene); si no, el general de la vista.
  // [] = manual en esa columna aunque el tablero esté ordenado
  const colSorts = view.config.col_sort || {}
  const sortOf = (col) => colSorts[col] ?? view.config.sort ?? []
  const setColSort = (col, v) => {
    const cur = useStore.getState().views[view.id]?.config || view.config
    const next = { ...(cur.col_sort || {}) }
    if (v === undefined) delete next[col]
    else next[col] = v
    s.updateView(view.id, { config: { ...cur, col_sort: next } })
  }
  // Columnas plegadas: se guardan en la vista (se mantienen y se sincronizan)
  const collapsed = (view.config.collapsed || []).map(String)
  const toggleCollapsed = (col) => {
    const key = String(col)
    const cur = (useStore.getState().views[view.id]?.config || view.config)
    const list = (cur.collapsed || []).map(String)
    s.updateView(view.id, { config: { ...cur, collapsed: list.includes(key) ? list.filter((k) => k !== key) : [...list, key] } })
  }
  const [active, setActive] = useState(null)
  // Columnas "en vivo" mientras se arrastra: { colId: [cardIds] }
  const [live, setLive] = useState(null)

  const columns = useMemo(() => {
    if (!group) return {}
    const cols = { [NONE]: [] }
    for (const l of labels) cols[l.id] = []
    const byCol = { [NONE]: [] }
    for (const l of labels) byCol[l.id] = []
    for (const c of cards) {
      const mine = c.label_ids.filter((id) => s.labels[id]?.group_id === group.id)
      if (!mine.length) byCol[NONE].push(c)
      for (const id of mine) byCol[id]?.push(c)
    }
    for (const k of Object.keys(byCol)) cols[k] = sortCards(byCol[k], sortOf(k), s).map((c) => c.id)
    return cols
  }, [cards, labels, group, view.config.sort, view.config.col_sort, s.labels]) // eslint-disable-line react-hooks/exhaustive-deps

  // Ratón y dedo por separado. Con un sensor de puntero genérico, el dedo
  // también arrancaba el arrastre al moverse 6px: se comía el scroll del
  // tablero y competía con "mantener pulsado". En táctil solo se coge una
  // tarjeta manteniéndola pulsada; deslizar sigue siendo hacer scroll.
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const lastDrop = useRef(0)
  const boardRef = useRef(null)
  const dragDx = useRef(0)
  const phone = useIsMobile()

  if (!group) {
    return <div className="px-6 py-16 text-center text-sm text-muted">Elige por qué grupo de etiquetas agrupar este tablero (arriba, en «Agrupar»).</div>
  }

  const cols = live || columns
  const findCol = (id) => {
    if (typeof id === 'string' && (id.startsWith('col:') || id.startsWith('dock:'))) return id.slice(id.indexOf(':') + 1)
    return Object.keys(cols).find((k) => cols[k].includes(id))
  }

  const onDragStart = ({ active }) => {
    dragDx.current = 0
    haptic(10)
    setActive(active.id)
    setLive(columns)
  }

  const onDragOver = ({ active, over }) => {
    // Sobre el muelle no se recoloca nada en el tablero: se decide al soltar
    if (!over || String(over.id).startsWith('dock:')) return
    const from = findCol(active.id)
    const to = findCol(over.id)
    if (!from || !to || from === to) return
    setLive((prev) => {
      const p = prev || columns
      const target = p[to].filter((x) => x !== active.id)
      const overIdx = target.indexOf(over.id)
      const idx = overIdx >= 0 ? overIdx : target.length
      target.splice(idx, 0, active.id)
      return { ...p, [from]: p[from].filter((x) => x !== active.id), [to]: target }
    })
  }

  // Al soltar se usa exactamente lo que se está viendo: la copia en vivo de
  // las columnas (live), no el orden de antes de arrastrar. Antes se
  // mezclaban los dos y, tras pasar por otra columna y volver, la tarjeta
  // acababa en otro sitio (o el movimiento se perdía al soltar sobre su hueco).
  const onDragEnd = ({ active, over }) => {
    const p = live || columns
    lastDrop.current = performance.now()
    setActive(null)
    setLive(null)
    if (!over) return
    const card = s.cards[active.id]
    if (!card) return
    const origin = Object.keys(columns).find((k) => columns[k].includes(active.id))
    let col = Object.keys(p).find((k) => p[k].includes(active.id)) || origin
    let list = [...(p[col] || [])]
    const overId = String(over.id)
    const overCol = findCol(over.id)
    if (overId.startsWith('dock:') && overCol && overCol !== col) {
      // Soltada en el muelle: al final de esa columna
      col = overCol
      list = [...(p[col] || []).filter((x) => x !== active.id), active.id]
    } else if (overCol === col && !overId.startsWith('col:') && !overId.startsWith('dock:')) {
      // Sobre otra tarjeta de la misma columna: ocupa su sitio
      const from = list.indexOf(active.id)
      const to = list.indexOf(over.id)
      if (from >= 0 && to >= 0) list = arrayMove(list, from, to)
    }
    if (!list.includes(active.id)) return
    const unchanged = origin === col && list.join() === (columns[col] || []).join()
    if (unchanged) return
    const idx = list.indexOf(active.id)
    const body = {}
    // Solo se guarda la posición si la columna de destino va en orden manual
    if (!sortOf(col).length) {
      const prev = s.cards[list[idx - 1]]?.position
      const next = s.cards[list[idx + 1]]?.position
      body.position = between(prev, next)
    }
    if (origin !== col) {
      let ids = card.label_ids.filter((id) => (group.multi ? String(id) !== origin : s.labels[id]?.group_id !== group.id))
      if (col !== NONE) ids = [...ids, Number(col)]
      body.label_ids = ids
    }
    if (Object.keys(body).length) s.updateCard(card.id, body)
  }

  const add = async (title, col) => {
    // Al final de la columna en orden manual (la de más posición, aunque
    // la columna se vea ordenada por otra cosa)
    const pos = (columns[col] || []).map((id) => s.cards[id]?.position).filter((x) => x != null)
    await s.createCard({
      project_id: project.id,
      title,
      label_ids: col === NONE ? [] : [Number(col)],
      position: pos.length ? Math.max(...pos) + 1 : 0,
    })
  }

  // «Sin …» solo si ya tiene tarjetas. Antes también aparecía al empezar a
  // arrastrar, y esa columna nueva al principio hacía que el navegador
  // corrigiera el scroll (+1 columna) y, al soltar y desaparecer, el tablero
  // saltaba de lado aunque solo se hubiera reordenado en vertical
  const order = [...(columns[NONE]?.length ? [NONE] : []), ...labels.map((l) => String(l.id))]
  const activeCard = active ? s.cards[active] : null

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={(args) => {
        const p = pointerWithin(args)
        const dock = p.filter((c) => String(c.id).startsWith('dock:'))
        if (dock.length) return dock
        return p.length ? p : closestCorners(args)
      }}
      // Desplazamiento automático suave y solo pegado al borde. Y de lado
      // SOLO si la tarjeta se ha movido de verdad en horizontal: al reordenar
      // dentro de una columna cerca del borde, el tablero se desplazaba solo y
      // al soltar el imán de columnas lo encajaba de lado
      autoScroll={{
        threshold: { x: 0.08, y: 0.12 },
        acceleration: 4,
        canScroll: (el) => el !== boardRef.current || Math.abs(dragDx.current) > 60,
      }}
      onDragMove={({ delta }) => (dragDx.current = delta.x)}
      measuring={{ droppable: { strategy: MeasuringStrategy.Always } }}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDragEnd={onDragEnd}
      onDragCancel={() => (setActive(null), setLive(null))}
    >
      <div
        ref={boardRef}
        className={cx(
          'flex min-h-[60vh] flex-1 items-start gap-3 overflow-x-auto overscroll-x-contain px-4 pb-10 pt-1 sm:px-8 max-sm:scroll-px-4 max-sm:[&>*]:snap-start',
          // El imán de columnas se apaga mientras se arrastra: peleaba con el
          // desplazamiento automático hacia la columna de destino
          !active && 'max-sm:snap-x max-sm:snap-mandatory',
        )}
      >
        {order.map((col) => (
          <Column
            key={col}
            id={col}
            group={group}
            label={col === NONE ? null : s.labels[col]}
            cards={(cols[col] || []).map((id) => s.cards[id]).filter(Boolean)}
            onOpen={(c) => performance.now() - lastDrop.current > 350 && onOpen(c)}
            onAdd={add}
            project={project}
            colSort={colSorts[col]}
            onColSort={(v) => setColSort(col, v)}
            collapsed={collapsed.includes(String(col))}
            onToggle={() => toggleCollapsed(col)}
            stack={view.config.stack !== false}
          />
        ))}
        <NewColumn group={group} count={labels.length} />
      </div>
      {phone && active && <Dock columns={order} group={group} labels={s.labels} />}
      <DragOverlay dropAnimation={{ duration: 240, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' }}>
        {activeCard ? <CardTile card={activeCard} hideGroupId={group.id} overlay /> : null}
      </DragOverlay>
    </DndContext>
  )
}

function NewColumn({ group, count }) {
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState('')
  const createLabel = useStore((s) => s.createLabel)
  const submit = async () => {
    if (name.trim()) await createLabel({ group_id: group.id, name: name.trim(), color: LABEL_COLORS[(count + 3) % LABEL_COLORS.length].id })
    setName('')
    setEditing(false)
  }
  return (
    <div className="w-[260px] shrink-0 pt-0.5">
      {editing ? (
        <input
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={submit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') submit()
            if (e.key === 'Escape') setEditing(false)
          }}
          placeholder="Nombre de la etiqueta"
          className="h-8 w-full rounded-lg border border-line bg-surface px-2.5 text-[13.5px] outline-none"
        />
      ) : (
        <button onClick={() => setEditing(true)} className="flex h-8 items-center gap-2 rounded-lg px-2 text-[13.5px] text-faint transition-colors hover:bg-hover hover:text-muted">
          <Plus size={15} /> Nueva columna
        </button>
      )}
    </div>
  )
}

/* Muelle de columnas (móvil): al coger una tarjeta aparece abajo una tira con
   todas las columnas, y soltarla encima la mueve ahí sin tener que desplazar
   el tablero con la tarjeta en el dedo. */
function Dock({ columns, group, labels }) {
  return (
    <div
      className="entra fixed inset-x-0 bottom-0 z-[45] border-t border-line bg-[color-mix(in_oklab,var(--surface)_92%,transparent)] px-3 pb-[max(12px,env(safe-area-inset-bottom))] pt-2.5 shadow-float backdrop-blur-xl"
      style={{ '--entra-desde': 'translateY(100%)', '--entra-dura': '260ms' }}
    >
      <div className="mb-2 text-center text-[11.5px] font-medium uppercase tracking-wide text-faint">Suelta para mover a…</div>
      <div className="-mx-3 flex gap-2 overflow-x-auto touch-pan-x overflow-y-hidden overscroll-x-contain px-3 [scrollbar-width:none]">
        {columns.filter((c) => c !== NONE).map((col) => (
          <DockTarget key={col} col={col} label={col === NONE ? null : labels[col]} group={group} />
        ))}
      </div>
    </div>
  )
}

function DockTarget({ col, label, group }) {
  const { setNodeRef, isOver } = useDroppable({ id: `dock:${col}` })
  return (
    <div
      ref={setNodeRef}
      data-c={label?.color || 'gris'}
      className={cx(
        'lbl flex h-12 min-w-[30%] flex-1 shrink-0 items-center justify-center whitespace-nowrap rounded-xl px-4 text-[14px] font-medium transition-transform duration-150',
        isOver && 'scale-[1.06] ring-2 ring-[var(--accent)]',
      )}
    >
      {label ? label.name : `Sin ${group.name.toLowerCase()}`}
    </div>
  )
}
