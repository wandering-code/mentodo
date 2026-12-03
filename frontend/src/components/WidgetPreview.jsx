import { createContext, useContext } from 'react'
import { BASE_COLORS, DEFAULT_STYLE, mix, TEXT_SCALE, WIDGET_ACCENTS } from '../lib/widget'
import { cx } from './ui'

/* Vista previa del widget del iPhone. Sigue el mismo reparto que el script de
   Scriptable (backend/app/static/scriptable_widget.js): mismos tamaños, mismos
   bloques por fila y mismas filas por lista, para que lo que ves aquí sea lo que
   sale en la pantalla de inicio. La API manda los bloques ya redactados. */

const SIZES = {
  small: { w: 130, h: 130, cols: 1 },
  medium: { w: 310, h: 130, cols: 2 },
  large: { w: 310, h: 326, cols: 2 },
}
const PAD = 14
const GAP = 10

const Ctx = createContext(null)
const JUSTIFY = { left: 'flex-start', center: 'center', right: 'flex-end' }

function statHeight(b, L) {
  const parts = [L.label && 12 * L.label, L.value && 27 * L.value, L.detail && b.detail && 14 * L.detail].filter(Boolean)
  return parts.reduce((a, x) => a + x, 0) + 2 * (parts.length - 1) + (b.bar && L.detail ? 10 : 0)
}

