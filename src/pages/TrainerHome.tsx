import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import type { Profile, Routine, RoutineAssignment } from '../lib/types'
import { Phrase } from '../components/Phrase'
import { WorkoutList } from './HistoryPages'

export function TrainerHome() {
  const [clients, setClients] = useState<Profile[]>([])
  const [assignments, setAssignments] = useState<RoutineAssignment[]>([])
  const [pendingPay, setPendingPay] = useState(0)
  const [dueSoon, setDueSoon] = useState(0)
  const [pendingSurveys, setPendingSurveys] = useState(0)
  const [recentWorkouts, setRecentWorkouts] = useState(0)
  const [activity, setActivity] = useState<{ id: string; text: string }[]>([])
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!supabase) return
    const client = supabase
    const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString()
    Promise.all([
      client.from('profiles').select('*').eq('role', 'client').order('display_name'),
      client.from('routine_assignments').select('*'),
      client.from('payments').select('id', { count: 'exact', head: true }).is('paid_on', null),
      client.from('payments').select('due_on').is('paid_on', null).not('due_on', 'is', null),
      client.from('survey_assignments').select('id', { count: 'exact', head: true }).is('completed_at', null),
      client.from('workout_logs').select('id', { count: 'exact', head: true }).not('completed_at', 'is', null).gte('performed_at', weekAgo),
      client.from('workout_logs').select('id, performed_at, profiles(display_name)').not('completed_at', 'is', null).order('performed_at', { ascending: false }).limit(8),
      client.from('wellness_checks').select('id, created_at, profiles(display_name)').order('created_at', { ascending: false }).limit(8),
      client.from('survey_assignments').select('id, completed_at, profiles(display_name), surveys(title)').not('completed_at', 'is', null).order('completed_at', { ascending: false }).limit(8),
      client.from('routines').select('id, name, created_at, profiles!routines_client_id_fkey(display_name)').not('client_id', 'is', null).order('created_at', { ascending: false }).limit(8),
      client.from('payments').select('id, paid_on, period_label, profiles(display_name)').not('paid_on', 'is', null).order('paid_on', { ascending: false }).limit(8),
    ]).then(([c, a, pay, dueRows, surveys, recent, workouts, wellness, answered, routines, paid]) => {
      if (c.error || a.error) {
        setError(c.error?.message || a.error?.message || 'Error al cargar')
        return
      }
      setClients((c.data || []) as Profile[])
      setAssignments((a.data || []) as RoutineAssignment[])
      setPendingPay(pay.count || 0)
      const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Mendoza' })
      const limit = new Date(`${today}T00:00:00-03:00`)
      limit.setDate(limit.getDate() + 7)
      const until = limit.toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Mendoza' })
      setDueSoon(((dueRows.data || []) as { due_on: string }[]).filter((row) => row.due_on >= today && row.due_on <= until).length)
      setPendingSurveys(surveys.error ? 0 : surveys.count || 0)
      setRecentWorkouts(recent.count || 0)
      const notes = [
        ...((workouts.data || []) as unknown as { id: string; performed_at: string; profiles: { display_name: string } | null }[]).map((row) => ({
          id: `w-${row.id}`,
          at: row.performed_at,
          text: `${row.profiles?.display_name || 'Alumno'} completó un entrenamiento`,
        })),
        ...((wellness.data || []) as unknown as { id: string; created_at: string; profiles: { display_name: string } | null }[]).map((row) => ({
          id: `v-${row.id}`,
          at: row.created_at,
          text: `${row.profiles?.display_name || 'Alumno'} registró Wellness`,
        })),
        ...((answered.error ? [] : answered.data || []) as unknown as { id: string; completed_at: string; profiles: { display_name: string } | null; surveys: { title: string } | null }[]).map((row) => ({
          id: `s-${row.id}`,
          at: row.completed_at,
          text: `${row.profiles?.display_name || 'Alumno'} respondió ${row.surveys?.title || 'una encuesta'}`,
        })),
        ...((routines.error ? [] : routines.data || []) as unknown as { id: string; name: string; created_at: string; profiles: { display_name: string } | null }[]).map((row) => ({
          id: `r-${row.id}`,
          at: row.created_at,
          text: `Se actualizó la rutina de ${row.profiles?.display_name || 'un alumno'}: ${row.name}`,
        })),
        ...((paid.error ? [] : paid.data || []) as unknown as { id: string; paid_on: string; period_label: string; profiles: { display_name: string } | null }[]).map((row) => ({
          id: `p-${row.id}`,
          at: `${row.paid_on}T12:00:00`,
          text: `${row.profiles?.display_name || 'Alumno'} pagó ${row.period_label}`,
        })),
      ].sort((a, b) => b.at.localeCompare(a.at))
      setActivity(notes.slice(0, 8))
    })
  }, [])

  return (
    <>
      <section>
        <p className="page-kicker">Profe Bona</p>
        <h1 className="page-title">Panel</h1>
        <Phrase />
        <p className="page-lead">Creá clientes, armá rutinas y asignalas. Ellos entran con el usuario y la contraseña que les pases.</p>
        {error && <p className="error notice">{error}</p>}
        <div className="dash-grid">
          <Link className="stat" to="/clientes">
            <strong>{clients.filter((client) => client.active !== false).length}</strong>
            <span>alumnos activos</span>
          </Link>
          <Link className="stat" to="/pagos">
            <strong>{pendingPay}</strong>
            <span>{pendingPay === 1 ? 'cuota pendiente' : 'cuotas pendientes'}</span>
          </Link>
          <Link className="stat" to="/pagos">
            <strong>{dueSoon}</strong>
            <span>{dueSoon === 1 ? 'vence en 7 días' : 'vencen en 7 días'}</span>
          </Link>
          <Link className="stat" to="/encuestas">
            <strong>{pendingSurveys}</strong>
            <span>{pendingSurveys === 1 ? 'encuesta pendiente' : 'encuestas pendientes'}</span>
          </Link>
          <div className="stat">
            <strong>{recentWorkouts}</strong>
            <span>{recentWorkouts === 1 ? 'entrenamiento en 7 días' : 'entrenamientos en 7 días'}</span>
          </div>
        </div>
      </section>
      <section className="card" style={{ marginTop: 16 }}>
        <h2>Asignaciones</h2>
        <p className="muted">{assignments.length} {assignments.length === 1 ? 'rutina asignada' : 'rutinas asignadas'}</p>
        <div className="action-row">
          <Link className="btn" to="/plan">Armar rutina por días</Link>
          <Link className="btn secondary" to="/reportes">Reportes</Link>
          <Link className="btn secondary" to="/pagos">Cuotas</Link>
          <Link className="btn secondary" to="/rutinas">Rutinas anteriores</Link>
        </div>
      </section>
      <section>
        <h2>Actividad reciente</h2>
        {activity.length === 0 && <p className="empty">Todavía no hay actividad para mostrar.</p>}
        {activity.map((item) => (
          <div className="person-card" key={item.id}><span>{item.text}</span></div>
        ))}
      </section>
      <section>
        <h2>Entrenamientos recientes</h2>
        <WorkoutList showClient />
      </section>
    </>
  )
}

