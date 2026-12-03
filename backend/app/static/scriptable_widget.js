// Mentodo · dibujo del widget para Scriptable.
//
// No se pega en el iPhone: el cargador (Ajustes → Widgets de iOS en la app) lo
// descarga de /api/widget/script cada vez que se refresca el widget, así que los
// cambios de aquí llegan solos. Recibe `ctx` = { BASE, TOKEN } y usa los globales
// de Scriptable (ListWidget, Request, config, args…).
//
// Lo que se ve lo decide la app: la API manda cada bloque ya redactado (etiqueta,
// cifra, detalle, barra, filas…) y este script solo lo pinta, en orden, hasta
// llenar el tamaño del widget. La vista previa de la app (WidgetPreview.jsx) sigue
// el mismo reparto: si cambias medidas aquí, cámbialas también allí.

const { BASE, TOKEN } = ctx

// ─── Colores (los de la app, claro y oscuro) ───────────────────────────────
// Cada color es [claro, oscuro]. El tema del widget elige uno o deja que lo decida
// el iPhone (Color.dynamic). El tono es el de la app (Ajustes → Apariencia) u otro.
const BASE_COLORS = {
  bg: ['#fdfcfa', '#1b1b19'],
  text: ['#23221f', '#ecebe6'],
  muted: ['#6e6a62', '#9b978e'],
  track: ['#ebe8e1', '#2c2b28'],
  positive: ['#3f8a4f', '#7cc48b'],
  negative: ['#c4513f', '#e2735f'],
  warning: ['#a67c12', '#e2b94e'],
}
const ACCENTS = {
  bosque: ['#1f3228', '#aec99a'],
  salvia: ['#5f8a68', '#86b18e'],
  oceano: ['#3b78b0', '#6fa6dc'],
  lavanda: ['#7a68c9', '#a597ec'],
  coral: ['#d9654f', '#ef8b75'],
  ambar: ['#c98a1c', '#e5b04e'],
  rosa: ['#c9567f', '#e787ab'],
  menta: ['#2f9d86', '#5cc7ae'],
  grafito: ['#3d3c39', '#d8d6d0'],
}

// Mezcla dos colores hex (t = cuánto del segundo).
function mix(a, b, t) {
  const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
  const [x, y] = [p(a), p(b)]
  return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('')
}

let C = {}
let THEME = 'auto'
let ACCENT = ACCENTS.bosque
// Texto: cuánto se agranda cada cosa (0 = no se ve) y dónde va. Lo elige la app.
const SCALE = { off: 0, s: 0.82, m: 1, l: 1.2, xl: 1.45 }
let L = { label: 1, value: 1, detail: 1, align: 'auto', valign: 'auto' }
function pair([light, dark]) {
  if (THEME === 'light') return new Color(light)
  if (THEME === 'dark') return new Color(dark)
  return Color.dynamic(new Color(light), new Color(dark))
}
function setPalette(style = {}) {
  THEME = style.theme || 'auto'
  const f = (k) => SCALE[style[k]] ?? 1
  L = {
    label: f('label_size'),
    value: f('value_size'),
    detail: f('detail_size'),
    align: style.align || 'auto',
    valign: style.valign || 'auto',
  }
  ACCENT = ACCENTS[style.accent] || ACCENTS.bosque
  C = { accent: pair(ACCENT) }
  for (const [k, v] of Object.entries(BASE_COLORS)) C[k] = pair(v)
}
setPalette()
const tone = (t, fallback = C.text) => (t && C[t]) || fallback

// Lo peor de lo que sale en el widget (para el fondo «semáforo»).
function worstLevel(blocks) {
  const levels = blocks.map((b) => b.level)
  return levels.includes('over') ? 'over' : levels.includes('warning') ? 'warning' : 'ok'
}

