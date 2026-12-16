import { Inbox } from 'lucide-react'
import { iconOf } from '../lib/icons'
import { colorHex, projectColor } from '../lib/palette'
import { SECTIONS } from '../lib/sections'
import { cx } from './ui'

const MORADO = colorHex(SECTIONS.apuntes.color)
const AZUL = colorHex(SECTIONS.bandeja.color)

/* Icono de un proyecto, en su color. Sin proyecto: la Bandeja */
export function ProjectIcon({ project, size = 15, className, plain }) {
  if (!project) return <Inbox size={size} strokeWidth={2} className={cx('shrink-0', className)} style={plain ? undefined : { color: AZUL }} />
  const Icon = iconOf(project.icon, 'folder')
  return <Icon size={size} strokeWidth={2} className={cx('shrink-0', className)} style={plain ? undefined : { color: projectColor(project) }} />
}

/* Icono de un apunte, en el morado de Apuntes */
export function NoteIcon({ note, size = 15, className, plain }) {
  const Icon = iconOf(note?.icon, 'file')
  return <Icon size={size} strokeWidth={2} className={cx('shrink-0', className)} style={plain ? undefined : { color: MORADO }} />
}

/* Icono y nombre de un proyecto en línea (o «Bandeja» / el texto que se pase
   para cuando no hay proyecto) */
export function ProjectLabel({ project, empty = 'Bandeja', size = 13, className }) {
  return (
    <span className={cx('inline-flex min-w-0 items-center gap-1', className)}>
      <ProjectIcon project={project} size={size} />
      <span className="truncate">{project ? project.name : empty}</span>
    </span>
  )
}

/* Rejilla para elegir icono (proyectos y apuntes) */
export function IconGrid({ options, value, onPick, cols = 8, color }) {
  return (
    <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
      {options.map((k) => {
        const Icon = iconOf(k)
        const sel = iconOf(value) === Icon
        return (
          <button
            key={k}
            type="button"
            onClick={() => onPick(k)}
            aria-label={k}
            aria-pressed={sel}
            className={cx(
              'grid aspect-square place-items-center rounded-lg transition-[background-color,color,box-shadow]',
              sel ? 'bg-surface text-ink shadow-[0_1px_2px_rgb(0_0_0/0.08),0_0_0_1px_var(--line)]' : 'text-muted hover:bg-hover hover:text-ink',
            )}
            style={sel && color ? { color } : undefined}
          >
            <Icon size={18} />
          </button>
        )
      })}
    </div>
  )
}
