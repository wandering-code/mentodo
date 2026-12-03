/* Widgets de iOS (Scriptable): catálogo de bloques, aspecto y colores.
   Los colores y medidas son los mismos que el script del iPhone
   (backend/app/static/scriptable_widget.js): si cambias unos, cambia los otros. */

export const MAX_BLOCKS = 6
export const MAX_WIDGETS = 8

export const SOURCES = [
  { id: 'today', name: 'Para hoy', help: 'Lo de hoy, lo atrasado y lo marcado sin fecha, en el orden de Hoy' },
  { id: 'overdue', name: 'Atrasadas', help: 'Las que pasaron su fecha' },
  { id: 'week', name: 'Esta semana', help: 'Lo que vence en los próximos 7 días' },
  { id: 'upcoming', name: 'Próximas', help: 'Lo siguiente con fecha, por orden' },
  { id: 'todo', name: 'To Do', help: 'Lo marcado para hacer (con tu selección de proyectos de To Do)' },
  { id: 'inbox', name: 'Bandeja', help: 'Lo capturado sin proyecto' },
  { id: 'done_today', name: 'Hecho hoy', help: 'Lo que has terminado hoy' },
]
export const sourceName = (id) => SOURCES.find((s) => s.id === id)?.name || 'Tareas'

/* Lo que se puede añadir. Las tareas son un solo tipo de bloque con varios
   orígenes: aquí cada origen sale como un botón propio, ya preparado. */
export const CATALOG = [
  { key: 'today', block: { type: 'today' }, title: 'Cómo va hoy', help: 'Cuántas te quedan de hoy, con barra de hechas' },
  { key: 't-today', block: { type: 'tasks', source: 'today', display: 'list' }, title: 'Para hoy', help: 'La lista de Hoy, en su orden' },
  { key: 't-overdue', block: { type: 'tasks', source: 'overdue', display: 'total' }, title: 'Atrasadas', help: 'Cuántas y cuál es la más antigua' },
  { key: 't-upcoming', block: { type: 'tasks', source: 'upcoming', display: 'list' }, title: 'Próximas', help: 'Lo siguiente con fecha' },
  { key: 't-week', block: { type: 'tasks', source: 'week', display: 'list' }, title: 'Esta semana', help: 'Lo que vence en 7 días' },
  { key: 't-todo', block: { type: 'tasks', source: 'todo', display: 'list' }, title: 'To Do', help: 'Lo marcado para hacer' },
  { key: 't-inbox', block: { type: 'tasks', source: 'inbox', display: 'total' }, title: 'Bandeja', help: 'Lo capturado sin decidir dónde va' },
  { key: 't-done', block: { type: 'tasks', source: 'done_today', display: 'list' }, title: 'Hecho hoy', help: 'Lo que ya has terminado' },
  { key: 'project', block: { type: 'project' }, title: 'Un proyecto', help: 'Pendientes, atrasadas y avance del que elijas' },
  { key: 'projects', block: { type: 'projects' }, title: 'Proyectos', help: 'Cada proyecto con lo que le queda' },
  { key: 'hours', block: { type: 'hours' }, title: 'Parte de horas', help: 'Hora de salida, lo que falta por imputar o lo trabajado', module: 'hours' },
  { key: 'hours_week', block: { type: 'hours_week' }, title: 'Semana de horas', help: 'Balance e imputado de la semana', module: 'hours' },
  { key: 'vacations', block: { type: 'vacations' }, title: 'Vacaciones', help: 'Días que te quedan y las próximas', module: 'vacations' },
  { key: 'away', block: { type: 'away' }, title: 'Quién está fuera', help: 'Tus vacaciones y las de tu equipo (60 días)', module: 'vacations' },
  { key: 'notifications', block: { type: 'notifications' }, title: 'Avisos', help: 'Los que tienes sin leer' },
]

/* Bloques que se pueden poner más de una vez (con opciones distintas) */
export const REPEATABLE = new Set(['tasks', 'project'])

/* Nombre de serie de un bloque (para el editor) */
export function blockName(b, projects = {}) {
  if (b.type === 'tasks') return sourceName(b.source)
  if (b.type === 'project') {
    const p = projects[b.project_id]
    return p ? `${p.icon} ${p.name}` : 'Un proyecto'
  }
  return CATALOG.find((c) => c.block.type === b.type)?.title || b.type
}

