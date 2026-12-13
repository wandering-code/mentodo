import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { cx, SectionIcon } from './ui'

/* Cabecera común de las páginas: antetítulo opcional (la fecha, «Consúltala
   cuando quieras»…), icono de la sección en su color, título, acciones a la
   derecha y subtítulo.

   En escritorio, cuando el título sale de la vista al hacer scroll, aparece
   arriba una barra fina y translúcida con el icono y el título: siempre se
   sabe dónde se está. Va al hueco #page-bar del Shell (por encima del
   contenido, a todo el ancho del panel); en el móvil no existe ese hueco
   porque la barra superior ya enseña el título. */
export function PageHeader({ section, eyebrow, title, subtitle, actions, before, className, barTitle }) {
  const titleRef = useRef(null)
  const [stuck, setStuck] = useState(false)
  const [slot, setSlot] = useState(null)

  useEffect(() => {
    setSlot(document.getElementById('page-bar'))
    const root = document.getElementById('scroller')
    if (!root || !titleRef.current) return
    const io = new IntersectionObserver(([e]) => setStuck(!e.isIntersecting && e.boundingClientRect.top < e.rootBounds?.top + 1), { root, threshold: 0, rootMargin: '-48px 0px 0px 0px' })
    io.observe(titleRef.current)
    return () => io.disconnect()
  }, [])

  return (
    <>
      <header className={cx('entra', className)}>
        {before}
        {eyebrow && <p className="text-[13px] font-medium text-faint first-letter:uppercase">{eyebrow}</p>}
        <div className={cx('flex flex-wrap items-center gap-x-3 gap-y-2', eyebrow && 'mt-1.5')}>
          <h1 ref={titleRef} className="flex min-w-0 flex-1 items-center gap-3 text-[30px] font-semibold leading-tight tracking-[-0.03em]">
            {section && <SectionIcon section={section} size={36} />}
            <span className="min-w-0">{title}</span>
          </h1>
          {actions && <div className="flex shrink-0 items-center gap-1.5">{actions}</div>}
        </div>
        {subtitle && <p className="mt-2 max-w-2xl text-[15px] text-muted">{subtitle}</p>}
      </header>
      {slot &&
        createPortal(
          <div
            aria-hidden={!stuck}
            className={cx(
              'flex h-12 items-center gap-2.5 border-b border-line bg-[color-mix(in_oklab,var(--bg)_82%,transparent)] pl-16 pr-6 backdrop-blur-xl transition-[opacity,transform] duration-200',
              stuck ? 'translate-y-0 opacity-100' : 'pointer-events-none -translate-y-1 opacity-0',
            )}
          >
            {section && <SectionIcon section={section} size={22} />}
            <span className="truncate text-[14.5px] font-semibold tracking-[-0.01em]">{barTitle || title}</span>
          </div>,
          slot,
        )}
    </>
  )
}
