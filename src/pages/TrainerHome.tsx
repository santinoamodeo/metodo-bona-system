import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import type { Profile, Routine, RoutineAssignment } from '../lib/types'
import { Phrase } from '../components/Phrase'
import { WorkoutList } from './HistoryPages'

export function TrainerHome() {
  const [clients, setClients] = useState<Profile[]>([])
  const [routines, setRoutines] = useState<Routine[]>([])
  const [assignments, setAssignments] = useState<RoutineAssignment[]>([])
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!supabase) return
    Promise.all([
      supabase.from('profiles').select('*').eq('role', 'client').order('display_name'),
      supabase.from('routines').select('*').is('client_id', null).order('created_at', { ascending: false }),
      supabase.from('routine_assignments').select('*'),
    ]).then(([c, r, a]) => {
      if (c.error || r.error || a.error) {
        setError(c.error?.message || r.error?.message || a.error?.message || 'Error al cargar')
        return
      }
      setClients((c.data || []) as Profile[])
      setRoutines((r.data || []) as Routine[])
      setAssignments((a.data || []) as RoutineAssignment[])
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
        <div className="stats">
          <Link className="stat" to="/clientes">
            <strong>{clients.length}</strong>
            <span>{clients.length === 1 ? 'cliente' : 'clientes'}</span>
          </Link>
          <Link className="stat" to="/rutinas">
            <strong>{routines.length}</strong>
            <span>{routines.length === 1 ? 'rutina' : 'rutinas'}</span>
          </Link>
        </div>
      </section>
      <section className="card" style={{ marginTop: 16 }}>
        <h2>Asignaciones</h2>
        <p className="muted">{assignments.length} {assignments.length === 1 ? 'rutina asignada' : 'rutinas asignadas'}</p>
        <Link className="btn" to="/plan">Armar rutina por días</Link>
        <Link className="btn secondary" to="/reportes">Reportes</Link>
        <Link className="btn secondary" to="/pagos">Cuotas</Link>
        <Link className="btn secondary" to="/rutinas">Rutinas anteriores</Link>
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
    const { data, error: loadError } = await supabase.from('profiles').select('*').eq('role', 'client').order('display_name')
    if (loadError) setError(loadError.message)
    else setClients((data || []) as Profile[])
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
        {message && <p className="ok notice">{message}</p>}
        {error && <p className="error notice">{error}</p>}
        {clients.length === 0 && <p className="empty">Todavía no hay clientes.</p>}
        {clients.map((client) => (
          <Link key={client.id} className="person-card" to={`/clientes/${client.id}`}>
            <span>
              <strong>{client.display_name}</strong>
              <span className="muted">@{client.username}</span>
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