export function ClientsPage() {
  const [clients, setClients] = useState<Profile[]>([])
  const [pendingPay, setPendingPay] = useState<Record<string, number>>({})
  const [paymentsLoaded, setPaymentsLoaded] = useState(false)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<'todos' | 'activos' | 'pausados' | 'cuota'>('todos')
  const [displayName, setDisplayName] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [resetId, setResetId] = useState('')
  const [resetPassword, setResetPassword] = useState('')
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function refresh() {
    if (!supabase) return
    const [{ data, error: loadError }, payments] = await Promise.all([
      supabase.from('profiles').select('*').eq('role', 'client').order('display_name'),
      supabase.from('payments').select('client_id').is('paid_on', null),
    ])
    if (loadError) setError(loadError.message)
    else setClients((data || []) as Profile[])
    if (payments.error) {
      setPaymentsLoaded(false)
      setError(payments.error.message)
      return
    }
    const counts: Record<string, number> = {}
    for (const row of payments.data || []) {
      counts[row.client_id] = (counts[row.client_id] || 0) + 1
    }
    setPendingPay(counts)
    setPaymentsLoaded(true)
  }

  useEffect(() => {
    refresh()
  }, [])

  async function createClient(event: FormEvent) {
    event.preventDefault()
    if (!supabase) return
    setBusy(true)
    setError(null)
    setMessage(null)
    const { data, error: fnError } = await supabase.functions.invoke('admin-clients', {
      body: { action: 'create', username, display_name: displayName, password },
    })
    setBusy(false)
    if (fnError || data?.error) {
      setError(data?.error || fnError?.message || 'No se pudo crear el cliente')
      return
    }
    setMessage(`Cliente creado. Usuario: ${username.trim().toLowerCase()} · Contraseña: ${password}`)
    setDisplayName('')
    setUsername('')
    setPassword('')
    await refresh()
  }

  async function resetClientPassword(event: FormEvent) {
    event.preventDefault()
    if (!supabase) return
    setBusy(true)
    setError(null)
    setMessage(null)
    const { data, error: fnError } = await supabase.functions.invoke('admin-clients', {
      body: { action: 'reset', client_id: resetId, password: resetPassword },
    })
    setBusy(false)
    if (fnError || data?.error) {
      setError(data?.error || fnError?.message || 'No se pudo restablecer la contraseña')
      return
    }
    const client = clients.find((c) => c.id === resetId)
    setMessage(`Contraseña nueva para ${client?.display_name || 'el cliente'}: ${resetPassword}`)
    setResetPassword('')
  }

  return (
    <>
      <p className="page-kicker">Cuentas</p>
      <h1 className="page-title">Clientes</h1>
      <section className="card" style={{ marginTop: 16 }}>
        <h2>Nuevo cliente</h2>
        <form onSubmit={createClient}>
          <label htmlFor="displayName">Nombre</label>
          <input id="displayName" value={displayName} onChange={(e) => setDisplayName(e.target.value)} required />
          <label htmlFor="newUsername">Usuario</label>
          <input id="newUsername" autoCapitalize="none" value={username} onChange={(e) => setUsername(e.target.value)} required minLength={3} />
          <label htmlFor="newPassword">Contraseña inicial</label>
          <input id="newPassword" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={6} />
          <button className="btn" disabled={busy} type="submit">Crear cliente</button>
        </form>
      </section>
      <section className="card">
        <h2>Restablecer contraseña</h2>
        <form onSubmit={resetClientPassword}>
          <label htmlFor="resetClient">Cliente</label>
          <select id="resetClient" value={resetId} onChange={(e) => setResetId(e.target.value)} required>
            <option value="">Elegí un cliente</option>
            {clients.map((client) => (
              <option key={client.id} value={client.id}>{client.display_name} ({client.username})</option>
            ))}
          </select>
          <label htmlFor="resetPassword">Nueva contraseña</label>
          <input id="resetPassword" value={resetPassword} onChange={(e) => setResetPassword(e.target.value)} required minLength={6} />
          <button className="btn" disabled={busy || clients.length === 0} type="submit">Guardar contraseña</button>
        </form>
      </section>
      <section>
        <h2>Listado</h2>
        <label htmlFor="clientSearch">Buscar por nombre o usuario</label>
        <input id="clientSearch" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Nombre o usuario" />
        <div className="chips">
          {([
            ['todos', 'Todos'],
            ['activos', 'Activos'],
            ['pausados', 'Pausados'],
            ['cuota', 'Cuota pendiente'],
          ] as const).map(([value, label]) => (
            <button key={value} className={filter === value ? 'chip on' : 'chip'} type="button" onClick={() => setFilter(value)}>{label}</button>
          ))}
        </div>
        {message && <p className="ok notice">{message}</p>}
        {error && <p className="error notice">{error}</p>}
        {clients.length === 0 && <p className="empty">Todavía no hay clientes.</p>}
        {clients.length > 0 && clients.filter((client) => {
          const text = `${client.display_name} ${client.username}`.toLowerCase()
          const matches = text.includes(query.trim().toLowerCase())
          if (filter === 'activos') return matches && client.active !== false
          if (filter === 'pausados') return matches && client.active === false
          if (filter === 'cuota') return matches && (pendingPay[client.id] || 0) > 0
          return matches
        }).length === 0 && <p className="empty">No hay clientes en este filtro.</p>}
        {clients
          .filter((client) => {
            const text = `${client.display_name} ${client.username}`.toLowerCase()
            const matches = text.includes(query.trim().toLowerCase())
            if (filter === 'activos') return matches && client.active !== false
            if (filter === 'pausados') return matches && client.active === false
            if (filter === 'cuota') return matches && (pendingPay[client.id] || 0) > 0
            return matches
          })
          .map((client) => (
          <Link key={client.id} className="person-card" to={`/clientes/${client.id}`}>
            <span>
              <strong>{client.display_name}</strong>
              <span className="muted">
                @{client.username}
                {client.active === false ? ' · pausado' : ' · activo'}
                {!paymentsLoaded ? ' · cuota sin cargar' : (pendingPay[client.id] || 0) > 0 ? ' · cuota pendiente' : ' · cuota al día'}
              </span>
            </span>
            <span className="go">Ver</span>
          </Link>
        ))}
      </section>
    </>
  )
}