// Fondo: liso, degradado hacia el tono o teñido según cómo vas.
function paintBackground(w, style, blocks) {
  const bg = BASE_COLORS.bg
  let tint = null
  let amount = [0.14, 0.26]
  if (style.background === 'gradient') tint = ACCENT
  if (style.background === 'alert') {
    const lv = worstLevel(blocks)
    if (lv !== 'ok') {
      tint = BASE_COLORS[lv === 'over' ? 'negative' : 'warning']
      amount = [0.2, 0.3]
    }
  }
  if (!tint) {
    w.backgroundColor = C.bg
    return
  }
  const g = new LinearGradient()
  g.colors = [pair(bg), pair([mix(bg[0], tint[0], amount[0]), mix(bg[1], tint[1], amount[1])])]
  g.locations = [0, 1]
  g.startPoint = new Point(0, 0)
  g.endPoint = new Point(1, 1)
  w.backgroundGradient = g
}

function hhmm(d) {
  const f = new DateFormatter()
  f.dateFormat = 'HH:mm'
  return f.string(d)
}

// ─── Datos (con copia para cuando no hay conexión) ─────────────────────────
const fm = FileManager.local()
const param = (args.widgetParameter || '').trim()
const cacheFile = fm.joinPath(fm.cacheDirectory(), `mentodo-data-${param.replace(/[^\w-]/g, '_') || 'default'}.json`)

async function load() {
  const req = new Request(`${BASE}/api/widget${param ? `?w=${encodeURIComponent(param)}` : ''}`)
  req.headers = { Authorization: `Bearer ${TOKEN}` }
  req.timeoutInterval = 15
  try {
    const data = await req.loadJSON()
    const code = req.response.statusCode
    if (code === 401 || code === 403) return { error: 'Clave no válida: crea otra en Ajustes → Widgets de iOS' }
    if (code !== 200) throw new Error(data?.detail || `HTTP ${code}`)
    fm.writeString(cacheFile, JSON.stringify(data))
    return { data, stale: false }
  } catch (e) {
    if (fm.fileExists(cacheFile)) return { data: JSON.parse(fm.readString(cacheFile)), stale: true }
    return { error: 'Sin conexión con Mentodo' }
  }
}

// ─── Piezas ─────────────────────────────────────────────────────────────────
function text(stack, value, { size = 12, weight = 'regular', color = C.text, lines = 1, rounded = false } = {}) {
  const t = stack.addText(String(value))
  const fonts = rounded
    ? { regular: Font.regularRoundedSystemFont, medium: Font.mediumRoundedSystemFont, semibold: Font.semiboldRoundedSystemFont, bold: Font.boldRoundedSystemFont }
    : { regular: Font.systemFont, medium: Font.mediumSystemFont, semibold: Font.semiboldSystemFont, bold: Font.boldSystemFont }
  t.font = fonts[weight](size)
  t.textColor = color
  t.lineLimit = lines
  t.minimumScaleFactor = 0.6
  return t
}

function bar(stack, ratio, width, { color = C.accent, marker = null, height = 6 } = {}) {
  const dc = new DrawContext()
  dc.size = new Size(width, height)
  dc.opaque = false
  dc.respectScreenScale = true
  const round = (x, w) => {
    const p = new Path()
    p.addRoundedRect(new Rect(x, 0, w, height), height / 2, height / 2)
    return p
  }
  dc.setFillColor(C.track)
  dc.addPath(round(0, width))
  dc.fillPath()
  if (ratio > 0) {
    dc.setFillColor(color)
    dc.addPath(round(0, Math.max(height, Math.min(1, ratio) * width)))
    dc.fillPath()
  }
  if (marker !== null && marker > 0 && marker < 1) {
    dc.setFillColor(C.text)
    dc.fillRect(new Rect(Math.round(marker * width) - 1, 0, 2, height))
  }
  const img = stack.addImage(dc.getImage())
  img.imageSize = new Size(width, height)
  return img
}

function dot(stack, hex, size = 7) {
  const s = stack.addStack()
  s.size = new Size(size, size)
  s.cornerRadius = size / 2
  s.backgroundColor = new Color(hex)
  return s
}

// ─── Bloques «dato» (uno, dos o tres por fila) ─────────────────────────────
// Una línea, alineada a la izquierda, al centro o a la derecha.
function line(parent, fill) {
  const align = L.align === 'auto' ? 'left' : L.align
  const row = parent.addStack()
  row.centerAlignContent()
  row.spacing = 4
  if (align !== 'left') row.addSpacer()
  fill(row)
  if (align !== 'right') row.addSpacer()
  return row
}

