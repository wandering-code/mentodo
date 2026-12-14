import { NotesBoard } from '../components/Notes'
import { PageHeader } from '../components/PageHeader'

export function NotesPage() {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-16 pt-6 sm:px-8 lg:pt-12">
      <PageHeader section="apuntes" title="Apuntes" subtitle="Lo que no es una tarea: instrucciones, referencias, cuentas y contraseñas." className="mb-6" />
      <NotesBoard />
    </div>
  )
}