type DraftExercise = { name: string; target_sets: number; target_reps: string }

export function RoutinesPage() {
  const [routines, setRoutines] = useState<Routine[]>([])
  const [clients, setClients] = useState<Profile[]>([])
  const [name, setName] = useState('')
  const [exercises, setExercises] = useState<DraftExercise[]>([{ name: '', target_sets: 3, target_reps: '10' }])
  const [assignRoutine, setAssignRoutine] = useState('')
  const [assignClient, setAssignClient] = useState('')
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function refresh() {
    if (!supabase) return
    const [r, c] = await Promise.all([
      supabase.from('routines').select('*').is('client_id', null).order('created_at', { ascending: false }),
      supabase.from('profiles').select('*').eq('role', 'client').order('display_name'),
    ])
    if (r.error || c.error) setError(r.error?.message || c.error?.message || 'Error')
    setRoutines((r.data || []) as Routine[])
    setClients((c.data || []) as Profile[])
  }

  useEffect(() => {
    refresh()
  }, [])

  async function createRoutine(event: FormEvent) {
    event.preventDefault()
    if (!supabase) return
    setBusy(true)
    setError(null)
    setMessage(null)
    const { data: userData } = await supabase.auth.getUser()
    const trainerId = userData.user?.id
    if (!trainerId) {
      setBusy(false)
      setError('Sesión vencida')
      return
    }
    const { data: routine, error: routineError } = await supabase
      .from('routines')
      .insert({ name: name.trim(), created_by: trainerId })
      .select('*')
      .single()
    if (routineError || !routine) {
      setBusy(false)
      setError(routineError?.message || 'No se pudo crear la rutina')
      return
    }
    const rows = exercises
      .filter((ex) => ex.name.trim())
      .map((ex, index) => ({
        routine_id: routine.id,
        name: ex.name.trim(),
        target_sets: Number(ex.target_sets),
        target_reps: ex.target_reps.trim(),
        sort_order: index,
      }))
    const { error: exError } = await supabase.from('routine_exercises').insert(rows)
    setBusy(false)
    if (exError) {
      setError(exError.message)
      return
    }
    setMessage(`Rutina "${routine.name}" creada`)
    setName('')
    setExercises([{ name: '', target_sets: 3, target_reps: '10' }])
    await refresh()
  }

  async function assign(event: FormEvent) {
    event.preventDefault()
    if (!supabase) return
    setBusy(true)
    setError(null)
    setMessage(null)
    const { error: assignError } = await supabase.from('routine_assignments').insert({
      routine_id: assignRoutine,
      client_id: assignClient,
    })
    setBusy(false)
    if (assignError) {
      setError(assignError.message.includes('duplicate') ? 'Esa rutina ya está asignada a ese cliente' : assignError.message)
      return
    }
    setMessage('Rutina asignada')
  }

  return (
    <>
      <p className="page-kicker">Plan</p>
      <h1 className="page-title">Rutinas</h1>
      <section className="card" style={{ marginTop: 16 }}>
        <h2>Nueva rutina</h2>
        <form onSubmit={createRoutine}>
          <label htmlFor="routineName">Nombre</label>
          <input id="routineName" value={name} onChange={(e) => setName(e.target.value)} required />
          {exercises.map((exercise, index) => (
            <div className="exercise-block" key={index}>
              <label>Ejercicio {index + 1}</label>
              <input
                value={exercise.name}
                placeholder="Nombre del ejercicio"
                onChange={(e) => {
                  const next = [...exercises]
                  next[index] = { ...exercise, name: e.target.value }
                  setExercises(next)
                }}
                required
              />
              <div className="row">
                <div>
                  <label>Series</label>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={exercise.target_sets}
                    onChange={(e) => {
                      const next = [...exercises]
                      next[index] = { ...exercise, target_sets: Number(e.target.value) }
                      setExercises(next)
                    }}
                  />
                </div>
                <div>
                  <label>Reps objetivo</label>
                  <input
                    value={exercise.target_reps}
                    onChange={(e) => {
                      const next = [...exercises]
                      next[index] = { ...exercise, target_reps: e.target.value }
                      setExercises(next)
                    }}
                  />
                </div>
              </div>
            </div>
          ))}
          <button
            className="btn secondary"
            type="button"
            onClick={() => setExercises([...exercises, { name: '', target_sets: 3, target_reps: '10' }])}
          >
            Agregar ejercicio
          </button>
          <button className="btn" disabled={busy} type="submit">Guardar rutina</button>
        </form>
      </section>
      <section className="card">
        <h2>Asignar a un cliente</h2>
        <form onSubmit={assign}>
          <label htmlFor="assignRoutine">Rutina</label>
          <select id="assignRoutine" value={assignRoutine} onChange={(e) => setAssignRoutine(e.target.value)} required>
            <option value="">Elegí una rutina</option>
            {routines.map((routine) => (
              <option key={routine.id} value={routine.id}>{routine.name}</option>
            ))}
          </select>
          <label htmlFor="assignClient">Cliente</label>
          <select id="assignClient" value={assignClient} onChange={(e) => setAssignClient(e.target.value)} required>
            <option value="">Elegí un cliente</option>
            {clients.map((client) => (
              <option key={client.id} value={client.id}>{client.display_name}</option>
            ))}
          </select>
          <button className="btn" disabled={busy || routines.length === 0 || clients.length === 0} type="submit">Asignar</button>
        </form>
        {message && <p className="ok notice">{message}</p>}
        {error && <p className="error notice">{error}</p>}
      </section>
      <section>
        <h2>Guardadas</h2>
        {routines.length === 0 && <p className="empty">Todavía no hay rutinas.</p>}
        {routines.map((routine) => (
          <div key={routine.id} className="routine-card">
            <strong>{routine.name}</strong>
          </div>
        ))}
      </section>
    </>
  )
}