const hasBar = (b) => !!(b.bar && L.detail)
// Alto de un bloque dato según lo que se ve y a qué tamaño (para saber cuántos caben).
function statHeight(b) {
  const parts = [L.label && 12 * L.label, L.value && 27 * L.value, L.detail && b.detail && 14 * L.detail].filter(Boolean)
  return parts.reduce((a, x) => a + x, 0) + 2 * (parts.length - 1) + (hasBar(b) ? 10 : 0)
}

function stat(parent, b, width) {
  const s = parent.addStack()
  s.layoutVertically()
  s.size = new Size(width, 0)
  s.spacing = 2
  if (L.label)
    line(s, (row) => {
      if (b.dot) dot(row, b.dot, 7 * L.label)
      text(row, String(b.label || '').toUpperCase(), { size: 10 * L.label, weight: 'semibold', color: C.muted })
    })
  if (L.value) line(s, (row) => text(row, b.value ?? '—', { size: 22 * L.value, weight: 'bold', color: tone(b.value_tone), rounded: true }))
  if (L.detail && b.detail) line(s, (row) => text(row, b.detail, { size: 11 * L.detail, color: tone(b.detail_tone, C.muted) }))
  if (hasBar(b)) {
    s.addSpacer(2)
    bar(s, b.bar.ratio, width, { color: b.level === 'over' ? C.negative : C.accent, marker: b.bar.marker ?? null, height: 5 * L.detail + 1 })
  }
  return s
}

// ─── Bloques «lista» (a lo ancho, tantas filas como quepan) ────────────────
// Las filas van con el tamaño de la cifra (si está oculta, el normal) y lo pequeño
// (fechas) con el del detalle; el título, con el de la etiqueta.
const rowScale = () => L.value || 1
const listTitleH = () => (L.label ? 13 * L.label + 3 : 0)
const rowH = () => 15 * rowScale() + 3

function list(parent, b, width, maxRows, gap = 3) {
  const s = parent.addStack()
  s.layoutVertically()
  s.spacing = gap
  const V = rowScale()
  const D = L.detail
  if (L.label) {
    const head = s.addStack()
    head.centerAlignContent()
    text(head, String(b.label || '').toUpperCase(), { size: 10 * L.label, weight: 'semibold', color: C.muted })
    head.addSpacer()
    if (b.total) text(head, b.total, { size: 11 * L.label, weight: 'bold', color: C.muted })
  }
  const rows = (b.rows || []).slice(0, maxRows)
  if (!rows.length) text(s, b.empty || 'Nada', { size: 12 * V, color: C.muted })
  for (const r of rows) {
    const row = s.addStack()
    row.centerAlignContent()
    row.spacing = 6 * V
    if (r.url) row.url = BASE + r.url
    if (r.dot) dot(row, r.dot, 6 * V)
    text(row, r.text, { size: 13 * V, weight: r.strike ? 'regular' : 'medium', color: r.strike ? C.muted : C.text })
    row.addSpacer()
    if (D && r.sub) text(row, r.sub, { size: 10.5 * D, weight: 'medium', color: tone(r.sub_tone, C.muted) })
    if (r.bar) bar(row, r.bar.ratio, Math.min(64, width * 0.22), { color: r.bar.color ? new Color(r.bar.color) : C.accent, height: 5 * V })
    if (r.right) {
      const small = r.right_small
      if (!small || D) text(row, r.right, { size: (small ? 10.5 * D : 12 * V), weight: small ? 'medium' : 'semibold', color: tone(r.right_tone, small ? C.muted : C.text) })
    }
  }
  return s
}

