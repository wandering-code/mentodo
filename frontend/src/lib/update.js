import { useEffect } from 'react'
import { hasOpenLayers } from './layers'
import { busyWrites } from './api'
import { hasPendingDeletes } from './store'

/* Actualización automática y silenciosa, sin aviso ni botón. El mismo
   planteamiento que Puchi (platform/actualizar.js) y Gastoenteritis.

   El service worker (src/sw.js, con skipWaiting + clients.claim) instala y
   activa solo el build nuevo, pero la página abierta sigue con el JS viejo
   hasta recargar. Aquí se decide CUÁNDO recargar, en un momento que no se note:
     1. recién abierta, si todavía no se ha tocado nada: al entrar en la app
        después de un despliegue se ve la versión nueva casi enseguida;
     2. al salir de la app (pasa a segundo plano): al volver ya está la nueva;
     3. al cambiar de pantalla: la recarga se confunde con el cambio.
   Y nunca con algo a medias: una capa abierta (tarjeta, menú, paleta…), el
   foco en un campo o en el editor, una escritura al servidor en vuelo o un
   borrado que aún se puede deshacer. Si en ese momento no se puede, se espera
   al siguiente.

   Además se busca versión nueva al volver a la app y cada 30 minutos: una PWA
   en el iPhone puede pasar días abierta en segundo plano sin pedirla. */

const EVERY = 30 * 60 * 1000
const STARTUP = 15 * 1000 // ventana del punto 1

let pending = false
let touched = false
const loadedAt = performance.now()

function safe() {
  if (busyWrites() || hasPendingDeletes() || hasOpenLayers()) return false
  const el = document.activeElement
  if (el instanceof HTMLElement && el.matches('input, textarea, select, [contenteditable]:not([contenteditable="false"])')) return false
  return true
}

function apply() {
  if (pending && safe()) window.location.reload()
}

// Desde el Shell, con la ruta: corre ya con la pantalla nueva en la URL, así
// que la recarga abre esa misma.
export function useUpdateOnNavigate(path) {
  useEffect(() => {
    apply()
  }, [path])
}

export function startAutoUpdate() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
  const sw = navigator.serviceWorker

  for (const ev of ['pointerdown', 'keydown']) {
    window.addEventListener(ev, () => (touched = true), { capture: true, once: true, passive: true })
  }

  // Un trozo cargado a demanda (el editor, una página…) que ya no existe en el
  // servidor: la pestaña sigue con el build viejo. La única salida es recargar;
  // una vez por minuto como mucho, para no entrar en bucle si fuera otra cosa.
  window.addEventListener('vite:preloadError', () => {
    const before = Number(sessionStorage.getItem('mentodo:chunk-reload') || 0)
    if (Date.now() - before < 60_000) return
    sessionStorage.setItem('mentodo:chunk-reload', String(Date.now()))
    window.location.reload()
  })

  // La primera instalación también cambia de controlador: eso no es una versión nueva
  let hadController = !!sw.controller
  sw.addEventListener('controllerchange', () => {
    if (!hadController) {
      hadController = true
      return
    }
    pending = true
    const justOpened = !touched && performance.now() - loadedAt < STARTUP
    if (document.visibilityState === 'hidden' || justOpened) apply()
  })

  sw.register('/sw.js', { type: 'module' })
    .then((reg) => {
      const check = () => reg.update().catch(() => {})
      setInterval(check, EVERY)
      window.addEventListener('focus', check)
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') check()
        else apply()
      })
    })
    .catch(() => {})
}
