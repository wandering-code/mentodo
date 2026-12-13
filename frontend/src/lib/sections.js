import { BookOpen, CalendarRange, CircleCheckBig, Clock, Inbox, NotebookText, Settings, Shield, Smartphone, Sun, TreePalm, Trophy } from 'lucide-react'

/* Cada sección tiene su icono y su color, los mismos en el menú lateral y en
   la cabecera de la página: así se sabe dónde se está de un vistazo. Los
   colores son los de las etiquetas (.lbl en index.css); «accent» es el tono
   que el usuario elige en Ajustes. */
export const SECTIONS = {
  hoy: { icon: Sun, color: 'ambar' },
  todo: { icon: CircleCheckBig, color: 'accent' },
  bandeja: { icon: Inbox, color: 'azul' },
  apuntes: { icon: NotebookText, color: 'morado' },
  semana: { icon: CalendarRange, color: 'verde' },
  horas: { icon: Clock, color: 'naranja' },
  vacaciones: { icon: TreePalm, color: 'menta' },
  ranking: { icon: Trophy, color: 'rosa' },
  guia: { icon: BookOpen, color: 'marron' },
  widgets: { icon: Smartphone, color: 'gris' },
  ajustes: { icon: Settings, color: 'gris' },
  admin: { icon: Shield, color: 'rojo' },
}
