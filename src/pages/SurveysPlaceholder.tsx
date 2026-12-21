import { useAuth } from '../lib/auth'

export function SurveysPlaceholder() {
  const { profile } = useAuth()
  const trainer = profile?.role === 'trainer'
  return (
    <section>
      <p className="page-kicker">Pronto</p>
      <h1 className="page-title">Encuestas</h1>
      <p className="page-lead">
        {trainer
          ? 'Acá vas a poder armar las preguntas para tus clientes. En esta versión todavía no se cargan.'
          : 'Acá van a estar las preguntas del Profe. Por ahora seguí cargando tus series en la rutina.'}
      </p>
    </section>
  )
}
