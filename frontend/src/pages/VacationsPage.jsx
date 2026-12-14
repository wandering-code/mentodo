import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router'
import { addDays, addMonths, endOfMonth, startOfMonth, startOfWeek } from 'date-fns'
import { ArrowRightLeft, CalendarOff, ChevronLeft, ChevronRight, Plus, Trash2, TreePalm, User, Users } from 'lucide-react'
import { useStore } from '../lib/store'
import { fmt } from '../lib/dates'
import { dateOf, dayKey, useFestivos, WEEKDAYS_SHORT } from '../lib/hours'
import {
  activeTeams, allowanceFor, baseFor, carryInto, daysOf, daysOffByDay, dayOffScope, indexByDay, isWorkday, overlaps, peopleOf, personHex, STATUSES, statusName, vacationsOn,
  spentIn, touchesYear, vacSettings, withDaysOff, workdaysIn, yearCount,
} from '../lib/vacations'
import { Block, Button, cx, IconButton, Input, Modal, SectionIcon } from '../components/ui'
import { PageHeader } from '../components/PageHeader'
import { SECTIONS } from '../lib/sections'
import { colorHex } from '../lib/palette'

const MENTA = colorHex(SECTIONS.vacaciones.color)

/* Vacaciones: el año entero de un vistazo, con las tuyas y las de tu equipo.
   Tocar un día libre empieza a marcar un periodo (el segundo toque lo
   cierra); tocar uno de tus periodos o un festivo propio lo abre para
   cambiarlo. Los festivos propios (p. ej. los que da la empresa) pueden ser
   solo tuyos o de un equipo, y cuentan igual que los de la comunidad. */

const RED = 'var(--tc-rojo)'
// Coincidencias: un contorno neutro, que no se confunda con el color de nadie
const CLASH = 'var(--ink)'

/* Cómo se pinta cada estado: confirmada sólida, pedida a rayas, posible
   solo el contorno (lo menos «firme»). */
export function statusStyle(color, status) {
  const c = personHex(color)
  if (status === 'confirmada') return { background: c }
  if (status === 'pedida') return { background: `repeating-linear-gradient(-45deg, ${c} 0 3px, color-mix(in oklab, ${c} 30%, transparent) 3px 6px)` }
  return { background: `color-mix(in oklab, ${c} 18%, transparent)`, boxShadow: `inset 0 0 0 1.5px ${c}` }
}

function Swatch({ color, status, className }) {
  return <span className={cx('inline-block h-2.5 w-4 shrink-0 rounded-[3px]', className)} style={statusStyle(color, status)} />
}

/* «3–14 ago» · «28 jul – 8 ago» · «5 ago» */
export function shortRange(a, b) {
  const s = dateOf(a)
  const e = dateOf(b)
  if (a === b) return fmt(s, 'd MMM')
  if (a.slice(0, 7) === b.slice(0, 7)) return `${fmt(s, 'd')}–${fmt(e, 'd MMM')}`
  return `${fmt(s, 'd MMM')} – ${fmt(e, a.slice(0, 4) === b.slice(0, 4) ? 'd MMM' : 'd MMM yyyy')}`
}