/* Qué cabe en `left` puntos de alto (mismo cálculo que plan() del script) */
function plan(blocks, size, left, L) {
  const parts = []
  let i = 0
  const ROW_H = 15 * (L.value || 1) + 3
  const LIST_TITLE_H = L.label ? 13 * L.label + 3 : 0
  while (i < blocks.length && left > ROW_H + LIST_TITLE_H) {
    const gap = parts.length ? GAP : 0
    const b = blocks[i]
    if (b.kind === 'stat') {
      const group = []
      for (let j = i; j < blocks.length && blocks[j].kind === 'stat' && group.length < size.cols; j++) group.push(blocks[j])
      const h = Math.max(...group.map((g) => statHeight(g, L)))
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
const scaled = (L, k) => ({ ...L, label: L.label * k, value: L.value * k, detail: L.detail * k })

function Dot({ color, size = 6 }) {
  return <span className="inline-block shrink-0 rounded-full" style={{ width: size, height: size, background: color }} />
}

function Bar({ ratio, color, height = 6, width }) {
  const { P } = useContext(Ctx)
  return (
    <div className="relative shrink-0 overflow-hidden rounded-full" style={{ height, width: width ?? '100%', background: P.track }}>
      <div className="h-full rounded-full" style={{ width: `${Math.max(0, Math.min(1, ratio)) * 100}%`, background: color, transition: 'width .5s cubic-bezier(.32,.72,0,1)' }} />
    </div>
  )
}

function Stat({ b }) {
  const { L, P, tone } = useContext(Ctx)
  const line = { textAlign: L.align, justifyContent: JUSTIFY[L.align] }
  return (
    <div className="flex min-w-0 flex-1 flex-col" style={{ gap: 2 }}>
      {!!L.label && (
        <div className="flex items-center gap-1 truncate font-semibold uppercase" style={{ ...line, color: P.muted, fontSize: 10 * L.label, lineHeight: `${12 * L.label}px` }}>
          {b.dot && <Dot color={b.dot} size={7 * L.label} />}
          <span className="min-w-0 truncate">{b.label}</span>
        </div>
      )}
      {!!L.value && (
        <div className="truncate font-bold tracking-tight" style={{ ...line, color: tone(b.value_tone), fontSize: 22 * L.value, lineHeight: `${27 * L.value}px` }}>
          {b.value ?? '—'}
        </div>
      )}
      {!!L.detail && b.detail && (
        <div className="truncate" style={{ ...line, color: tone(b.detail_tone, P.muted), fontSize: 11 * L.detail, lineHeight: `${14 * L.detail}px` }}>
          {b.detail}
        </div>
      )}
      {b.bar && !!L.detail && (
        <div className="mt-0.5">
          <Bar ratio={b.bar.ratio} color={b.level === 'over' ? P.negative : P.accent} height={5 * L.detail + 1} />
        </div>
      )}
    </div>
  )
}

function List({ b, maxRows, gap = 3 }) {
  const { L, P, tone } = useContext(Ctx)
  const V = L.value || 1
  const D = L.detail
  const rows = (b.rows || []).slice(0, maxRows)
  return (
    <div className="flex flex-col" style={{ gap }}>
      {!!L.label && (
        <div className="flex items-center justify-between gap-2 font-semibold uppercase" style={{ color: P.muted, fontSize: 10 * L.label, lineHeight: `${13 * L.label}px` }}>
          <span className="truncate">{b.label}</span>
          {b.total && <span className="font-bold" style={{ fontSize: 11 * L.label }}>{b.total}</span>}
        </div>
      )}
      {!rows.length && <div style={{ color: P.muted, fontSize: 12 * V, lineHeight: `${15 * V}px` }}>{b.empty || 'Nada'}</div>}
      {rows.map((r, i) => (
        <div key={i} className="flex items-center" style={{ height: 15 * V, gap: 6 * V, fontSize: 13 * V, lineHeight: `${15 * V}px` }}>
          {r.dot && <Dot color={r.dot} size={6 * V} />}
          <span className={cx('min-w-0 flex-1 truncate', !r.strike && 'font-medium')} style={{ color: r.strike ? P.muted : P.text }}>
            {r.text}
          </span>
          {!!D && r.sub && (
            <span className="shrink-0 font-medium" style={{ fontSize: 10.5 * D, color: tone(r.sub_tone, P.muted) }}>
              {r.sub}
            </span>
          )}
          {r.bar && <Bar ratio={r.bar.ratio} color={r.bar.color || P.accent} height={5 * V} width={64} />}
          {r.right && (!r.right_small || !!D) && (
            <span className={cx('shrink-0', r.right_small ? 'font-medium' : 'font-semibold')} style={{ fontSize: r.right_small ? 10.5 * D : 12 * V, color: tone(r.right_tone, r.right_small ? P.muted : P.text) }}>
              {r.right}
            </span>
          )}
        </div>
      ))}
    </div>
  )
}

function worstLevel(blocks) {
  const levels = blocks.map((b) => b.level)
  return levels.includes('over') ? 'over' : levels.includes('warning') ? 'warning' : 'ok'
}

/* Claro u oscuro: el que tenga el widget o, en «automático», el que tenga ahora la app */
const modeOf = (style) => (style.theme !== 'auto' ? style.theme : document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light')

function palette(style, accentId) {
  const m = modeOf(style) === 'dark' ? 1 : 0
  const P = Object.fromEntries(Object.entries(BASE_COLORS).map(([k, v]) => [k, v[m]]))
  P.accent = (WIDGET_ACCENTS[accentId] || WIDGET_ACCENTS.bosque).colors[m]
  return { P, m }
}

export function WidgetPreview({ data, family, style = DEFAULT_STYLE, appAccent }) {
  const accentId = style.accent === 'app' ? appAccent : style.accent
  const { P, m } = palette(style, accentId)
  const tone = (t, fallback = P.text) => (t && P[t]) || fallback
  let L = {
    label: TEXT_SCALE[style.label_size],
    value: TEXT_SCALE[style.value_size],
    detail: TEXT_SCALE[style.detail_size],
    align: style.align === 'auto' ? (family === 'lock' ? 'center' : 'left') : style.align,
  }
  if (family === 'lock') return <LockPreview data={data} style={style} L={L} />

  const size = SIZES[family]
  const blocks = data.blocks
  const header = family !== 'small' && style.header !== false
  const time = new Date(data.generated_at).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })
  const room = size.h - (header ? 22 : family === 'small' ? 12 : 0)

  // Mismo reparto que el script (plan + ajuste «Espacio»)
  const space = style.space || 'compact'
  let lay = plan(blocks, size, room, L)
  if (space === 'grow') {
    let best = 1
    for (let k = 1.05; k <= 1.8001; k += 0.05) {
      const q = plan(blocks, size, room, scaled(L, k))
      if (q.left < 0 || q.parts.length !== lay.parts.length || q.rows.some((r, j) => r !== lay.rows[j])) break
      best = k
    }
    L = scaled(L, best)
    lay = plan(blocks, size, room, L)
  }
  let rowGap = 3
  let blockGap = GAP
  if (space === 'spread') {
    const rowGaps = lay.parts.reduce((a, p) => a + (p.list ? Math.max(0, p.shown - 1) + (L.label ? 1 : 0) : 0), 0)
    const blockGaps = lay.parts.length - 1
    let free = lay.left
    if (rowGaps) {
      const extra = Math.min(24, free / (rowGaps + blockGaps * 2))
      rowGap += extra
      free -= extra * rowGaps
    }
    if (blockGaps) blockGap += Math.min(60, free / blockGaps)
  }
  const out = lay.parts.map((p, k) =>
    p.group ? (
      <div key={k} className="flex items-start" style={{ gap: GAP }}>
        {p.group.map((g, j) => (
          <Stat key={j} b={g} />
        ))}
      </div>
    ) : (
      <List key={k} b={p.list} maxRows={p.maxRows} gap={rowGap} />
    ),
  )

  // Fondo: liso, degradado hacia el tono o «semáforo»
  let tint = null
  let amount = m ? 0.26 : 0.14
  if (style.background === 'gradient') tint = P.accent
  if (style.background === 'alert') {
    const lv = worstLevel(blocks)
    if (lv !== 'ok') {
      tint = BASE_COLORS[lv === 'over' ? 'negative' : 'warning'][m]
      amount = m ? 0.3 : 0.2
    }
  }
  const va = space === 'spread' && style.valign === 'auto' ? 'center' : style.valign
  const justify = va === 'top' ? 'flex-start' : va === 'center' ? 'center' : va === 'bottom' ? 'flex-end' : out.length > 1 ? 'space-between' : 'center'

  return (
    <Ctx.Provider value={{ L, P, tone }}>
      <div
        className="flex shrink-0 flex-col overflow-hidden rounded-[22px] shadow-[0_8px_30px_-12px_rgb(30_25_15/0.35)]"
        style={{
          width: size.w + PAD * 2,
          height: size.h + PAD * 2,
          padding: PAD,
          color: P.text,
          background: tint ? `linear-gradient(135deg, ${P.bg}, ${mix(P.bg, tint, amount)})` : P.bg,
          border: `1px solid ${m ? '#2c2b28' : '#e4e0d7'}`,
          fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif',
          transition: 'background .3s',
        }}
        aria-label={`Vista previa del widget ${family === 'small' ? 'pequeño' : family === 'medium' ? 'mediano' : 'grande'}`}
      >
        {header && (
          <div className="mb-2 flex h-[14px] items-center justify-between">
            <span className="text-[12px] font-bold" style={{ color: P.accent }}>
              {data.widgets.length > 1 ? data.name : 'Mentodo'}
            </span>
            <span className="text-[10px]" style={{ color: P.muted }}>
              {time}
            </span>
          </div>
        )}
        <div className="flex min-h-0 flex-1 flex-col" style={{ gap: blockGap, justifyContent: justify }}>
          {out}
        </div>
        {!header && family === 'small' && (
          <div className="text-right text-[9px]" style={{ color: P.muted }}>
            {time}
          </div>
        )}
      </div>
    </Ctx.Provider>
  )
}

// ─── Pantalla de bloqueo ──────────────────────────────────────────────────

// Mismo cálculo que el script (que la dibuja como imagen): ancho aproximado
// del texto para encoger lo que no quepa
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
const WEIGHT = { medium: 500, semibold: 600, bold: 700 }

/* Coloca las líneas como drawLines del script: apiladas, alineadas y encogidas si no caben */
function placeLines(items, W, H, align, valign, widthAt, padY = 0) {
  let heights = items.map((it) => (it.bar ? it.height : it.size * 1.22))
  let gaps = items.map((it, k) => (k ? (it.gap ?? 1) : 0))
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
  return items.map((it, k) => {
    y += gaps[k]
    const h = heights[k]
    const avail = widthAt(y + h / 2)
    const x0 = (W - avail) / 2
    const top = y
    y += h
    if (it.bar)
      return (
        <div key={k} className="absolute overflow-hidden rounded-full bg-white/25" style={{ top, left: x0, width: avail, height: h }}>
          <div className="h-full rounded-full bg-white" style={{ width: `${Math.min(1, Math.max(0, it.ratio)) * 100}%` }} />
        </div>
      )
    const size = fitSize(it.text, it.size, avail, it.weight)
    return (
      <div
        key={k}
        className={cx('absolute overflow-hidden whitespace-nowrap', it.dim && 'opacity-70')}
        style={{ top: top + (h - size * 1.22) / 2, left: x0, width: avail, fontSize: size, lineHeight: `${size * 1.22}px`, fontWeight: WEIGHT[it.weight], textAlign: align }}
      >
        {it.text}
      </div>
    )
  })
}

const brief = (b) => ({ label: b.label || '', value: b.short ?? b.value ?? '—', full: b.value ?? '—', detail: b.detail, ratio: b.ring ?? null })

/* Los tres huecos de la pantalla de bloqueo, en blanco sobre un fondo oscuro (iOS los tiñe) */
function LockPreview({ data, style, L }) {
  const stats = data.blocks.filter((b) => b.kind === 'stat')
  const first = stats[0]
  const one = first ? brief(first) : { label: 'Mentodo', value: '—', full: '—' }
  const rows = stats.slice(0, 3).map(brief)
  const alignOr = (auto) => (style.align === 'auto' ? auto : style.align)
  const valign = style.valign === 'auto' ? 'center' : style.valign
  const lineOf = (t, base, scale, weight, dim, gap) => (scale && t ? { text: String(t), size: base * scale, weight, dim, gap } : null)

  // Circular (72 pt, como un iPhone de 6,1")
  const C = 72
  const r = C / 2
  const ring = one.ratio != null
  const stroke = Math.max(4, C * 0.07)
  const inset = 5 + (ring ? stroke + 1 : 0)
  const circleItems = (
    ring
      ? [lineOf(one.value, 17, L.value, 'bold', false), lineOf(one.label, 9, L.label, 'medium', true)]
      : [lineOf(one.label, 10, L.label, 'medium', true), lineOf(one.value, 19, L.value, 'bold', false), lineOf(one.detail, 9, L.detail, 'medium', true)]
  ).filter(Boolean)
  const chord = (y) => {
    const dy = Math.min(r - 1, Math.abs(y - r))
    return Math.max(10, 2 * Math.sqrt((r - inset) ** 2 - Math.min((r - inset) ** 2, dy * dy)) - 2)
  }

  // Rectangular (160 × 72)
  const RW = 160
  const RH = 72
  let rect
  if (rows.length <= 1) {
    const items = [lineOf(one.label.toUpperCase(), 11, L.label, 'semibold', true), lineOf(one.full, 24, L.value, 'bold', false, 0)]
    if (L.detail && one.ratio != null) items.push({ bar: true, height: 5 * L.detail, ratio: one.ratio, gap: 4 })
    else items.push(lineOf(one.detail, 11, L.detail, 'medium', true, 1))
    rect = placeLines(items.filter(Boolean), RW, RH, alignOr('left'), valign, () => RW - 4)
  } else {
    let ls = 13 * (L.label || 1)
    let vs = 14 * (L.value || 1)
    let rh = Math.max(L.label ? ls : 0, L.value ? vs : 0) * 1.25
    if (rh * rows.length > RH) {
      const k = RH / (rh * rows.length)
      ls *= k
      vs *= k
      rh *= k
    }
    const total = rh * rows.length
    const y0 = valign === 'top' ? 0 : valign === 'bottom' ? RH - total : (RH - total) / 2
    rect = rows.map((it, k) => (
      <div key={k} className="absolute flex items-center gap-2" style={{ top: y0 + k * rh, left: 2, right: 2, height: rh, justifyContent: L.label && L.value ? 'space-between' : JUSTIFY[alignOr('left')] }}>
        {!!L.label && (
          <span className="truncate font-medium opacity-70" style={{ fontSize: fitSize(it.label, ls, RW * (L.value ? 0.6 : 1) - 4, 'medium') }}>
            {it.label}
          </span>
        )}
        {!!L.value && (
          <span className="whitespace-nowrap font-bold" style={{ fontSize: fitSize(it.value, vs, RW * (L.label ? 0.4 : 1) - 4, 'bold') }}>
            {it.value}
          </span>
        )}
      </div>
    ))
  }

  return (
    <div
      className="flex w-[300px] flex-col items-center gap-3 rounded-[28px] px-4 py-5 text-white"
      style={{ background: 'linear-gradient(160deg, #4a5a4e, #161a17)', fontFamily: '-apple-system, BlinkMacSystemFont, system-ui, sans-serif' }}
      aria-label="Vista previa de la pantalla de bloqueo"
    >
      <span className="max-w-full truncate text-[13px] font-semibold opacity-80">{first ? `${first.label} ${one.value}` : 'Mentodo'}</span>
      <span className="text-[56px] font-bold leading-none tracking-tight opacity-90">{new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}</span>
      <div className="flex w-full items-center justify-between gap-3">
        <div className="relative shrink-0 rounded-full bg-white/15" style={{ width: C, height: C }}>
          {ring && (
            <svg viewBox={`0 0 ${C} ${C}`} className="absolute inset-0 -rotate-90">
              <circle cx={r} cy={r} r={r - stroke / 2 - 1} fill="none" stroke="white" strokeOpacity={0.25} strokeWidth={stroke} />
              <circle cx={r} cy={r} r={r - stroke / 2 - 1} fill="none" stroke="white" strokeWidth={stroke} strokeLinecap="round" pathLength={100} strokeDasharray={`${Math.min(1, one.ratio) * 100} 100`} />
            </svg>
          )}
          {placeLines(circleItems, C, C, alignOr('center'), valign, chord, inset + 3)}
        </div>
        <div className="relative shrink-0" style={{ width: RW, height: RH }}>
          {rect}
        </div>
      </div>
    </div>
  )
}