// ─── Montaje según el tamaño ────────────────────────────────────────────────
// Tamaño real del widget (en puntos) según la pantalla del iPhone: no mide lo mismo
// en un mini que en un Pro Max. Clave: lado largo de la pantalla.
// Valores: [pequeño, ancho mediano/grande, alto grande].
const DEVICE_SIZES = {
  956: [170, 364, 382],
  932: [170, 364, 382],
  926: [170, 364, 382],
  896: [169, 360, 379],
  874: [162, 344, 366],
  852: [158, 338, 354],
  844: [158, 338, 354],
  812: [155, 329, 345],
  736: [159, 348, 357],
  667: [148, 321, 324],
  568: [141, 292, 311],
}
const PAD = 14
function sizes() {
  const screen = Device.screenSize()
  const long = Math.max(screen.width, screen.height)
  const key = Object.keys(DEVICE_SIZES)
    .map(Number)
    .reduce((best, k) => (Math.abs(k - long) < Math.abs(best - long) ? k : best), 844)
  const [sm, wide, tall] = DEVICE_SIZES[key]
  const inner = (v) => v - PAD * 2
  return {
    small: { w: inner(sm), h: inner(sm), cols: 1 },
    medium: { w: inner(wide), h: inner(sm), cols: 2 },
    large: { w: inner(wide), h: inner(tall), cols: 2 },
    extraLarge: { w: inner(wide * 2 + (wide - sm * 2)), h: inner(tall), cols: 3 },
  }
}
const GAP = 10

// Qué cabe en `left` puntos de alto: datos seguidos en fila (hasta `cols`) y listas
// a lo ancho con tantas filas como quepan. `rows`: filas que enseña cada lista.
function plan(blocks, size, left) {
  const parts = []
  let i = 0
  const ROW_H = rowH()
  const LIST_TITLE_H = listTitleH()
  while (i < blocks.length && left > ROW_H + LIST_TITLE_H) {
    const gap = parts.length ? GAP : 0
    const b = blocks[i]
    if (b.kind === 'stat') {
      const group = []
      for (let j = i; j < blocks.length && blocks[j].kind === 'stat' && group.length < size.cols; j++) group.push(blocks[j])
      const h = Math.max(...group.map(statHeight))
      if (left - gap < h - 2) break
      i += group.length
      parts.push({ group })
      left -= gap + h
    } else {
      const maxRows = Math.max(1, Math.floor((left - gap - LIST_TITLE_H) / ROW_H))
      const shown = Math.min(maxRows, Math.max(1, (b.rows || []).length))
      parts.push({ list: b, maxRows, shown })
      left -= gap + LIST_TITLE_H + shown * ROW_H
      i++
    }
  }
  return { parts, left, rows: parts.map((p) => p.shown || 0) }
}
const scaled = (base, k) => ({ ...base, label: base.label * k, value: base.value * k, detail: base.detail * k })