const VIEWS = [
  { id: 'year', name: 'Año' },
  { id: '3m', name: '3 meses' },
  { id: '1m', name: 'Mes' },
]
const VIEW_KEY = 'mentodo:vacaciones-vista'

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`

function Month({ first, byDay, people, holidays, offByDay, today, sel, onDay, onHover, focus, big, onTitle }) {
  const last = dayKey(endOfMonth(first))
  const firstKey = dayKey(first)
  const cells = []
  for (let d = startOfWeek(first, { weekStartsOn: 1 }); cells.length < 42; d = addDays(d, 1)) {
    const k = dayKey(d)
    if (cells.length % 7 === 0 && k > last) break
    cells.push(k)
  }
  const inSel = (k) => sel && k >= (sel.start < sel.end ? sel.start : sel.end) && k <= (sel.start < sel.end ? sel.end : sel.start)
  const byId = Object.fromEntries(people.map((p) => [p.id, p]))
  return (
    <section id={`mes-${firstKey.slice(0, 7)}`} className="scroll-mt-20 rounded-2xl border border-line bg-surface p-2.5 shadow-soft sm:p-3">
      <h3 className="mb-1.5 px-1">
        {big ? (
          <span className="text-[16px] font-semibold capitalize tracking-[-0.01em]">{fmt(first, 'MMMM yyyy')}</span>
        ) : (
          <button type="button" onClick={onTitle} title="Ver solo este mes" className="-mx-1 rounded-md px-1 text-[14px] font-semibold capitalize tracking-[-0.01em] hover:bg-hover">
            {fmt(first, 'MMMM')}
          </button>
        )}
      </h3>
      <div className="grid grid-cols-7 gap-0.5">
        {WEEKDAYS_SHORT.map((w) => (
          <div key={w} className={cx('pb-1 text-center font-medium text-faint', big ? 'text-[12px]' : 'text-[10.5px]')}>
            {w}
          </div>
        ))}
        {cells.map((k) => {
          const inMonth = k >= firstKey && k <= last
          if (!inMonth) return <div key={k} />
          const list = (byDay[k] || []).filter((v) => byId[v.user_id])
          const weekend = !isWorkday(k, new Set()) // sábado o domingo
          const fest = holidays.has(k)
          // En fines de semana y festivos no se pinta nada: no gastan días
          // aunque caigan dentro de unas vacaciones (el título sí lo dice)
          const shown = weekend || fest ? [] : list
          const clash = new Set(shown.map((v) => v.user_id)).size > 1
          const own = offByDay[k] || []
          const picked = inSel(k)
          const title = [
            fmt(dateOf(k), "EEEE d 'de' MMMM"),
            own.length ? own.map((d) => `festivo${d.name ? `: ${d.name}` : ''}`).join(', ') : fest ? 'festivo' : null,
            ...list.map((v) => `${byId[v.user_id].me ? 'Tú' : byId[v.user_id].name}: ${statusName(v.status).toLowerCase()}${v.note ? ` (${v.note})` : ''}`),
          ]
            .filter(Boolean)
            .join(' · ')
          return (
            <button
              key={k}
              type="button"
              title={title}
              onClick={() => onDay(k)}
              onMouseEnter={() => onHover(k)}
              className={cx(
                'relative flex flex-col items-center justify-start gap-1 rounded-lg pt-1.5 transition-colors', big ? 'h-16 sm:h-20' : 'h-11',
                picked ? 'bg-accent-soft' : own.length ? 'bg-sunken hover:bg-hover' : weekend ? 'bg-[color-mix(in_oklab,var(--sunken)_32%,transparent)] hover:bg-hover' : 'hover:bg-hover',
                focus === k && 'ring-2 ring-accent',
              )}
              style={clash && !picked ? { boxShadow: `inset 0 0 0 1.5px ${CLASH}` } : undefined}
            >
              <span
                className={cx(
                  big ? 'text-[15px] tabular-nums leading-none' : 'text-[12.5px] tabular-nums leading-none',
                  k === today ? 'grid size-5 place-items-center rounded-full bg-accent font-semibold text-accent-ink' : weekend || fest ? 'text-faint' : 'text-ink',
                  fest && k !== today && 'underline decoration-dotted underline-offset-2',
                )}
              >
                {Number(k.slice(8))}
              </span>
              <span className={cx('flex w-full flex-col gap-[2px]', big ? 'px-1.5 sm:px-2.5' : 'px-1')}>
                {shown.slice(0, 3).map((v) => (
                  <span key={v.id} className={cx('block rounded-full', big ? 'h-[7px]' : 'h-[5px]')} style={statusStyle(byId[v.user_id].color, v.status)} />
                ))}
              </span>
            </button>
          )
        })}
      </div>
    </section>
  )
}

function Editor({ open, onClose, draft, people, byDay, holidays }) {
  const s = useStore()
  const [form, setForm] = useState(draft)
  // Se queda con el último borrador al cerrar: así no se vacía durante la animación
  useEffect(() => {
    if (draft) setForm(draft)
  }, [draft])
  // Evita crear dos veces con un doble toque
  const busy = useRef(false)
  useEffect(() => {
    if (draft) busy.current = false
  }, [draft])
  if (!form) return null
  const editing = !!form.id
  const isOff = form.kind === 'festivo'
  const start = form.start <= form.end ? form.start : form.end
  const end = form.start <= form.end ? form.end : form.start
  const n = workdaysIn({ start, end }, holidays)
  const total = daysOf({ start, end }).length
  // Con quién coincide (sin contarte a ti)
  const mates = new Map()
  for (const k of daysOf({ start, end }))
    for (const v of byDay[k] || []) if (v.user_id !== s.user.id) mates.set(v.user_id, (mates.get(v.user_id) || 0) + 1)
  const name = (id) => people.find((p) => p.id === id)?.name || 'Alguien'

  const save = async () => {
    if (busy.current) return
    busy.current = true
    if (isOff) {
      const body = { start, end, name: form.name.trim(), team_id: form.team_id ?? null }
      if (editing) s.updateDayOff(form.id, body)
      else await s.createDayOff(body)
      return onClose()
    }
    const body = { start, end, status: form.status, note: form.note.trim(), prev_year: !!form.prev_year }
    if (editing) s.updateVacation(form.id, body)
    else await s.createVacation(body)
    onClose()
  }
  // Al cambiar entre vacaciones y festivo se quedan las fechas
  const setKind = (kind) =>
    setForm(kind === 'festivo' ? { kind, start: form.start, end: form.end, name: form.note || '', team_id: null } : { start: form.start, end: form.end, status: 'posible', note: form.name || '' })
  const teams = activeTeams(s.user, s.teams)
  const scopes = [{ id: null, name: 'Solo para mí', icon: User }, ...teams.map((t) => ({ id: t.id, name: t.name, icon: Users }))]
  const field = 'mt-1 h-10 w-full rounded-lg border border-line bg-surface px-2.5 text-[14.5px] outline-none focus:border-[color-mix(in_oklab,var(--accent)_55%,var(--line))]'

  return (
    <Modal open={open} onClose={onClose}>
      <h2 className="flex items-center gap-2 text-[17px] font-semibold tracking-[-0.01em]">
        {isOff ? <CalendarOff size={18} className="text-accent" /> : <TreePalm size={18} className="text-accent" />}
        {isOff ? (editing ? 'Festivo' : 'Nuevo festivo') : editing ? 'Tus vacaciones' : 'Nuevas vacaciones'}
      </h2>
      {!editing && (
        <div className="mt-3 inline-flex rounded-xl bg-sunken p-1">
          {[
            { id: 'vacaciones', name: 'Vacaciones' },
            { id: 'festivo', name: 'Festivo' },
          ].map((k) => (
            <button
              key={k.id}
              type="button"
              onClick={() => (k.id === 'festivo') !== isOff && setKind(k.id)}
              className={cx('h-8 rounded-lg px-3 text-[13px] transition-colors', (k.id === 'festivo') === isOff ? 'bg-surface font-medium text-ink shadow-soft' : 'text-muted hover:text-ink')}
            >
              {k.name}
            </button>
          ))}
        </div>
      )}
      <div className="mt-4 grid grid-cols-2 gap-3">
        <label className="text-[13px] text-muted">
          Desde
          <input type="date" value={form.start} onChange={(e) => e.target.value && setForm({ ...form, start: e.target.value })} className={field} />
        </label>
        <label className="text-[13px] text-muted">
          Hasta
          <input type="date" value={form.end} onChange={(e) => e.target.value && setForm({ ...form, end: e.target.value })} className={field} />
        </label>
      </div>
      {isOff ? (
        <p className="mt-2 text-[12.5px] text-muted">
          {plural(total, 'día', 'días')} · no gastan vacaciones y en Horas tienen jornada 0
        </p>
      ) : (
        <p className="mt-2 text-[12.5px] text-muted">
          {plural(n, 'día laborable', 'días laborables')}
          {total !== n && <span className="text-faint"> · {plural(total, 'día', 'días')} en total</span>}
        </p>
      )}
      {isOff ? (
        <>
          <label className="mt-4 block text-[13px] text-muted">
            Nombre <span className="text-faint">(opcional)</span>
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && save()} placeholder="Cierre de Navidad, día de la empresa…" maxLength={120} className="mt-1" />
          </label>
          <div className="mt-4 text-[13px] text-muted">Para quién</div>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {scopes.map((sc) => (
              <button
                key={sc.id ?? 'yo'}
                type="button"
                onClick={() => setForm({ ...form, team_id: sc.id })}
                className={cx(
                  'flex items-center gap-2 rounded-xl border px-3 py-2 text-[14px] transition-colors',
                  (form.team_id ?? null) === sc.id ? 'border-[color-mix(in_oklab,var(--accent)_50%,var(--line))] bg-accent-soft font-medium' : 'border-line hover:bg-hover',
                )}
              >
                <sc.icon size={15} className="text-muted" /> {sc.id == null ? sc.name : `Equipo «${sc.name}»`}
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-[12px] text-faint">
            {form.team_id != null ? 'Lo verán todos los del equipo (con un aviso) y cualquiera podrá cambiarlo.' : teams.length ? 'Solo lo ves tú.' : (
              <>
                Solo lo ves tú.{' '}
                <Link to="/ajustes#equipo" className="underline underline-offset-4 hover:text-muted">
                  Crea un equipo
                </Link>{' '}
                para ponerlo a todos.
              </>
            )}
          </p>
        </>
      ) : (
        <>
      {mates.size > 0 && (
        <p className="mt-1 text-[12.5px]" style={{ color: RED }}>
          Coincide con {[...mates].map(([id, d]) => `${name(id)} (${plural(d, 'día', 'días')})`).join(', ')}
        </p>
      )}

      <div className="mt-4 text-[13px] text-muted">Estado</div>
      <div className="mt-1.5 grid gap-1.5 sm:grid-cols-3">
        {STATUSES.map((st) => (
          <button
            key={st.id}
            type="button"
            onClick={() => setForm({ ...form, status: st.id })}
            className={cx(
              'flex flex-col items-start gap-1 rounded-xl border px-3 py-2 text-left transition-colors',
              form.status === st.id ? 'border-[color-mix(in_oklab,var(--accent)_50%,var(--line))] bg-accent-soft' : 'border-line hover:bg-hover',
            )}
          >
            <span className="flex items-center gap-2 text-[14px] font-medium">
              <Swatch color={vacSettings(s.user).color} status={st.id} /> {st.name}
            </span>
            <span className="text-[11.5px] leading-snug text-muted">{st.hint}</span>
          </button>
        ))}
      </div>

      {(() => {
        const e = Number(end.slice(0, 4))
        const inEnd = workdaysIn({ start, end }, holidays, e)
        return (
          <>
            <div className="mt-4 text-[13px] text-muted">
              {start.slice(0, 4) === end.slice(0, 4) ? 'Se gastan de' : `Los días de ${e} se gastan de`}
            </div>
            <div className="mt-1.5 inline-flex rounded-xl bg-sunken p-1">
              {[
                { v: false, name: String(e) },
                { v: true, name: `${e - 1} (arrastre)` },
              ].map((o) => (
                <button
                  key={o.name}
                  type="button"
                  onClick={() => setForm({ ...form, prev_year: o.v })}
                  className={cx('h-8 rounded-lg px-3 text-[13px] tabular-nums transition-colors', !!form.prev_year === o.v ? 'bg-surface font-medium text-ink shadow-soft' : 'text-muted hover:text-ink')}
                >
                  {o.name}
                </button>
              ))}
            </div>
            {form.prev_year && <p className="mt-1.5 text-[12px] text-faint">{plural(inEnd, 'día', 'días')} de {e} cuentan como días de {e - 1}, no de {e}.</p>}
          </>
        )
      })()}

      <label className="mt-4 block text-[13px] text-muted">
        Nota <span className="text-faint">(opcional)</span>
        <Input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && save()} placeholder="Japón, puente, boda de…" maxLength={200} className="mt-1" />
      </label>
        </>
      )}

      <div className="mt-5 flex items-center gap-2">
        {editing && (
          <Button
            variant="danger"
            onClick={() => {
              isOff ? s.deleteDayOff(form.id) : s.deleteVacation(form.id)
              onClose()
            }}
          >
            <Trash2 size={15} /> Quitar
          </Button>
        )}
        <span className="flex-1" />
        <Button variant="ghost" onClick={onClose}>
          Cancelar
        </Button>
        <Button variant="primary" onClick={save}>
          {editing ? 'Guardar' : 'Añadir'}
        </Button>
      </div>
    </Modal>
  )
}

/* Pasar días de un año a otro: los que te sobraron del anterior a este, y
   de este al siguiente. `left(y)` = los que quedan en `y` sin contar los que
   ya salen hacia el siguiente. */
function CarryEditor({ open, onClose, year, st, left }) {
  const s = useStore()
  const [vals, setVals] = useState({})
  useEffect(() => {
    if (open) setVals({ [year]: String(carryInto(st, year)), [year + 1]: String(carryInto(st, year + 1)) })
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps
  const num = (v) => {
    const n = Number(String(v).replace(',', '.'))
    return Number.isFinite(n) && n >= 0 && n <= 365 ? Math.round(n) : null
  }
  const ok = num(vals[year]) != null && num(vals[year + 1]) != null
  const save = () => {
    if (!ok) return
    const carry = { ...st.carry, [year]: num(vals[year]), [year + 1]: num(vals[year + 1]) }
    for (const k of Object.keys(carry)) if (!carry[k]) delete carry[k]
    s.updateMe({ prefs: { vacations: { ...(s.user.prefs?.vacations || {}), carry } } })
    onClose()
  }
  const row = (to) => {
    const from = to - 1
    // Lo que entra en `from` según lo que pone ahora la fila de arriba
    const avail = left(from, from === year ? (num(vals[year]) ?? carryInto(st, year)) : undefined)
    return (
      <div className="rounded-xl border border-line p-3">
        <div className="flex items-center gap-3">
          <span className="flex-1 text-[14.5px] font-medium tabular-nums">
            De {from} a {to}
          </span>
          <input
            inputMode="numeric"
            value={vals[to] ?? ''}
            onChange={(e) => setVals({ ...vals, [to]: e.target.value })}
            onFocus={(e) => e.target.select()}
            onKeyDown={(e) => e.key === 'Enter' && save()}
            aria-label={`Días que pasan de ${from} a ${to}`}
            className={cx(
              'h-9 w-16 rounded-lg border bg-surface px-2 text-right text-[14.5px] tabular-nums outline-none focus:border-[color-mix(in_oklab,var(--accent)_55%,var(--line))]',
              num(vals[to]) == null ? 'border-[var(--tc-rojo)]' : 'border-line',
            )}
          />
          <span className="text-[13px] text-faint">días</span>
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 text-[12.5px] text-muted">
          {avail > 0 ? `En ${from} te ${avail === 1 ? 'queda' : 'quedan'} ${plural(avail, 'día', 'días')} sin gastar` : `En ${from} no te queda ningún día sin gastar`}
          {avail > 0 && num(vals[to]) !== avail && (
            <button type="button" onClick={() => setVals({ ...vals, [to]: String(avail) })} className="font-medium text-accent underline-offset-4 hover:underline">
              {avail === 1 ? 'Pasarlo' : `Pasar los ${avail}`}
            </button>
          )}
        </div>
      </div>
    )
  }
  return (
    <Modal open={open} onClose={onClose}>
      <h2 className="flex items-center gap-2 text-[17px] font-semibold tracking-[-0.01em]">
        <ArrowRightLeft size={18} className="text-accent" /> Arrastrar días
      </h2>
      <p className="mt-1 text-[13px] text-muted">Los días que pasas se suman al año al que van y se restan del que salen.</p>
      <div className="mt-4 flex flex-col gap-2.5">
        {row(year)}
        {row(year + 1)}
      </div>
      <div className="mt-5 flex items-center justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>
          Cancelar
        </Button>
        <Button variant="primary" onClick={save} disabled={!ok}>
          Guardar
        </Button>
      </div>
    </Modal>
  )
}

function Counter({ c, allowance, year, color, st, onCarry }) {
  const cin = carryInto(st, year)
  const cout = carryInto(st, year + 1)
  const used = c.enjoyed + c.confirmed + c.requested
  const scale = Math.max(allowance, used + c.possible, 1)
  const seg = (n, status, extra) => n > 0 && <span className={cx('block h-full', extra)} style={{ width: `${(n / scale) * 100}%`, ...statusStyle(color, status) }} />
  const over = c.left < 0
  return (
    // Los días que quedan, en el color de la sección (como Hoy, Semana…)
    <section className="entra mt-5 rounded-2xl p-4 sm:p-5" style={{ '--entra-espera': '60ms', background: `color-mix(in oklab, ${MENTA} 14%, var(--surface))` }}>
      <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
        <div>
          <div className="text-[12.5px] font-medium text-muted">{over ? 'Te pasas' : 'Te quedan'}</div>
          <div className="text-[34px] font-semibold leading-none tracking-[-0.03em] tabular-nums" style={over ? { color: RED } : undefined}>
            {Math.abs(c.left)} <span className="text-[16px] font-medium text-muted">{Math.abs(c.left) === 1 ? 'día' : 'días'}</span>
          </div>
          <div className="mt-1 text-[12.5px] text-faint">
            de {allowance} en {year}
            {(cin > 0 || cout > 0) && (
              <span>
                {' '}
                ({baseFor(st, year)}
                {cin > 0 && ` + ${cin} de ${year - 1}`}
                {cout > 0 && ` − ${cout} a ${year + 1}`})
              </span>
            )}{' '}
            ·{' '}
            <Link to="/ajustes#vacaciones" className="underline-offset-4 hover:text-muted hover:underline">
              cambiar
            </Link>{' '}
            ·{' '}
            <button type="button" onClick={onCarry} className="underline-offset-4 hover:text-muted hover:underline">
              arrastrar días
            </button>
          </div>
        </div>
        {c.possible > 0 && (
          <div className="text-[12.5px] text-muted">
            Si confirmas las posibles: <span className="font-medium text-ink tabular-nums">{c.leftIfAll < 0 ? `te pasas ${-c.leftIfAll}` : `te quedan ${c.leftIfAll}`}</span>
          </div>
        )}
      </div>
      <div className="mt-4 flex h-2.5 gap-[2px] overflow-hidden rounded-full bg-[color-mix(in_oklab,var(--surface)_65%,transparent)]">
        {seg(c.enjoyed, 'confirmada', 'opacity-60')}
        {seg(c.confirmed, 'confirmada')}
        {seg(c.requested, 'pedida')}
        {seg(c.possible, 'posible')}
      </div>
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-[12.5px] text-muted">
        <span className="flex items-center gap-1.5">
          <Swatch color={color} status="confirmada" className="opacity-60" /> Disfrutados <b className="font-medium text-ink tabular-nums">{c.enjoyed}</b>
        </span>
        <span className="flex items-center gap-1.5">
          <Swatch color={color} status="confirmada" /> Confirmados <b className="font-medium text-ink tabular-nums">{c.confirmed}</b>
        </span>
        <span className="flex items-center gap-1.5">
          <Swatch color={color} status="pedida" /> Pedidos <b className="font-medium text-ink tabular-nums">{c.requested}</b>
        </span>
        <span className="flex items-center gap-1.5">
          <Swatch color={color} status="posible" /> Posibles <b className="font-medium text-ink tabular-nums">{c.possible}</b>
        </span>
      </div>
    </section>
  )
}

function PeriodRow({ v, person, holidays, year, onOpen }) {
  const total = spentIn(v, holidays, null, person.me)
  const n = spentIn(v, holidays, year, person.me)
  const Tag = onOpen ? 'button' : 'div'
  return (
    <Tag {...(onOpen ? { type: 'button', onClick: onOpen } : {})} className={cx('flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left', onOpen && 'hover:bg-hover')}>
      <Swatch color={person.color} status={v.status} />
      <span className="min-w-0 flex-1">
        <span className="text-[14.5px] font-medium">{shortRange(v.start, v.end)}</span>
        {v.note && <span className="ml-2 text-[13px] text-muted">{v.note}</span>}
      </span>
      <span className="shrink-0 text-[12px] text-muted">{statusName(v.status)}</span>
      <span className="flex min-w-14 shrink-0 flex-col items-end text-right text-[12.5px] leading-tight tabular-nums text-faint">
        {plural(total, 'día', 'días')}
        {/* De dónde salen: arrastre del año anterior, o la parte de este año */}
        {v.prev_year && Number(v.end.slice(0, 4)) === year ? (
          <span className="text-[11px]">{n ? `${total - n} de ${year - 1}` : `de ${year - 1}`}</span>
        ) : (
          n !== total && <span className="text-[11px]">{n} de {year}</span>
        )}
      </span>
    </Tag>
  )
}

function DayOffRow({ d, teams, holidays, year, onOpen }) {
  // Laborables que no son festivo de la comunidad (los que de verdad «regala»)
  const n = daysOf(d).filter((k) => k.startsWith(String(year)) && isWorkday(k, holidays.base)).length
  return (
    <button type="button" onClick={onOpen} className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left hover:bg-hover">
      <span className="inline-block h-2.5 w-4 shrink-0 rounded-[3px] bg-sunken ring-1 ring-inset ring-line" />
      <span className="min-w-0 flex-1">
        <span className="text-[14.5px] font-medium">{shortRange(d.start, d.end)}</span>
        {d.name && <span className="ml-2 text-[13px] text-muted">{d.name}</span>}
      </span>
      <span className="flex shrink-0 items-center gap-1 text-[12px] text-muted">
        {d.team_id == null ? <User size={12} /> : <Users size={12} />} {dayOffScope(d, teams)}
      </span>
      <span className="w-14 shrink-0 text-right text-[12.5px] tabular-nums text-faint">{plural(n, 'día', 'días')}</span>
    </button>
  )
}

export function VacationsPage() {
  const s = useStore()
  const user = s.user
  const [params, setParams] = useSearchParams()
  const focusKey = params.get('d')
  // Vista del calendario (se recuerda en este dispositivo) y el mes desde el que se mira
  const [view, setViewState] = useState(() => {
    try {
      return VIEWS.some((v) => v.id === localStorage.getItem(VIEW_KEY)) ? localStorage.getItem(VIEW_KEY) : 'year'
    } catch {
      return 'year'
    }
  })
  const setView = (v) => {
    setViewState(v)
    try {
      localStorage.setItem(VIEW_KEY, v)
    } catch {}
  }
  const [anchor, setAnchor] = useState(() => startOfMonth(focusKey ? dateOf(focusKey) : new Date()))
  const year = anchor.getFullYear()
  const months = view === 'year' ? Array.from({ length: 12 }, (_, m) => new Date(year, m, 1)) : Array.from({ length: view === '3m' ? 3 : 1 }, (_, i) => addMonths(anchor, i))
  const step = (dir) => setAnchor(addMonths(anchor, dir * (view === 'year' ? 12 : 1)))
  const thisMonth = startOfMonth(new Date())
  const atNow = view === 'year' ? year === thisMonth.getFullYear() : +anchor === +thisMonth
  const label =
    view === 'year'
      ? String(year)
      : view === '1m'
        ? fmt(anchor, 'MMMM yyyy')
        : (() => {
            const end = addMonths(anchor, 2)
            return end.getFullYear() === year ? `${fmt(anchor, 'MMM')} – ${fmt(end, 'MMM yyyy')}` : `${fmt(anchor, 'MMM yyyy')} – ${fmt(end, 'MMM yyyy')}`
          })()
  const [sel, setSel] = useState(null) // { start, end } mientras se marca un periodo
  const [draft, setDraft] = useState(null)
  const [carrying, setCarrying] = useState(false)
  const [hiddenPeople, setHiddenPeople] = useState(() => new Set())
  const today = dayKey(new Date())
  const st = vacSettings(user)
  const fest = useFestivos(st.region, [year - 1, year, year + 1])
  const daysOff = useMemo(() => Object.values(s.daysOff), [s.daysOff])
  const offByDay = useMemo(() => daysOffByDay(daysOff), [daysOff])
  // Los de la comunidad y los propios, juntos (y los de la comunidad aparte)
  const holidays = useMemo(() => Object.assign(withDaysOff(fest, daysOff), { base: fest }), [fest, daysOff])
  const scrolled = useRef(false)

  useEffect(() => {
    s.loadTeams()
    s.loadVacations()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Enlace desde un aviso o desde Horas: ir a ese mes
  useEffect(() => {
    if (!focusKey || scrolled.current) return
    scrolled.current = true
    setTimeout(() => document.getElementById(`mes-${focusKey.slice(0, 7)}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 200)
  }, [focusKey])

  useEffect(() => {
    if (!sel) return
    const onKey = (e) => e.key === 'Escape' && setSel(null)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [sel])

  const people = useMemo(() => peopleOf(user, s.teams), [user, s.teams])
  const visiblePeople = people.filter((p) => !hiddenPeople.has(p.id))
  const all = useMemo(() => Object.values(s.vacations), [s.vacations])
  const hiddenKey = [...hiddenPeople].join(',')
  const byDay = useMemo(() => indexByDay(all.filter((v) => !hiddenPeople.has(v.user_id))), [all, hiddenKey]) // eslint-disable-line react-hooks/exhaustive-deps
  const allByDay = useMemo(() => indexByDay(all), [all])
  const inYear = (v) => touchesYear(v, year)
  const mine = all.filter((v) => v.user_id === user.id)
  const count = yearCount(mine.filter(inYear), holidays, year, allowanceFor(st, year), today)
  const clashes = overlaps(Object.fromEntries(Object.entries(allByDay).filter(([k]) => k.startsWith(String(year)))), holidays).filter((o) => [...o.users].every((id) => visiblePeople.some((p) => p.id === id)))
  const mates = people.filter((p) => !p.me)

  if (!vacationsOn(user)) return <Navigate to="/ajustes#modulos" replace />

  // Días del año de cada estado, para el resumen bajo el título de cada persona
  const summary = (list, color) => {
    if (!list.length) return null
    const n = Object.fromEntries(STATUSES.map((x) => [x.id, 0]))
    for (const v of list) n[v.status] += spentIn(v, holidays, year, v.user_id === user.id)
    return (
      <div className="flex flex-wrap gap-x-4 gap-y-1 px-2.5 pb-1.5 pt-1 text-[12.5px] text-muted">
        {STATUSES.map((x) => (
          <span key={x.id} className="flex items-center gap-1.5">
            <Swatch color={color} status={x.id} /> {x.id === 'posible' ? 'Posibles' : x.id === 'pedida' ? 'Pedidos' : 'Confirmados'}{' '}
            <b className="font-medium text-ink tabular-nums">{n[x.id]}</b>
          </span>
        ))}
      </div>
    )
  }
  // Día con el que se abre «Añadir»: hoy, o el 1 de enero si se mira otro año
  const startDay = today < `${year}-01-01` || today > `${year}-12-31` ? `${year}-01-01` : today
  const offInYear = daysOff.filter((d) => d.start.slice(0, 4) <= String(year) && d.end.slice(0, 4) >= String(year)).sort((a, b) => a.start.localeCompare(b.start))
  const ownAt = (k) => (allByDay[k] || []).find((v) => v.user_id === user.id)
  const onDay = (k) => {
    if (sel) {
      const [a, b] = sel.start <= k ? [sel.start, k] : [k, sel.start]
      setSel(null)
      setDraft({ start: a, end: b, status: 'posible', note: '' })
      return
    }
    const own = ownAt(k)
    if (own) return setDraft({ ...own })
    const off = offByDay[k]?.[0]
    if (off) return setDraft({ ...off, kind: 'festivo' })
    setSel({ start: k, end: k })
  }
  const togglePerson = (id) =>
    setHiddenPeople((h) => {
      const n = new Set(h)
      n.has(id) ? n.delete(id) : n.add(id)
      return n
    })

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-28 pt-6 sm:px-8 lg:pt-12">
      <PageHeader
        section="vacaciones"
        title="Vacaciones"
        actions={
          <>
            <Button variant="ghost" onClick={() => setDraft({ kind: 'festivo', start: startDay, end: startDay, name: '', team_id: null })}>
              <CalendarOff size={16} /> Festivo
            </Button>
            <Button variant="primary" onClick={() => setDraft({ start: startDay, end: startDay, status: 'posible', note: '' })}>
              <Plus size={16} /> Añadir
            </Button>
          </>
        }
      />

      {/* Vista del calendario y navegación */}
      <div className="entra mt-4 flex flex-wrap items-center gap-2" style={{ '--entra-espera': '40ms' }}>
        <div className="inline-flex rounded-xl bg-sunken p-1">
          {VIEWS.map((v) => (
            <button
              key={v.id}
              onClick={() => setView(v.id)}
              className={cx('h-8 rounded-lg px-3 text-[13px] transition-colors', view === v.id ? 'bg-surface font-medium text-ink shadow-soft' : 'text-muted hover:text-ink')}
            >
              {v.name}
            </button>
          ))}
        </div>
        <span className="flex-1" />
        <div className="flex items-center gap-1">
          <IconButton label={view === 'year' ? 'Año anterior' : 'Mes anterior'} onClick={() => step(-1)}>
            <ChevronLeft size={18} />
          </IconButton>
          <span className="min-w-[3.5rem] text-center text-[15px] font-semibold capitalize tabular-nums">{label}</span>
          <IconButton label={view === 'year' ? 'Año siguiente' : 'Mes siguiente'} onClick={() => step(1)}>
            <ChevronRight size={18} />
          </IconButton>
          {!atNow && (
            <Button size="sm" variant="ghost" onClick={() => setAnchor(thisMonth)}>
              Hoy
            </Button>
          )}
        </div>
      </div>

      <Counter c={count} allowance={allowanceFor(st, year)} year={year} color={st.color} st={st} onCarry={() => setCarrying(true)} />

      {/* Leyenda: personas (tocar para ocultar) y estados */}
      <div className="entra mt-4 flex flex-wrap items-center gap-2" style={{ '--entra-espera': '100ms' }}>
        {people.map((p) => (
          <button
            key={p.id}
            onClick={() => people.length > 1 && togglePerson(p.id)}
            className={cx('flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1 text-[13px] transition-opacity', hiddenPeople.has(p.id) && 'opacity-40')}
            title={people.length > 1 ? (hiddenPeople.has(p.id) ? 'Mostrar' : 'Ocultar') : undefined}
          >
            <span className="size-2.5 rounded-full" style={{ background: personHex(p.color) }} />
            {p.name}
          </button>
        ))}
        {mates.length === 0 && (
          <Link to="/ajustes#equipo" className="flex items-center gap-1.5 rounded-full px-2 py-1 text-[13px] text-muted hover:text-ink">
            <Users size={14} /> Invita a tu equipo para ver sus vacaciones
          </Link>
        )}
        <span className="flex-1" />
        <span className="flex flex-wrap items-center gap-3 text-[12px] text-muted">
          {STATUSES.map((x) => (
            <span key={x.id} className="flex items-center gap-1.5">
              <Swatch color="gris" status={x.id} /> {x.name}
            </span>
          ))}
          {mates.length > 0 && (
            <span className="flex items-center gap-1.5">
              <span className="size-3 rounded-[4px]" style={{ boxShadow: `inset 0 0 0 1.5px ${CLASH}` }} /> Coincidís
            </span>
          )}
          {offInYear.length > 0 && (
            <span className="flex items-center gap-1.5">
              <span className="size-3 rounded-[4px] bg-sunken ring-1 ring-inset ring-line" /> Festivo propio
            </span>
          )}
        </span>
      </div>

      <div
        className={cx('entra mt-4 grid gap-3', view === 'year' ? 'sm:grid-cols-2 lg:grid-cols-3' : view === '3m' ? 'md:grid-cols-3' : 'mx-auto max-w-2xl')}
        style={{ '--entra-espera': '140ms' }}
        onMouseLeave={() => sel && setSel({ ...sel, end: sel.start })}
      >
        {months.map((first) => (
          <Month
            key={dayKey(first)}
            first={first}
            big={view === '1m'}
            onTitle={() => {
              setAnchor(first)
              setView('1m')
            }}
            byDay={byDay}
            people={visiblePeople}
            holidays={holidays}
            offByDay={offByDay}
            today={today}
            sel={sel}
            focus={focusKey}
            onDay={onDay}
            onHover={(k) => sel && setSel({ ...sel, end: k })}
          />
        ))}
      </div>

      {clashes.length > 0 && (
        <Block title="Coincidencias" count={clashes.length} className="mt-6">
          {clashes.map((o) => (
            <div key={o.start} className="flex items-center gap-3 rounded-xl px-2.5 py-2">
              <span className="size-3 shrink-0 rounded-[4px]" style={{ boxShadow: `inset 0 0 0 1.5px ${CLASH}` }} />
              <span className="flex-1 text-[14.5px] font-medium">{shortRange(o.start, o.end)}</span>
              <span className="text-[13px] text-muted">{people.filter((p) => o.users.has(p.id)).map((p) => p.name).join(' y ')}</span>
            </div>
          ))}
        </Block>
      )}

      <Block title={`Tus vacaciones de ${year}`} className="mt-6">
        {summary(mine.filter(inYear), st.color)}
        {mine.filter(inYear).length ? (
          mine
            .filter(inYear)
            .sort((a, b) => a.start.localeCompare(b.start))
            .map((v) => <PeriodRow key={v.id} v={v} person={people[0]} holidays={holidays} year={year} onOpen={() => setDraft({ ...v })} />)
        ) : (
          <p className="px-2.5 py-3 text-[13.5px] text-muted">Toca el primer día en el calendario y luego el último, o pulsa «Añadir».</p>
        )}
      </Block>

      {offInYear.length > 0 && (
        <Block title={`Festivos propios de ${year}`} count={offInYear.length} className="mt-4">
          {offInYear.map((d) => (
            <DayOffRow key={d.id} d={d} teams={s.teams} holidays={holidays} year={year} onOpen={() => setDraft({ ...d, kind: 'festivo' })} />
          ))}
        </Block>
      )}

      {mates.map((p) => {
        const list = all.filter((v) => v.user_id === p.id && inYear(v)).sort((a, b) => a.start.localeCompare(b.start))
        return (
          <Block key={p.id} title={p.name} className="mt-4" right={<span className="size-2.5 rounded-full" style={{ background: personHex(p.color) }} />}>
            {summary(list, p.color)}
            {list.length ? (
              list.map((v) => <PeriodRow key={v.id} v={v} person={p} holidays={holidays} year={year} />)
            ) : (
              <p className="px-2.5 py-3 text-[13.5px] text-muted">Sin vacaciones apuntadas en {year}.</p>
            )}
          </Block>
        )
      })}

      {/* Marcando un periodo: aviso fijo abajo */}
      {sel && (
        <div className="fixed inset-x-0 bottom-[max(16px,env(safe-area-inset-bottom))] z-40 flex justify-center px-4">
          <div className="flex items-center gap-3 rounded-2xl border border-line bg-surface py-2 pl-4 pr-2 text-[14px] shadow-float">
            <span>
              Desde el <b className="font-semibold">{fmt(dateOf(sel.start), "d 'de' MMMM")}</b> · toca el último día
            </span>
            <Button size="sm" variant="ghost" onClick={() => setSel(null)}>
              Cancelar
            </Button>
          </div>
        </div>
      )}

      <CarryEditor
        open={carrying}
        onClose={() => setCarrying(false)}
        year={year}
        st={st}
        left={(y, cin = carryInto(st, y)) => {
          // Lo que queda en `y` sin restar lo que ya sale hacia el siguiente
          const list = mine.filter((v) => touchesYear(v, y))
          return yearCount(list, holidays, y, baseFor(st, y) + cin, today).left
        }}
      />

      <Editor
        open={!!draft}
        draft={draft}
        onClose={() => {
          setDraft(null)
          if (focusKey) setParams({}, { replace: true })
        }}
        people={people}
        byDay={allByDay}
        holidays={holidays}
      />
    </div>
  )
}
