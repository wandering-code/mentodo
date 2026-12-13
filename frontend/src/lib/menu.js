import { useMemo } from 'react'
import { useStore } from './store'
import { hoursOn } from './hours'
import { vacationsOn } from './vacations'

/* Entradas del menú lateral que cada uno puede ordenar y ocultar (Ajustes →
   Menú lateral). Se guarda en user.prefs.nav = { order: [id…], hidden: [id…] },
   así vale igual en todos los dispositivos. Ajustes y Administración van
   siempre fijas abajo: sin Ajustes no habría forma de volver a sacar nada.

   `available` dice si la entrada tiene sentido para este usuario (módulos
   apagados, ranking sin equipo): si no, no sale ni en el menú ni en Ajustes. */
export const MENU_ITEMS = [
  { id: 'hoy', to: '/hoy', label: 'Hoy' },
  { id: 'todo', to: '/', label: 'To Do', end: true },
  { id: 'bandeja', to: '/inbox', label: 'Bandeja' },
  { id: 'apuntes', to: '/apuntes', label: 'Apuntes' },
  { id: 'semana', to: '/semana', label: 'Semana' },
  { id: 'horas', to: '/horas', label: 'Horas', available: ({ user }) => hoursOn(user) },
  { id: 'vacaciones', to: '/vacaciones', label: 'Vacaciones', available: ({ user }) => vacationsOn(user) },
  { id: 'ranking', to: '/ranking', label: 'Ranking', available: ({ inTeam }) => inTeam },
  { id: 'guia', to: '/guia', label: 'Guía' },
]

const BY_ID = Object.fromEntries(MENU_ITEMS.map((m) => [m.id, m]))

/* Todas las entradas disponibles en el orden del usuario, con `hidden`. Las
   que no estén en su orden guardado (secciones nuevas) van en su sitio por
   defecto, detrás de la anterior en la lista base. */
export function orderedMenu(prefs, ctx) { // sin ctx: todas, también las no disponibles
  const saved = (prefs?.order || []).filter((id) => BY_ID[id])
  const order = [...saved]
  MENU_ITEMS.forEach((m, i) => {
    if (order.includes(m.id)) return
    const prev = MENU_ITEMS.slice(0, i).reverse().find((p) => order.includes(p.id))
    order.splice(prev ? order.indexOf(prev.id) + 1 : 0, 0, m.id)
  })
  const hidden = new Set(prefs?.hidden || [])
  return order
    .map((id) => BY_ID[id])
    .filter((m) => !ctx || !m.available || m.available(ctx))
    .map((m) => ({ ...m, hidden: hidden.has(m.id) }))
}

export function useMenu() {
  const user = useStore((s) => s.user)
  const inTeam = useStore((s) => s.teams.some((t) => t.members.some((m) => m.user_id === s.user?.id && m.status === 'active')))
  return useMemo(() => orderedMenu(user?.prefs?.nav, { user, inTeam }), [user, inTeam])
}

/* Guarda un orden nuevo de las entradas visibles en Ajustes: las que no están
   disponibles ahora (un módulo apagado) conservan su sitio entre las demás. */
export function mergeOrder(prefs, shownIds) {
  const all = orderedMenu(prefs).map((m) => m.id)
  const shown = new Set(shownIds)
  const queue = [...shownIds]
  return all.map((id) => (shown.has(id) ? queue.shift() : id))
}