function build(res, family) {
  const w = new ListWidget()
  w.url = BASE + '/hoy'
  w.refreshAfterDate = new Date(Date.now() + 15 * 60 * 1000)

  if (res.error) {
    w.backgroundColor = C.bg
    w.setPadding(14, 14, 14, 14)
    text(w, 'Mentodo', { size: 12, weight: 'bold', color: C.accent })
    w.addSpacer(6)
    text(w, res.error, { size: 12, color: C.muted, lines: 4 })
    return w
  }
  const d = res.data
  const style = d.style || {}
  const blocks = d.blocks || []
  setPalette(style)

  // Pantalla de bloqueo: iOS la pinta en un solo tono, así que va sin colores.
  if (family.startsWith('accessory')) return lockScreen(w, family, blocks)

  paintBackground(w, style, blocks)
  const all = sizes()
  const size = all[family] || all.medium
  w.setPadding(PAD, PAD, PAD, PAD)
  let left = size.h
  const stamp = `${res.stale ? 'sin conexión · ' : ''}${hhmm(new Date(d.generated_at))}`
  const header = family !== 'small' && style.header !== false

  if (header) {
    const head = w.addStack()
    head.centerAlignContent()
    text(head, d.widgets.length > 1 ? d.name : 'Mentodo', { size: 12, weight: 'bold', color: C.accent })
    head.addSpacer()
    text(head, stamp, { size: 10, color: res.stale ? C.warning : C.muted })
    w.addSpacer(8)
    left -= 22
  } else if (family === 'small' || res.stale) {
    left -= 12 // la hora, abajo
  }

  // Bloques dato seguidos van en fila; los de lista, a lo ancho. Primero se decide
  // qué cabe (plan) y luego se pinta, repartiendo el hueco que sobre según el
  // ajuste «Espacio» del widget:
  // - compact (Juntos): tamaño normal; el hueco, según la alineación vertical.
  // - spread (Repartido): las filas y los bloques se separan hasta llenar el alto.
  // - grow (Más grande): el texto crece hasta llenar el alto (sin perder filas).
  const space = style.space || 'compact'
  let P = plan(blocks, size, left)
  if (space === 'grow') {
    const base = { ...L }
    let best = 1
    for (let k = 1.05; k <= 1.8001; k += 0.05) {
      L = scaled(base, k)
      const q = plan(blocks, size, left)
      if (q.left < 0 || q.parts.length !== P.parts.length || q.rows.some((r, j) => r !== P.rows[j])) break
      best = k
    }
    L = scaled(base, best)
    P = plan(blocks, size, left)
  }
  const parts = P.parts
  let rowGap = 3
  let blockGap = GAP
  if (space === 'spread') {
    const rowGaps = parts.reduce((a, p) => a + (p.list ? Math.max(0, p.shown - 1) + (L.label ? 1 : 0) : 0), 0)
    const blockGaps = parts.length - 1
    let free = P.left
    if (rowGaps) {
      const extra = Math.min(24, free / (rowGaps + blockGaps * 2))
      rowGap += extra
      free -= extra * rowGaps
    }
    if (blockGaps) blockGap += Math.min(60, free / blockGaps)
  }

  // «auto»: un solo bloque, centrado en el hueco; varios, separados a partes iguales
  // (en «Repartido» ya van separados: lo que sobre, centrado).
  const va = space === 'spread' && L.valign === 'auto' ? 'center' : L.valign
  if (va === 'auto' ? parts.length === 1 : va !== 'top') w.addSpacer()
  parts.forEach((p, k) => {
    if (k) {
      w.addSpacer(blockGap)
      if (va === 'auto') w.addSpacer()
    }
    if (p.group) {
      const colW = (size.w - GAP * (p.group.length - 1)) / p.group.length
      const row = w.addStack()
      row.spacing = GAP
      row.topAlignContent()
      for (const g of p.group) stat(row, g, colW)
    } else {
      list(w, p.list, size.w, p.maxRows, rowGap)
    }
  })
  if (va !== 'bottom') w.addSpacer()
  if (!header && (family === 'small' || res.stale)) {
    const foot = w.addStack()
    foot.addSpacer()
    text(foot, stamp, { size: 9, color: res.stale ? C.warning : C.muted })
  }
  return w
}

// ─── Pantalla de bloqueo ────────────────────────────────────────────────────
// Usa los bloques «dato» del widget en su orden: para elegir qué sale, crea en la
// app un widget («Bloqueo», por ejemplo) con esos bloques y escribe su nombre en
// Parameter.
//
// El circular y el rectangular se dibujan como una imagen: con stacks, Scriptable
// deja un hueco a cada lado de un texto centrado y lo encogía hasta hacerse
// ilegible. Dibujando, cada texto va a su tamaño exacto y donde toca.
const WHITE = new Color('#ffffff')
const DIM = new Color('#ffffff', 0.7)

// Lo corto de cada bloque: etiqueta, cifra, detalle y avance (0–1) para el anillo.
function brief(b) {
  return { label: b.label || '', value: b.short ?? b.value ?? '—', detail: b.detail, ratio: b.ring ?? null }
}

function lockSize(family) {
  const screen = Device.screenSize()
  const sw = Math.min(screen.width, screen.height)
  if (family === 'accessoryCircular') return sw >= 428 ? [76, 76] : sw >= 390 ? [72, 72] : [68, 68]
  return sw >= 428 ? [172, 76] : sw >= 390 ? [160, 72] : [157, 68]
}