/* Resumen corto de las opciones de un bloque, para la lista del editor */
export function optionsSummary(b, projects = {}) {
  const parts = []
  if (b.type === 'tasks') parts.push(b.display === 'total' ? 'la cifra' : 'la lista')
  if (b.projects?.length) parts.push(b.projects.length === 1 ? (b.projects[0] === 0 ? 'Bandeja' : projects[b.projects[0]]?.name || '1 proyecto') : `${b.projects.length} proyectos`)
  if (b.metric) parts.push({ exit: 'hora de salida', pending: 'sin imputar', worked: 'trabajado' }[b.metric])
  if (b.count) parts.push(`${b.count} como mucho`)
  return parts.join(' · ')
}

/* ── Aspecto ── */
export const DEFAULT_STYLE = {
  theme: 'auto',
  accent: 'app',
  background: 'solid',
  header: true,
  space: 'compact',
  label_size: 'm',
  value_size: 'm',
  detail_size: 'm',
  align: 'auto',
  valign: 'auto',
}
export const styleOf = (w) => Object.fromEntries(Object.entries(DEFAULT_STYLE).map(([k, v]) => [k, w?.[k] ?? v]))

/* Lo mismo que SCALE en el script del iPhone */
export const TEXT_SCALE = { off: 0, s: 0.82, m: 1, l: 1.2, xl: 1.45 }

/* [claro, oscuro], como el script */
export const BASE_COLORS = {
  bg: ['#fdfcfa', '#1b1b19'],
  text: ['#23221f', '#ecebe6'],
  muted: ['#6e6a62', '#9b978e'],
  track: ['#ebe8e1', '#2c2b28'],
  positive: ['#3f8a4f', '#7cc48b'],
  negative: ['#c4513f', '#e2735f'],
  warning: ['#a67c12', '#e2b94e'],
}
export const WIDGET_ACCENTS = {
  bosque: { name: 'Bosque', colors: ['#1f3228', '#aec99a'] },
  salvia: { name: 'Salvia', colors: ['#5f8a68', '#86b18e'] },
  oceano: { name: 'Océano', colors: ['#3b78b0', '#6fa6dc'] },
  lavanda: { name: 'Lavanda', colors: ['#7a68c9', '#a597ec'] },
  coral: { name: 'Coral', colors: ['#d9654f', '#ef8b75'] },
  ambar: { name: 'Ámbar', colors: ['#c98a1c', '#e5b04e'] },
  rosa: { name: 'Rosa', colors: ['#c9567f', '#e787ab'] },
  menta: { name: 'Menta', colors: ['#2f9d86', '#5cc7ae'] },
  grafito: { name: 'Grafito', colors: ['#3d3c39', '#d8d6d0'] },
}

/* Mezcla dos colores hex (t = cuánto del segundo), como el script */
export function mix(a, b, t) {
  const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
  const [x, y] = [p(a), p(b)]
  return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('')
}

/* Lo que se guarda de un widget (sin claves internas del editor) */
export function toConfig(d) {
  return {
    id: d.id ?? null,
    name: (d.name || '').trim(),
    ...styleOf(d),
    blocks: d.blocks.map((b) => ({
      type: b.type,
      title: b.title?.trim() || null,
      source: b.source ?? null,
      projects: b.projects?.length ? b.projects : null,
      project_id: b.project_id ?? null,
      display: b.display ?? null,
      metric: b.metric ?? null,
      count: b.count ?? null,
    })),
  }
}

/* El script que se pega en Scriptable: solo trae el dibujo de la API y lo ejecuta */
export function loaderScript(base, token) {
  return `// Mentodo · widget para la pantalla de inicio.
// Pega esto tal cual en un script nuevo de Scriptable. Lo que se ve se elige
// en la app: Ajustes → Widgets de iOS (no hace falta volver a tocar esto).
const BASE = '${base}'
const TOKEN = '${token}'

const fm = FileManager.local()
const cache = fm.joinPath(fm.cacheDirectory(), 'mentodo-widget.js')
let code
try {
  const req = new Request(BASE + '/api/widget/script')
  req.timeoutInterval = 10
  code = await req.loadString()
  if (req.response.statusCode !== 200) throw new Error('HTTP ' + req.response.statusCode)
  fm.writeString(cache, code)
} catch (e) {
  if (!fm.fileExists(cache)) throw e
  code = fm.readString(cache)
}
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor
await new AsyncFunction('ctx', code)({ BASE, TOKEN })
`
}
