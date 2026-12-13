import { GripVertical, RotateCcw } from 'lucide-react'
import { useStore } from '../lib/store'
import { mergeOrder, useMenu } from '../lib/menu'
import { SortableList, SortableRow } from './Sortable'
import { Button, cx, SectionIcon, Toggle } from './ui'

/* Ajustes → Menú lateral: qué secciones salen y en qué orden (lib/menu.js).
   Se arrastra desde el asa; el interruptor la muestra u oculta. */
export function MenuSettings() {
  const menu = useMenu()
  const prefs = useStore((s) => s.user?.prefs?.nav)
  const updateMe = useStore((s) => s.updateMe)
  const save = (patch) => updateMe({ prefs: { nav: { order: prefs?.order || [], hidden: prefs?.hidden || [], ...patch } } })

  const reorder = (ids) => save({ order: mergeOrder(prefs, ids) })
  const toggle = (id, visible) => {
    const hidden = new Set(prefs?.hidden || [])
    visible ? hidden.delete(id) : hidden.add(id)
    save({ hidden: [...hidden] })
  }
  const custom = (prefs?.order?.length || 0) + (prefs?.hidden?.length || 0) > 0

  return (
    <div className="max-w-md">
      <div className="rounded-2xl border border-line bg-surface p-1.5 shadow-soft">
        <SortableList ids={menu.map((m) => m.id)} onReorder={reorder}>
          {() =>
            menu.map((m) => (
              <SortableRow key={m.id} id={m.id} className="group flex items-center gap-2.5 rounded-xl bg-surface py-1 pl-1 pr-2 data-[dragging]:shadow-float">
                {({ handleProps }) => (
                  <>
                    <span {...handleProps} className="grid h-9 w-5 shrink-0 cursor-grab place-items-center text-faint">
                      <GripVertical size={15} />
                    </span>
                    <SectionIcon section={m.id} size={26} className={cx('transition-opacity', m.hidden && 'opacity-40')} />
                    <span className={cx('flex-1 text-[14.5px]', m.hidden ? 'text-faint' : 'text-ink')}>{m.label}</span>
                    <Toggle checked={!m.hidden} onChange={(v) => toggle(m.id, v)} label={`Mostrar ${m.label}`} />
                  </>
                )}
              </SortableRow>
            ))
          }
        </SortableList>
      </div>
      {custom && (
        <Button variant="ghost" size="sm" className="mt-2" onClick={() => updateMe({ prefs: { nav: { order: [], hidden: [] } } })}>
          <RotateCcw size={14} /> Volver al orden de siempre
        </Button>
      )}
    </div>
  )
}