// DrawContext no sabe medir texto: ancho aproximado de la fuente redondeada del
// sistema (por carácter, en «ems»), para encoger lo que no quepa en vez de cortarlo.
function textWidth(t, size, weight) {
  let em = 0
  for (const ch of String(t)) {
    if (/[0-9€−+%▲▼=:]/.test(ch)) em += 0.6
    else if (/[.,'’ ]/.test(ch)) em += 0.28
    else if (/[A-ZÁÉÍÓÚÑ]/.test(ch)) em += 0.68
    else if (/[il]/.test(ch)) em += 0.26
    else em += 0.54
  }
  return em * size * (weight === 'bold' ? 1.06 : 1)
}
function fitSize(t, size, maxW, weight) {
  const w = textWidth(t, size, weight)
  return w <= maxW ? size : Math.max(size * 0.55, (size * maxW) / w)
}
function lockFont(weight, size) {
  return { regular: Font.regularRoundedSystemFont, medium: Font.mediumRoundedSystemFont, semibold: Font.semiboldRoundedSystemFont, bold: Font.boldRoundedSystemFont }[weight](size)
}

// Pinta líneas de texto (y una barra, si va) apiladas y alineadas. `widthAt(y)` da
// el ancho útil a esa altura (en el circular, la cuerda).
function drawLines(dc, items, W, H, { align, valign, widthAt, padY = 0 }) {
  let heights = items.map((it) => (it.bar ? it.height : it.size * 1.22))
  let gaps = items.map((it, k) => (k ? it.gap ?? 1 : 0))
  let total = heights.reduce((a, x) => a + x, 0) + gaps.reduce((a, x) => a + x, 0)
  const room = H - 2 * padY
  if (total > room) {
    const k = room / total
    items = items.map((it) => (it.bar ? { ...it, height: it.height * k } : { ...it, size: it.size * k }))
    heights = heights.map((x) => x * k)
    gaps = gaps.map((x) => x * k)
    total = room
  }
  let y = valign === 'top' ? padY : valign === 'bottom' ? H - padY - total : (H - total) / 2
  items.forEach((it, k) => {
    y += gaps[k]
    const h = heights[k]
    const avail = widthAt(y + h / 2)
    const x0 = (W - avail) / 2
    if (it.bar) {
      const round = (x, w) => {
        const p = new Path()
        p.addRoundedRect(new Rect(x, y, w, h), h / 2, h / 2)
        return p
      }
      dc.setFillColor(new Color('#ffffff', 0.25))
      dc.addPath(round(x0, avail))
      dc.fillPath()
      if (it.ratio > 0) {
        dc.setFillColor(WHITE)
        dc.addPath(round(x0, Math.max(h, Math.min(1, it.ratio) * avail)))
        dc.fillPath()
      }
    } else {
      const size = fitSize(it.text, it.size, avail, it.weight)
      dc.setFont(lockFont(it.weight, size))
      dc.setTextColor(it.color)
      if (align === 'center') dc.setTextAlignedCenter()
      else if (align === 'right') dc.setTextAlignedRight()
      else dc.setTextAlignedLeft()
      dc.drawTextInRect(it.text, new Rect(x0, y + (h - size * 1.22) / 2, avail, size * 1.3))
    }
    y += h
  })
}

// Anillo de avance (Path no tiene arcos: se dibuja con puntos seguidos).
function drawRing(dc, ratio, size) {
  const width = Math.max(4, size * 0.07)
  const r = size / 2 - width / 2 - 1
  const c = size / 2
  const arc = (to, color) => {
    const steps = Math.max(2, Math.round(to * 160))
    dc.setFillColor(color)
    for (let s = 0; s <= steps; s++) {
      const a = -Math.PI / 2 + 2 * Math.PI * ((to * s) / steps)
      dc.fillEllipse(new Rect(c + r * Math.cos(a) - width / 2, c + r * Math.sin(a) - width / 2, width, width))
    }
  }
  arc(1, new Color('#ffffff', 0.25))
  if (ratio > 0) arc(Math.min(1, ratio), WHITE)
  return width
}

function lockScreen(w, family, blocks) {
  const stats = blocks.filter((x) => x.kind === 'stat')
  const first = stats[0]
  if (family === 'accessoryInline') {
    w.addText(first ? `${first.label} ${first.short ?? first.value}` : 'Mentodo')
    return w
  }
  w.setPadding(0, 0, 0, 0)
  const [W, H] = lockSize(family)
  const dc = new DrawContext()
  dc.size = new Size(W, H)
  dc.opaque = false
  dc.respectScreenScale = true
  const align = (auto) => (L.align === 'auto' ? auto : L.align)
  const valign = L.valign === 'auto' ? 'center' : L.valign
  const lineOf = (t, base, scale, weight, color, gap) => (scale && t ? { text: String(t), size: base * scale, weight, color, gap } : null)

  if (family === 'accessoryCircular') {
    w.addAccessoryWidgetBackground = true
    const it = first ? brief(first) : { label: 'Mentodo', value: '—' }
    const r = W / 2
    let inset = 5
    let items
    if (it.ratio != null) {
      // Anillo con el avance y la cifra dentro.
      inset += drawRing(dc, it.ratio, W) + 1
      items = [lineOf(it.value, 17, L.value, 'bold', WHITE), lineOf(it.label, 9, L.label, 'medium', DIM)]
    } else {
      items = [lineOf(it.label, 10, L.label, 'medium', DIM), lineOf(it.value, 19, L.value, 'bold', WHITE), lineOf(it.detail, 9, L.detail, 'medium', DIM)]
    }
    const widthAt = (y) => {
      const dy = Math.min(r - 1, Math.abs(y - r))
      return Math.max(10, 2 * Math.sqrt((r - inset) ** 2 - Math.min((r - inset) ** 2, dy * dy)) - 2)
    }
    drawLines(dc, items.filter(Boolean), W, H, { align: align('center'), valign, widthAt, padY: inset + 3 })
  } else {
    // Rectangular: un dato en grande (con su barra si la tiene) o hasta tres en filas.
    const items = stats.slice(0, 3).map(brief)
    const widthAt = () => W - 4
    if (items.length <= 1) {
      const it = items[0] || { label: 'Mentodo', value: '—' }
      const lines = [lineOf(String(it.label).toUpperCase(), 11, L.label, 'semibold', DIM), lineOf(first?.value ?? it.value, 24, L.value, 'bold', WHITE, 0)]
      if (L.detail && it.ratio != null) lines.push({ bar: true, height: 5 * L.detail, ratio: it.ratio, gap: 4 })
      else lines.push(lineOf(it.detail, 11, L.detail, 'medium', DIM, 1))
      drawLines(dc, lines.filter(Boolean), W, H, { align: align('left'), valign, widthAt })
    } else {
      // Filas: etiqueta a un lado y cifra al otro (sin etiqueta, la cifra sola).
      let ls = 13 * (L.label || 1)
      let vs = 14 * (L.value || 1)
      let rh = Math.max(L.label ? ls : 0, L.value ? vs : 0) * 1.25
      if (rh * items.length > H) {
        const k = H / (rh * items.length)
        ls *= k
        vs *= k
        rh *= k
      }
      const total = rh * items.length
      let y = valign === 'top' ? 0 : valign === 'bottom' ? H - total : (H - total) / 2
      const setAlign = (a) => (a === 'center' ? dc.setTextAlignedCenter() : a === 'right' ? dc.setTextAlignedRight() : dc.setTextAlignedLeft())
      for (const it of items) {
        if (L.label) {
          const size = fitSize(it.label, ls, W * (L.value ? 0.6 : 1) - 4, 'medium')
          dc.setFont(lockFont('medium', size))
          dc.setTextColor(DIM)
          setAlign(L.value ? 'left' : align('left'))
          dc.drawTextInRect(it.label, new Rect(2, y + (rh - size * 1.22) / 2, W - 4, size * 1.3))
        }
        if (L.value) {
          const size = fitSize(it.value, vs, W * (L.label ? 0.4 : 1) - 4, 'bold')
          dc.setFont(lockFont('bold', size))
          dc.setTextColor(WHITE)
          setAlign(L.label ? 'right' : align('left'))
          dc.drawTextInRect(it.value, new Rect(2, y + (rh - size * 1.22) / 2, W - 4, size * 1.3))
        }
        y += rh
      }
    }
  }
  const img = w.addImage(dc.getImage())
  img.centerAlignImage()
  return w
}

// ─── Arranque ───────────────────────────────────────────────────────────────
const family = config.widgetFamily || 'medium'
const res = await load()
const widget = build(res, family)
if (config.runsInWidget) {
  Script.setWidget(widget)
} else {
  // Al ejecutarlo dentro de Scriptable, enseña la vista previa en mediano.
  await widget.presentMedium()
}
Script.complete()
