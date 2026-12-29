import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { dayLabel } from '../lib/days'
import { supabase } from '../lib/supabase'
import type { Profile, Routine, RoutineDay } from '../lib/types'
import { formatWhen, groupSets, loadWorkout, loadWorkouts, workoutTitle, type LoggedSet, type WorkoutSummary } from '../lib/workouts'
import { ClientAccount, ClientFiles, ClientProgress } from './OpsPages'

type WellnessRow = {
  id: string
  sleep: number
  stress: number
  fatigue: number
  soreness: number
  created_at: string
}

type SurveyRow = {
  id: string
  completed_at: string | null
  surveys: { title: string } | null
}

type PaymentRow = {
  id: string
  period_label: string
  amount: number
  paid_on: string | null
  due_on: string | null
}

function WorkoutCard({ workout, showClient }: { workout: WorkoutSummary; showClient?: boolean }) {
  return (
    <Link className="routine-card history-card" to={`/historial/${workout.id}`}>
      <span>
        <strong>{workoutTitle(workout)}</strong>
        <span className="muted">
          {showClient ? `${workout.profiles?.display_name || 'Cliente'} · ` : ''}
          {formatWhen(workout.performed_at)}
          {workout.felt ? ` · ${workout.felt}` : ''}
          {workout.completed_at ? '' : ' · En curso'}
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
  const [routine, setRoutine] = useState<Routine | null>(null)
  const [previousRoutines, setPreviousRoutines] = useState<Routine[]>([])
  const [days, setDays] = useState<RoutineDay[]>([])
  const [wellness, setWellness] = useState<WellnessRow[]>([])
  const [surveys, setSurveys] = useState<SurveyRow[]>([])
  const [payments, setPayments] = useState<PaymentRow[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    if (!supabase || !clientId) return
    const db = supabase
    setLoaded(false)
    Promise.all([
      db.from('profiles').select('*').eq('id', clientId).eq('role', 'client').maybeSingle(),
      db.from('routines').select('*').eq('client_id', clientId).order('created_at', { ascending: false }),
      db.from('wellness_checks').select('id, sleep, stress, fatigue, soreness, created_at').eq('client_id', clientId).order('created_at', { ascending: false }).limit(8),
      db.from('survey_assignments').select('id, completed_at, surveys(title)').eq('client_id', clientId).order('assigned_at', { ascending: false }),
      db.from('payments').select('id, period_label, amount, paid_on, due_on').eq('client_id', clientId).order('created_at', { ascending: false }).limit(6),
    ]).then(async ([profileResult, routineResult, wellnessResult, surveyResult, paymentResult]) => {
      if (profileResult.error) setError(profileResult.error.message)
      else if (!profileResult.data) setError('No se encontró el cliente')
      else setClient(profileResult.data as Profile)
      const routines = (routineResult.data || []) as Routine[]
      const nextRoutine = routines[0] ?? null
      setRoutine(nextRoutine)
      setPreviousRoutines(routines.slice(1))
      if (nextRoutine) {
        const { data: dayData } = await db.from('routine_days').select('*').eq('routine_id', nextRoutine.id).order('day_number')
        setDays((dayData || []) as RoutineDay[])
      } else {
        setDays([])
      }
      setWellness((wellnessResult.data || []) as WellnessRow[])
      setSurveys((surveyResult.error ? [] : surveyResult.data || []) as unknown as SurveyRow[])
      setPayments((paymentResult.data || []) as PaymentRow[])
      setLoaded(true)
    })
  }, [clientId])

  return (
    <section>
      <Link className="back" to="/clientes">← Clientes</Link>
      <p className="page-kicker">Alumno</p>
      <h1 className="page-title">{client?.display_name || 'Cliente'}</h1>
      {client && <p className="page-lead">@{client.username}{client.active === false ? ' · pausado' : ''}</p>}
      {error && <p className="error notice">{error}</p>}
      {!loaded && <p className="muted">Cargando alumno…</p>}
      {client && <ClientAccount client={client} onSaved={setClient} />}
      <section className="card">
        <h2>Rutina actual</h2>
        {loaded && !routine && <p className="empty">Todavía no tiene una rutina por días.</p>}
        {routine && <p className="muted">{routine.name}</p>}
        {days.map((day) => (
          <div className="person-card" key={day.id}>
            <span>
              <strong>{dayLabel(day)}</strong>
            </span>
          </div>
        ))}
        <Link className="btn secondary" to={clientId ? `/plan?cliente=${clientId}` : '/plan'}>Editar rutina</Link>
      </section>
      {previousRoutines.length > 0 && (
        <section className="card">
          <h2>Rutinas anteriores</h2>
          {previousRoutines.map((item) => (
            <div className="person-card" key={item.id}>
              <span>
                <strong>{item.name}</strong>
                <span className="muted">Quedó reemplazada por la rutina actual</span>
              </span>
            </div>
          ))}
        </section>
      )}
      {clientId && <ClientProgress clientId={clientId} />}
      {clientId && <ClientFiles clientId={clientId} canUpload />}
      <section className="card">
        <h2>Wellness</h2>
        <p className="muted">1 es mejor y 7 es peor.</p>
        {loaded && wellness.length === 0 && <p className="empty">Todavía no hay registros de Wellness.</p>}
        {wellness.map((row) => (
          <div className="person-card" key={row.id}>
            <span>
              <strong>{formatWhen(row.created_at)}</strong>
              <span className="muted">Sueño {row.sleep} · Estrés {row.stress} · Fatiga {row.fatigue} · Dolor {row.soreness}</span>
            </span>
          </div>
        ))}
      </section>
      <section className="card">
        <h2>Encuestas</h2>
        {loaded && surveys.length === 0 && <p className="empty">No tiene encuestas asignadas.</p>}
        {surveys.map((row) => (
          <div className="person-card" key={row.id}>
            <span>
              <strong>{row.surveys?.title || 'Encuesta'}</strong>
              <span className="muted">{row.completed_at ? 'Respondida' : 'Pendiente'}</span>
            </span>
          </div>
        ))}
        <Link className="btn secondary" to="/encuestas">Ver encuestas</Link>
      </section>
      <section className="card">
        <h2>Cuotas</h2>
        {client?.fee_due_on && <p className="muted">Próximo cobro: {client.fee_due_on}</p>}
        {loaded && payments.length === 0 && <p className="empty">No hay pagos registrados.</p>}
        {payments.map((row) => (
          <div className="person-card" key={row.id}>
            <span>
              <strong>{row.period_label}</strong>
              <span className="muted">{row.paid_on ? `Pagó el ${row.paid_on}` : 'Pendiente'}{row.due_on ? ` · ${row.due_on}` : ''}</span>
            </span>
          </div>
        ))}
        <Link className="btn secondary" to="/pagos">Ver cuotas</Link>
      </section>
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
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    if (!workoutId) return
    setLoaded(false)
    loadWorkout(workoutId).then((result) => {
      setWorkout(result.workout)
      setSets(result.sets)
      setError(result.error)
      setLoaded(true)
    })
  }, [workoutId])

  const backTo = profile?.role === 'trainer' && workout ? `/clientes/${workout.client_id}` : '/historial'

  return (
    <section>
      <Link className="back" to={backTo}>← Volver</Link>
      <p className="page-kicker">Entrenamiento</p>
      <h1 className="page-title">{workout ? workoutTitle(workout) : 'Sesión'}</h1>
      {!loaded && <p className="muted">Cargando entrenamiento…</p>}
      {workout && (
        <p className="page-lead">
          {profile?.role === 'trainer' ? `${workout.profiles?.display_name || 'Cliente'} · ` : ''}
          {formatWhen(workout.performed_at)}
          {workout.felt ? ` · ${workout.felt}` : ''}
          {workout.completed_at ? '' : ' · En curso'}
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
                <strong>{set.weight_kg ?? '—'} kg</strong>
                <span>{set.reps ?? '—'} reps</span>
                <span>{set.borg != null ? `Borg ${set.borg}` : set.rir != null ? `RIR ${set.rir}` : `RPE ${set.rpe ?? '—'}`}</span>
              </p>
              {set.notes && <p className="muted">{set.notes}</p>}
            </div>
          ))}
        </section>
      ))}
      {loaded && workout && sets.length === 0 && !error && <p className="empty">Esta sesión no tiene series.</p>}
    </section>
  )
}
