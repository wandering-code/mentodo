import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { ArrowLeft, Check, ChevronDown, Copy, GripVertical, Plus, X } from 'lucide-react'
import { toast } from 'sonner'
import { useStore } from '../lib/store'
import { api, del, get, post } from '../lib/api'
import { hoursOn } from '../lib/hours'
import { vacationsOn } from '../lib/vacations'
import { ACCENTS } from '../lib/palette'
import {
  CATALOG, MAX_BLOCKS, MAX_WIDGETS, REPEATABLE, SOURCES, WIDGET_ACCENTS,
  blockName, loaderScript, optionsSummary, styleOf, toConfig,
} from '../lib/widget'
import { SortableList, SortableRow } from '../components/Sortable'
import { WidgetPreview } from '../components/WidgetPreview'
import { Button, Collapse, cx, Input, Modal, Toggle, SectionIcon } from '../components/ui'
import { PageHeader } from '../components/PageHeader'
import { SECTIONS } from '../lib/sections'
import { ProjectLabel } from '../components/Icons'

/* Ajustes → Widgets de iOS. Uno o varios widgets para la pantalla de inicio
   (y la de bloqueo) del iPhone, hechos con Scriptable: aquí se crea la clave,
   se copia el script y se elige qué sale y cómo se ve. Mismo esquema que en
   Gastoenteritis. */

let seq = 0
const uid = () => `b${++seq}`
const toDraft = (w) => ({ ...w, key: w.id ?? uid(), blocks: w.blocks.map((b) => ({ ...b, uid: uid() })) })
const timeAgo = (iso) => {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000)
  if (m < 1) return 'ahora mismo'
  if (m < 60) return `hace ${m} min`
  if (m < 1440) return `hace ${Math.round(m / 60)} h`
  return `hace ${Math.round(m / 1440)} días`
}

/* Selector de opciones en pastilla, como el de tema en Ajustes */
function Segmented({ value, onChange, options, label }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex max-w-full flex-wrap gap-1 rounded-xl bg-sunken p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cx(
            'h-9 rounded-lg px-3 text-[13px] font-medium transition-[background-color,color,box-shadow] duration-200 sm:h-8',
            value === o.value ? 'bg-surface text-ink shadow-soft' : 'text-muted hover:text-ink',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

function Row({ title, help, children }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[12.5px] text-muted">
        {title}
        {help && <span className="text-faint"> · {help}</span>}
      </span>
      {children}
    </div>
  )
}

function CopyBlock({ value }) {
  const [state, setState] = useState(null)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value)
      setState('ok')
    } catch {
      setState('error')
    }
    setTimeout(() => setState(null), 2500)
  }
  return (
    <div className="relative rounded-xl border border-line bg-sunken">
      <pre className="max-h-56 select-all overflow-auto p-3 pr-24 text-[11px] leading-relaxed text-ink">{value}</pre>
      <Button variant={state === 'ok' ? 'soft' : 'primary'} size="sm" onClick={copy} className="absolute right-2 top-2">
        {state === 'ok' ? <Check size={14} /> : <Copy size={14} />}
        {state === 'ok' ? 'Copiado' : state === 'error' ? 'No se pudo' : 'Copiar'}
      </Button>
      {state === 'error' && <p className="px-3 pb-2 text-[12px] text-danger">Tu navegador no deja copiar aquí: toca el texto para seleccionarlo entero y copia.</p>}
    </div>
  )
}

/* Proyectos elegidos (0 = la bandeja). Ninguno = todos. */
function ProjectPicker({ value, onChange, withInbox }) {
  const projects = useStore((s) => s.projects)
  const list = Object.values(projects).filter((p) => !p.archived).sort((a, b) => a.position - b.position)
  const sel = value || []
  const toggle = (id) => onChange(sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id])
  const chip = (id, text, on) => (
    <button
      key={id}
      type="button"
      onClick={() => toggle(id)}
      className={cx('h-8 max-w-full truncate rounded-full border px-3 text-[12.5px] transition-colors', on ? 'border-accent bg-accent-soft font-medium text-accent' : 'border-line text-muted hover:text-ink')}
    >
      {text}
    </button>
  )
  return (
    <div className="flex flex-wrap gap-1.5">
      <button type="button" onClick={() => onChange(null)} className={cx('h-8 rounded-full border px-3 text-[12.5px] transition-colors', !sel.length ? 'border-accent bg-accent-soft font-medium text-accent' : 'border-line text-muted hover:text-ink')}>
        Todos
      </button>
      {withInbox && chip(0, <ProjectLabel project={null} size={13} />, sel.includes(0))}
      {list.map((p) => chip(p.id, <ProjectLabel project={p} size={13} />, sel.includes(p.id)))}
    </div>
  )
}

