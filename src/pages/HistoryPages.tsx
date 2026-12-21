import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'
import type { Profile } from '../lib/types'
import { formatWhen, groupSets, loadWorkout, loadWorkouts, workoutTitle, type LoggedSet, type WorkoutSummary } from '../lib/workouts'
import { ClientAccount, ClientFiles } from './OpsPages'

function WorkoutCard({ workout, showClient }: { workout: WorkoutSummary; showClient?: boolean }) {
  return (
    <Link className="routine-card" to={`/historial/${workout.id}`}>
      <span>
        <strong>{workoutTitle(workout)}</strong>
        <span className="muted">
          {showClient ? `${workout.profiles?.display_name || 'Cliente'} · ` : ''}
          {formatWhen(workout.performed_at)}
          {workout.felt ? ` · ${workout.felt}` : ''}
        </span>
      </span>
      <span className="go">Ver</span>
    </Link>
  )
}

export function WorkoutList({ clientId, showClient }: { clientId?: string; showClient?: boolean }) {
  const [items, setItems] = useState<WorkoutSummary[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    loadWorkouts(clientId).then((result) => {
      setItems(result.data)
      setError(result.error)
      setLoaded(true)
    })
  }, [clientId])

  if (!loaded) return <p className="muted">Cargando entrenamientos…</p>
  if (error) return <p className="error notice">{error}</p>
  if (items.length === 0) return <p className="empty">Todavía no hay entrenamientos guardados.</p>
  return (
    <>
      {items.map((workout) => (
        <WorkoutCard key={workout.id} workout={workout} showClient={showClient} />
      ))}
    </>
  )
}

export function ClientHistoryPage() {
  const { profile } = useAuth()
  return (
    <section>
      <p className="page-kicker">Tu registro</p>
      <h1 className="page-title">Historial</h1>
      <p className="page-lead">Acá quedan las series que fuiste guardando.</p>
      <div style={{ marginTop: 16 }}>
        <WorkoutList clientId={profile?.id} />
      </div>
    </section>
  )
}

export function ClientDetailPage() {
  const { clientId } = useParams()
  const [client, setClient] = useState<Profile | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!supabase || !clientId) return
    supabase
      .from('profiles')
      .select('*')
      .eq('id', clientId)
      .eq('role', 'client')
      .maybeSingle()
      .then(({ data, error: loadError }) => {
        if (loadError) setError(loadError.message)
        else if (!data) setError('No se encontró el cliente')
        else setClient(data as Profile)
      })
  }, [clientId])

  return (
    <section>
      <Link className="back" to="/clientes">← Clientes</Link>
      <p className="page-kicker">Alumno</p>
      <h1 className="page-title">{client?.display_name || 'Cliente'}</h1>
      {client && <p className="page-lead">@{client.username}</p>}
      {error && <p className="error notice">{error}</p>}
      {client && <ClientAccount client={client} onSaved={setClient} />}
      {clientId && <ClientFiles clientId={clientId} canUpload />}
      <h2 style={{ marginTop: 22 }}>Entrenamientos</h2>
      {clientId && <WorkoutList clientId={clientId} />}
    </section>
  )
}

export function WorkoutDetailPage() {
  const { workoutId } = useParams()
  const { profile } = useAuth()
  const [workout, setWorkout] = useState<WorkoutSummary | null>(null)
  const [sets, setSets] = useState<LoggedSet[]>([])
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!workoutId) return
    loadWorkout(workoutId).then((result) => {
      setWorkout(result.workout)
      setSets(result.sets)
      setError(result.error)
    })
  }, [workoutId])

  const backTo = profile?.role === 'trainer' && workout ? `/clientes/${workout.client_id}` : '/historial'

  return (
    <section>
      <Link className="back" to={backTo}>← Volver</Link>
      <p className="page-kicker">Entrenamiento</p>
      <h1 className="page-title">{workout ? workoutTitle(workout) : 'Sesión'}</h1>
      {workout && (
        <p className="page-lead">
          {profile?.role === 'trainer' ? `${workout.profiles?.display_name || 'Cliente'} · ` : ''}
          {formatWhen(workout.performed_at)}
          {workout.felt ? ` · ${workout.felt}` : ''}
        </p>
      )}
      {workout?.notes && <p className="page-lead">{workout.notes}</p>}
      {error && <p className="error notice">{error}</p>}
      {groupSets(sets).map((group) => (
        <section className="card" key={group.name} style={{ marginTop: 16 }}>
          <h2>{group.name}</h2>
          {group.sets.map((set) => (
            <div className="set-card" key={set.id}>
              <span className="set-label">Serie {set.set_number}</span>
              <p className="set-readout">
                {set.weight_kg ?? '—'} kg · {set.reps ?? '—'} reps · {set.rir != null ? `RIR ${set.rir}` : `RPE ${set.rpe ?? '—'}`}
              </p>
              {set.notes && <p className="muted">{set.notes}</p>}
            </div>
          ))}
        </section>
      ))}
      {workout && sets.length === 0 && !error && <p className="empty">Esta sesión no tiene series.</p>}
    </section>
  )
}