/* Opciones de un bloque (se despliegan bajo él) */
function BlockOptions({ block: b, onChange }) {
  const counts = [3, 4, 5, 6, 8, 10]
  return (
    <div className="mt-2 flex flex-col gap-3 rounded-xl border border-line bg-bg p-3">
      <Row title="Título" help="vacío: el de serie">
        <Input value={b.title || ''} maxLength={30} placeholder="El de serie" onChange={(e) => onChange({ title: e.target.value })} />
      </Row>
      {b.type === 'tasks' && (
        <>
          <Row title="Qué tareas">
            <select value={b.source} onChange={(e) => onChange({ source: e.target.value })} className="h-10 rounded-lg border border-line bg-surface px-2 text-[14px] sm:h-9">
              {SOURCES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <span className="text-[12px] text-faint">{SOURCES.find((s) => s.id === b.source)?.help}</span>
          </Row>
          <Row title="Cómo se ve">
            <Segmented label="Cómo se ve" value={b.display || 'list'} onChange={(display) => onChange({ display })} options={[{ value: 'list', label: 'Lista' }, { value: 'total', label: 'Solo la cifra' }]} />
          </Row>
        </>
      )}
      {b.type === 'hours' && (
        <Row title="Cifra grande">
          <Segmented label="Cifra grande" value={b.metric || 'exit'} onChange={(metric) => onChange({ metric })} options={[{ value: 'exit', label: 'Hora de salida' }, { value: 'pending', label: 'Sin imputar' }, { value: 'worked', label: 'Trabajado' }]} />
        </Row>
      )}
      {['tasks', 'today', 'projects'].includes(b.type) && (
        <Row title="Proyectos" help="ninguno marcado: todos">
          <ProjectPicker value={b.projects} withInbox={b.type !== 'projects'} onChange={(projects) => onChange({ projects: projects?.length ? projects : null })} />
        </Row>
      )}
      {(b.type === 'projects' || b.type === 'away' || (b.type === 'tasks' && b.display !== 'total')) && (
        <Row title="Filas como mucho" help="las que quepan, hasta este número">
          <Segmented label="Filas como mucho" value={b.count || 0} onChange={(v) => onChange({ count: v || null })} options={[{ value: 0, label: 'Auto' }, ...counts.map((n) => ({ value: n, label: String(n) }))]} />
        </Row>
      )}
    </div>
  )
}

const SIZE_OPTIONS = [
  { value: 'off', label: 'Oculto' },
  { value: 's', label: 'S' },
  { value: 'm', label: 'M' },
  { value: 'l', label: 'L' },
  { value: 'xl', label: 'XL' },
]

/* Número del paso en su circulito, en el color de la sección */
function StepNum({ n }) {
  return (
    <span data-c={SECTIONS.widgets.color} className="sec grid size-7 shrink-0 place-items-center rounded-full text-[13px] font-semibold tabular-nums">
      {n}
    </span>
  )
}

export function WidgetsPage() {
  const s = useStore()
  const user = s.user
  const [tokens, setTokens] = useState(null)
  const [saved, setSaved] = useState(null) // lo guardado en el servidor
  const [drafts, setDrafts] = useState(null)
  const [current, setCurrent] = useState(0)
  const [family, setFamily] = useState('medium')
  const [fresh, setFresh] = useState(null)
  const [openBlock, setOpenBlock] = useState(null)
  const [revoking, setRevoking] = useState(null)
  const [removing, setRemoving] = useState(null)
  const [preview, setPreview] = useState({ data: null, error: null, loading: false })
  const [saving, setSaving] = useState(false)
  const [justSaved, setJustSaved] = useState(false)
  const [loadError, setLoadError] = useState(null)
  const [, force] = useState(0)

  useEffect(() => {
    get('/widget/tokens').then(setTokens).catch((e) => setLoadError(e.message))
    get('/widget/config')
      .then((c) => {
        setSaved(c.widgets)
        setDrafts(c.widgets.map(toDraft))
      })
      .catch((e) => setLoadError(e.message))
  }, [])

  // El tema de la app puede cambiar con la página abierta (vista previa en «automático»)
  useEffect(() => {
    const mo = new MutationObserver(() => force((n) => n + 1))
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => mo.disconnect()
  }, [])

  const list = drafts ?? []
  const w = list[Math.min(current, list.length - 1)]
  const dirty = !!saved && !!drafts && JSON.stringify(drafts.map(toConfig)) !== JSON.stringify(saved.map(toConfig))
  const invalid = list.some((d) => !d.name.trim() || !d.blocks.length || d.blocks.some((b) => b.type === 'project' && !b.project_id))
  const duplicate = new Set(list.map((d) => d.name.trim().toLowerCase())).size !== list.length

  // Vista previa de lo que se está editando, sin guardar (con un respiro al teclear)
  const draftJson = useMemo(() => (w ? JSON.stringify(toConfig(w)) : null), [w])
  useEffect(() => {
    if (!draftJson) return
    const body = JSON.parse(draftJson)
    body.name = body.name || 'Widget'
    body.blocks = body.blocks.filter((b) => b.type !== 'project' || b.project_id)
    if (!body.blocks.length) return
    let gone = false
    setPreview((p) => ({ ...p, loading: true }))
    const t = setTimeout(() => {
      post('/widget/preview', body)
        .then((data) => !gone && setPreview({ data, error: null, loading: false }))
        .catch((e) => !gone && setPreview((p) => ({ ...p, error: e.message, loading: false })))
    }, 300)
    return () => {
      gone = true
      clearTimeout(t)
    }
  }, [draftJson])

  const update = (fn) => setDrafts((old) => old.map((d, i) => (i === current ? fn(d) : d)))
  const setBlock = (id, patch) => update((d) => ({ ...d, blocks: d.blocks.map((x) => (x.uid === id ? { ...x, ...patch } : x)) }))
  const setStyle = (patch) => update((d) => ({ ...d, ...patch }))

  const addBlock = (item) => {
    const firstProject = Object.values(s.projects).filter((p) => !p.archived).sort((a, b) => a.position - b.position)[0]
    const b = { ...item.block, uid: uid(), ...(item.block.type === 'project' ? { project_id: firstProject?.id ?? null } : {}) }
    update((d) => ({ ...d, blocks: [...d.blocks, b] }))
  }
  const addWidget = () => {
    setDrafts((old) => [...old, { key: uid(), id: null, name: `Widget ${old.length + 1}`, blocks: [{ uid: uid(), type: 'today' }] }])
    setCurrent(list.length)
  }

  const createKey = async () => {
    try {
      const t = await post('/widget/tokens', { name: 'Widget iPhone' })
      setFresh(t.token)
      setTokens((old) => [t, ...(old || [])])
    } catch (e) {
      toast.error(e.message)
    }
  }
  const revokeKey = async (t) => {
    try {
      await del(`/widget/tokens/${t.id}`)
      setTokens((old) => old.filter((x) => x.id !== t.id))
      setRevoking(null)
      toast('Clave revocada')
    } catch (e) {
      toast.error(e.message)
    }
  }
  const save = async () => {
    setSaving(true)
    try {
      const r = await api('/widget/config', { method: 'PUT', body: { widgets: list.map(toConfig) } })
      setSaved(r.widgets)
      // Conserva qué widget estaba abierto; los nuevos reciben su id del servidor
      setDrafts((old) => r.widgets.map((x, i) => ({ ...toDraft(x), key: old?.[i]?.key ?? x.id ?? uid() })))
      setJustSaved(true)
      setTimeout(() => setJustSaved(false), 9000)
    } catch (e) {
      toast.error(e.message)
    }
    setSaving(false)
  }

  const available = CATALOG.filter(
    (c) =>
      (!c.module || (c.module === 'hours' ? hoursOn(user) : vacationsOn(user))) &&
      (REPEATABLE.has(c.block.type) || !w?.blocks.some((x) => x.type === c.block.type)) &&
      (c.block.type !== 'project' || Object.values(s.projects).some((p) => !p.archived)),
  )
  const style = styleOf(w)
  const projectsById = s.projects
  const activeProjects = Object.values(s.projects).filter((p) => !p.archived).sort((a, b) => a.position - b.position)
  const appAccentName = ACCENTS.find((a) => a.id === user.accent)?.name || 'el de la app'

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-24 pt-6 sm:px-8 lg:pt-12">
      <PageHeader
        section="widgets"
        title="Widgets de iOS"
        before={
          <Link to="/ajustes" className="mb-1 inline-flex h-9 items-center gap-1 rounded-lg pr-2 text-[13.5px] text-muted hover:text-ink">
            <ArrowLeft size={16} /> Ajustes
          </Link>
        }
        subtitle="Lo tuyo en la pantalla de inicio y de bloqueo del iPhone, sin abrir Mentodo: tareas de hoy, atrasadas, proyectos, parte de horas, vacaciones… Tú eliges qué sale y cómo se ve."
      />
      {loadError && <p className="mt-4 text-[13.5px] text-danger">{loadError}</p>}

      {/* 1. Clave y script */}
      <section className="mt-8 rounded-2xl border border-line bg-surface p-4 shadow-soft sm:p-5">
        <h2 className="flex items-center gap-2.5 text-[16px] font-semibold">
          <StepNum n={1} /> Clave y script
        </h2>
        <p className="mt-1 max-w-2xl text-[13.5px] text-muted">
          Necesitas <strong className="font-semibold text-ink">Scriptable</strong> (gratis en la App Store): es la app que dibuja el widget, porque iOS solo deja poner widgets a las apps y Mentodo es una web. La clave solo sirve para leer lo que sale en el widget: no puede crear, cambiar ni borrar nada.
        </p>
        <div className="mt-4">
          {fresh ? (
            <div className="flex flex-col gap-2">
              <CopyBlock value={loaderScript(window.location.origin, fresh)} />
              <p className="text-[12.5px] text-faint">Lleva tu clave dentro y solo se ve esta vez: no lo compartas. Si lo pierdes, crea otra clave.</p>
            </div>
          ) : (
            <Button variant="primary" onClick={createKey}>
              <Plus size={15} /> Crear clave y script
            </Button>
          )}
        </div>
        {tokens?.length > 0 && (
          <ul className="mt-4 divide-y divide-line border-t border-line">
            {tokens.map((t) => (
              <li key={t.id} className="flex min-h-14 items-center gap-3 py-2">
                <span className="min-w-0 flex-1">
                  <span className="block text-[14px] font-medium">{t.name}</span>
                  <span className="block text-[12.5px] text-muted">
                    <code>{t.prefix}…</code> · {t.last_used_at ? `usada ${timeAgo(t.last_used_at)}` : 'sin usar todavía'}
                  </span>
                </span>
                <Button variant="danger" size="sm" onClick={() => setRevoking(t)}>
                  Revocar
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* 2. Qué se ve */}
      <section className="mt-6 rounded-2xl border border-line bg-surface p-4 shadow-soft sm:p-5">
        <h2 className="flex items-center gap-2.5 text-[16px] font-semibold">
          <StepNum n={2} /> Qué se ve
        </h2>
        <p className="mt-1 max-w-2xl text-[13.5px] text-muted">
          Los bloques salen en este orden hasta llenar el widget: en el pequeño cabe uno, en el mediano dos datos o una lista corta, en el grande casi todo.
        </p>

        {w && (
          <>
            <div className="-mx-1 mt-4 flex gap-2 overflow-x-auto px-1 pb-1">
              {list.map((d, i) => (
                <button
                  key={d.key}
                  type="button"
                  onClick={() => (setCurrent(i), setOpenBlock(null))}
                  className={cx(
                    'h-8 shrink-0 rounded-full px-3.5 text-[13px] transition-[background-color,color,box-shadow]',
                    i === current ? 'bg-surface font-semibold text-ink shadow-[0_1px_2px_rgb(0_0_0/0.08),0_0_0_1px_var(--line)]' : 'bg-[color-mix(in_oklab,var(--ink)_5%,transparent)] text-muted hover:text-ink',
                  )}
                >
                  {d.name.trim() || 'Sin nombre'}
                </button>
              ))}
              {list.length < MAX_WIDGETS && (
                <button type="button" onClick={addWidget} className="h-8 shrink-0 rounded-full border border-dashed border-line px-3.5 text-[13px] font-medium text-muted transition-colors hover:text-ink">
                  + Otro widget
                </button>
              )}
            </div>

            <div className="mt-5 grid gap-6 lg:grid-cols-[minmax(0,1fr)_auto]">
              <div className="flex min-w-0 flex-col gap-6">
                <Row title="Nombre" help={list.length > 1 ? 'es lo que se escribe en «Parameter» en el iPhone' : null}>
                  <Input value={w.name} maxLength={30} onChange={(e) => update((d) => ({ ...d, name: e.target.value }))} />
                </Row>

                <div className="flex flex-col gap-2">
                  <span className="text-[13.5px] font-medium">Bloques</span>
                  <SortableList ids={w.blocks.map((b) => b.uid)} onReorder={(ids) => update((d) => ({ ...d, blocks: ids.map((id) => d.blocks.find((b) => b.uid === id)) }))}>
                    {() => (
                      <div className="flex flex-col gap-1.5">
                        {w.blocks.map((b) => {
                          const summary = [b.title && blockName(b, projectsById), optionsSummary(b, projectsById)].filter(Boolean).join(' · ')
                          return (
                            <SortableRow key={b.uid} id={b.uid} className="rounded-xl border border-line bg-surface">
                              {({ handleProps }) => (
                                <div className="flex items-start gap-1 p-1.5">
                                  <button type="button" aria-label="Mover bloque" {...handleProps} className="grid size-9 shrink-0 cursor-grab place-items-center rounded-lg text-faint hover:text-muted active:cursor-grabbing">
                                    <GripVertical size={16} />
                                  </button>
                                  <div className="min-w-0 flex-1 py-1">
                                    <p className="truncate text-[14px] font-medium">{b.title || blockName(b, projectsById)}</p>
                                    {summary && <p className="truncate text-[12.5px] text-muted">{summary}</p>}
                                    {b.type === 'project' && (
                                      <select
                                        value={b.project_id ?? ''}
                                        aria-label="Proyecto del bloque"
                                        onChange={(e) => setBlock(b.uid, { project_id: Number(e.target.value) || null })}
                                        className="mt-1.5 h-10 w-full max-w-64 rounded-lg border border-line bg-surface px-2 text-[14px] sm:h-9"
                                      >
                                        <option value="">Elige proyecto…</option>
                                        {activeProjects.map((p) => (
                                          <option key={p.id} value={p.id}>
                                            {p.name}
                                          </option>
                                        ))}
                                      </select>
                                    )}
                                    <button
                                      type="button"
                                      aria-expanded={openBlock === b.uid}
                                      onClick={() => setOpenBlock(openBlock === b.uid ? null : b.uid)}
                                      className="-ml-1.5 mt-0.5 inline-flex h-8 items-center gap-1 rounded-lg px-1.5 text-[12.5px] font-medium text-accent hover:bg-accent-soft"
                                    >
                                      Opciones <ChevronDown size={14} className="transition-transform duration-200" style={{ transform: openBlock === b.uid ? 'rotate(180deg)' : 'none' }} />
                                    </button>
                                    <Collapse open={openBlock === b.uid}>
                                      <BlockOptions block={b} onChange={(p) => setBlock(b.uid, p)} />
                                    </Collapse>
                                  </div>
                                  <button
                                    type="button"
                                    aria-label="Quitar bloque"
                                    disabled={w.blocks.length === 1}
                                    onClick={() => update((d) => ({ ...d, blocks: d.blocks.filter((x) => x.uid !== b.uid) }))}
                                    className="grid size-9 shrink-0 place-items-center rounded-lg text-muted hover:text-danger disabled:opacity-30"
                                  >
                                    <X size={16} />
                                  </button>
                                </div>
                              )}
                            </SortableRow>
                          )
                        })}
                      </div>
                    )}
                  </SortableList>
                </div>

                {w.blocks.length < MAX_BLOCKS && (
                  <div className="flex flex-col gap-2">
                    <span className="text-[13.5px] font-medium">Añadir</span>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {available.map((c) => (
                        <button
                          key={c.key}
                          type="button"
                          onClick={() => addBlock(c)}
                          className="flex flex-col items-start rounded-xl border border-line px-3 py-2 text-left transition-[border-color,transform] duration-200 hover:border-accent active:scale-[0.98]"
                        >
                          <span className="text-[13.5px] font-medium">+ {c.title}</span>
                          <span className="text-[12px] text-muted">{c.help}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex flex-col gap-3">
                  <span className="text-[13.5px] font-medium">Aspecto</span>
                  <Row title="Tema">
                    <Segmented label="Tema" value={style.theme} onChange={(theme) => setStyle({ theme })} options={[{ value: 'auto', label: 'Como el iPhone' }, { value: 'light', label: 'Claro' }, { value: 'dark', label: 'Oscuro' }]} />
                  </Row>
                  <Row title="Tono" help={style.accent === 'app' ? `el de la app (${appAccentName})` : WIDGET_ACCENTS[style.accent]?.name}>
                    <div role="radiogroup" aria-label="Tono" className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        role="radio"
                        aria-checked={style.accent === 'app'}
                        onClick={() => setStyle({ accent: 'app' })}
                        className={cx('h-9 rounded-full border-2 px-3 text-[12.5px] font-medium transition-colors', style.accent === 'app' ? 'border-ink text-ink' : 'border-line text-muted')}
                      >
                        Como la app
                      </button>
                      {Object.entries(WIDGET_ACCENTS).map(([id, a]) => (
                        <button
                          key={id}
                          type="button"
                          role="radio"
                          aria-checked={style.accent === id}
                          aria-label={a.name}
                          title={a.name}
                          onClick={() => setStyle({ accent: id })}
                          className={cx('grid size-9 place-items-center rounded-full border-2 transition-[border-color,transform] duration-200 active:scale-90', style.accent === id ? 'border-ink' : 'border-transparent')}
                        >
                          <span className="size-6 rounded-full" style={{ background: `linear-gradient(135deg, ${a.colors[0]} 50%, ${a.colors[1]} 50%)` }} />
                        </button>
                      ))}
                    </div>
                  </Row>
                  <Row title="Fondo">
                    <Segmented label="Fondo" value={style.background} onChange={(background) => setStyle({ background })} options={[{ value: 'solid', label: 'Liso' }, { value: 'gradient', label: 'Degradado' }, { value: 'alert', label: 'Semáforo' }]} />
                    {style.background === 'alert' && <span className="text-[12px] text-faint">Liso mientras vayas al día; se tiñe de ámbar si algo del widget vence hoy y de rojo si hay atrasadas.</span>}
                  </Row>
                  <label className="flex items-center gap-3 text-[14px]">
                    <span className="flex-1">
                      Cabecera
                      <span className="block text-[12.5px] text-faint">«Mentodo» (o el nombre del widget) y la hora, arriba en el mediano y el grande</span>
                    </span>
                    <Toggle checked={style.header} onChange={(header) => setStyle({ header })} label="Cabecera" />
                  </label>
                </div>

                <TextOptions style={style} family={family} onChange={setStyle} />

                {list.length > 1 && (
                  <div>
                    <Button variant="danger" onClick={() => setRemoving(current)}>
                      Quitar este widget
                    </Button>
                  </div>
                )}
              </div>

              {/* Vista previa: lo mismo que pintará el iPhone */}
              <div className="order-first flex min-w-0 flex-col items-center gap-3 lg:sticky lg:top-6 lg:order-none lg:self-start">
                <Segmented label="Tamaño" value={family} onChange={setFamily} options={[{ value: 'small', label: 'Pequeño' }, { value: 'medium', label: 'Mediano' }, { value: 'large', label: 'Grande' }, { value: 'lock', label: 'Bloqueo' }]} />
                <div className="flex min-h-[200px] w-full max-w-[400px] items-center justify-center overflow-x-auto rounded-3xl bg-sunken p-3 sm:p-4">
                  {preview.data ? (
                    <div className={cx('transition-opacity duration-200', preview.loading && 'opacity-70')}>
                      <WidgetPreview data={{ ...preview.data, name: w.name }} family={family} style={style} appAccent={user.accent} />
                    </div>
                  ) : (
                    <span className="text-[13px] text-muted">{preview.error || 'Cargando vista previa…'}</span>
                  )}
                </div>
                <p className="max-w-[360px] text-center text-[12px] text-faint">
                  {family === 'lock' ? 'En la pantalla de bloqueo salen los primeros datos (no las listas), sin colores: iOS los tiñe a su manera.' : 'Con tus datos de ahora. En el iPhone el tamaño de letra puede variar un poco.'}
                </p>
              </div>
            </div>

            {duplicate && <p className="mt-4 text-[13.5px] text-danger">Dos widgets no pueden llamarse igual.</p>}
            {/* En el móvil, mientras haya cambios, Guardar se queda a mano abajo */}
            <div
              className={cx(
                'z-10 mt-6 flex items-center gap-3',
                dirty && 'sticky bottom-[calc(env(safe-area-inset-bottom)+12px)] rounded-2xl border border-line bg-surface/95 p-2 pl-2 shadow-soft backdrop-blur lg:static lg:border-0 lg:bg-transparent lg:p-0 lg:shadow-none',
              )}
            >
              <Button variant="primary" onClick={save} disabled={!dirty || invalid || duplicate || saving}>
                {saving ? 'Guardando…' : 'Guardar'}
              </Button>
              {justSaved ? (
                <span className="text-[13px] text-muted">
                  Guardado. Para verlo ya en el iPhone: <strong className="font-semibold text-ink">Editar widget</strong> → cambia algo en <strong className="font-semibold text-ink">Parameter</strong> y sal.
                </span>
              ) : dirty ? (
                <span className="text-[13px] text-muted">Cambios sin guardar<span className="hidden sm:inline">: el iPhone sigue con lo anterior</span>.</span>
              ) : null}
            </div>
          </>
        )}
      </section>

      {/* 3. Ponerlo en el iPhone */}
      <section className="mt-6 rounded-2xl border border-line bg-surface p-4 shadow-soft sm:p-5">
        <h2 className="flex items-center gap-2.5 text-[16px] font-semibold">
          <StepNum n={3} /> Ponerlo en el iPhone
        </h2>
        <p className="mt-1 text-[13.5px] text-muted">Una vez; luego todo se cambia desde aquí.</p>
        <ol className="mt-4 flex flex-col gap-4">
          {[
            ['Pega el script en Scriptable', <>Copia el script del paso 1. En <K>Scriptable</K>, botón <K>+</K> (arriba a la derecha), pégalo y, arriba, cambia el nombre a <K>Mentodo</K>. Toca <K>▶︎</K> para probarlo: debe salir el widget mediano.</>],
            ['Pon el widget en la pantalla de inicio', <>Mantén pulsado un hueco de la pantalla de inicio → <K>Editar</K> → <K>Añadir widget</K> → busca <K>Scriptable</K>, elige el tamaño y <K>Añadir widget</K>. Saldrá en blanco hasta el paso siguiente.</>],
            ['Dile qué script usar', <>Mantén pulsado el widget → <K>Editar widget</K>. En <K>Script</K>, elige <K>Mentodo</K>. Si tienes varios widgets aquí, en <K>Parameter</K> escribe el nombre del que quieres ver (por ejemplo <K>{list[1]?.name ?? 'Trabajo'}</K>); vacío, sale el primero. Al tocar el widget se abre Hoy; al tocar una tarea, esa tarea.</>],
            ['Cada cuánto se actualiza', 'Lo decide iOS: más o menos cada 15–30 minutos. Si se queda sin conexión, enseña lo último que tenía con «sin conexión» en ámbar.'],
            ['Ver los cambios al momento', <>Después de <K>Guardar</K> aquí, mantén pulsado el widget → <K>Editar widget</K> → toca <K>Parameter</K>, escribe algo o borra una letra y vuelve a escribirla → sal tocando fuera. Al cambiar ese campo, el widget se vuelve a pintar enseguida.</>],
            ['También en la pantalla de bloqueo', <>Mantén pulsada la pantalla de bloqueo → <K>Personalizar</K> → toca la zona de widgets → <K>Scriptable</K>, elige el redondo, el rectangular o el de una línea y, en <K>Script</K>, <K>Mentodo</K>. Salen los primeros datos del widget (con avance, el redondo es un anillo). Para elegir qué sale, crea aquí un widget <K>Bloqueo</K> con esos bloques y escribe <K>Bloqueo</K> en <K>Parameter</K>.</>],
          ].map(([title, body], i) => (
            <li key={i} className="flex gap-3">
              <span className="grid size-7 shrink-0 place-items-center rounded-full bg-accent-soft text-[13px] font-semibold text-accent">{i + 1}</span>
              <div className="min-w-0 pt-0.5">
                <p className="text-[14px] font-medium">{title}</p>
                <p className="mt-0.5 text-[13.5px] text-muted">{body}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <Modal open={!!revoking} onClose={() => setRevoking(null)}>
        <h3 className="text-[16px] font-semibold">Revocar clave</h3>
        <p className="mt-2 text-[14px] text-muted">Los widgets que usen «{revoking?.name}» ({revoking?.prefix}…) dejarán de actualizarse al momento. Para volver a usarlos tendrás que crear otra clave y pegar el script nuevo.</p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setRevoking(null)}>
            Cancelar
          </Button>
          <Button variant="primary" className="!bg-danger" onClick={() => revokeKey(revoking)}>
            Revocar
          </Button>
        </div>
      </Modal>
      <Modal open={removing !== null} onClose={() => setRemoving(null)}>
        <h3 className="text-[16px] font-semibold">Quitar widget</h3>
        <p className="mt-2 text-[14px] text-muted">Se quitará «{removing !== null ? list[removing]?.name : ''}» al guardar. Si lo tienes en el iPhone, pasará a mostrar el primero.</p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setRemoving(null)}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            className="!bg-danger"
            onClick={() => {
              setDrafts((old) => old.filter((_, i) => i !== removing))
              setCurrent(0)
              setRemoving(null)
            }}
          >
            Quitar
          </Button>
        </div>
      </Modal>
    </div>
  )
}

function K({ children }) {
  return <strong className="font-semibold text-ink">{children}</strong>
}

/* Qué texto se ve, a qué tamaño y dónde va dentro del widget */
function TextOptions({ style, family, onChange }) {
  const sizes = [
    { key: 'label_size', title: 'Etiqueta', help: 'el nombre del dato («Hoy», «Atrasadas»…) y el título de las listas' },
    { key: 'value_size', title: 'Cifra', help: 'lo grande; en las listas, cada fila' },
    { key: 'detail_size', title: 'Detalle', help: 'la línea pequeña, la barra y las fechas' },
  ]
  return (
    <div className="flex flex-col gap-3">
      <span className="text-[13.5px] font-medium">Texto y posición</span>
      {sizes.map(({ key, title, help }) => {
        // Sin etiqueta ni cifra no quedaría nada: no se puede ocultar la última
        const other = key === 'label_size' ? style.value_size : style.label_size
        return (
          <Row key={key} title={title} help={help}>
            <Segmented
              label={title}
              value={style[key]}
              onChange={(v) => {
                if (v === 'off' && key !== 'detail_size' && other === 'off') return toast('Deja visible al menos la etiqueta o la cifra')
                onChange({ [key]: v })
              }}
              options={SIZE_OPTIONS}
            />
          </Row>
        )
      })}
      <Row title="Horizontal">
        <Segmented label="Alineación horizontal" value={style.align} onChange={(align) => onChange({ align })} options={[{ value: 'auto', label: 'Auto' }, { value: 'left', label: 'Izquierda' }, { value: 'center', label: 'Centro' }, { value: 'right', label: 'Derecha' }]} />
      </Row>
      <Row title="Espacio" help="qué hacer con el alto que sobra">
        <Segmented label="Espacio" value={style.space} onChange={(space) => onChange({ space })} options={[{ value: 'compact', label: 'Juntos' }, { value: 'spread', label: 'Repartido' }, { value: 'grow', label: 'Más grande' }]} />
        <span className="text-[12px] text-faint">
          {style.space === 'spread'
            ? 'Las filas y los bloques se separan hasta ocupar todo el alto.'
            : style.space === 'grow'
              ? 'El texto crece hasta llenar el widget, sin perder filas.'
              : 'Tamaño normal; el hueco que sobre va donde diga la alineación vertical.'}
        </span>
      </Row>
      <Row title="Vertical">
        <Segmented label="Alineación vertical" value={style.valign} onChange={(valign) => onChange({ valign })} options={[{ value: 'auto', label: 'Auto' }, { value: 'top', label: 'Arriba' }, { value: 'center', label: 'Centro' }, { value: 'bottom', label: 'Abajo' }]} />
      </Row>
      <span className="text-[12px] text-faint">
        Auto: {family === 'lock' ? 'al centro en el redondo' : 'a la izquierda y, con varios bloques, repartidos en el alto'}. Las listas van siempre a lo ancho.
      </span>
    </div>
  )
}
