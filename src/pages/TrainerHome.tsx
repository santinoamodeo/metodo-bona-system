import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import type { Profile, Routine, RoutineAssignment } from '../lib/types'
import { Phrase } from '../components/Phrase'
import { FEE_AMOUNT, feeIsDue, feeIsOverdue, formatFeeDate, markFeePaid, money, todayMendoza } from '../lib/fees'
import { WorkoutList } from './HistoryPages'

export function TrainerHome() {
  const [clients, setClients] = useState<Profile[]>([])
  const [assignments, setAssignments] = useState<RoutineAssignment[]>([])
  const [pendingPay, setPendingPay] = useState(0)
  const [overduePay, setOverduePay] = useState(0)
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
      client.from('profiles').select('fee_due_on').eq('role', 'client'),
      client.from('profiles').select('fee_due_on').eq('role', 'client'),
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
      const today = todayMendoza()
      const dueRowsList = (pay.data || []) as { fee_due_on: string | null }[]
      setPendingPay(dueRowsList.filter((row) => feeIsDue(row.fee_due_on, today)).length)
      setOverduePay(((dueRows.data || []) as { fee_due_on: string | null }[]).filter((row) => feeIsOverdue(row.fee_due_on, today)).length)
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
            <span>{pendingPay === 1 ? 'cuota por cobrar' : 'cuotas por cobrar'}</span>
          </Link>
          <Link className="stat" to="/pagos">
            <strong>{overduePay}</strong>
            <span>{overduePay === 1 ? 'cuota vencida' : 'cuotas vencidas'}</span>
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
  const navigate = useNavigate()
  const [clients, setClients] = useState<Profile[]>([])
  const [query, setQuery] = useState('')
  const [menuId, setMenuId] = useState<string | null>(null)
  const [panel, setPanel] = useState<'create' | 'reset' | 'fee' | null>(null)
  const [activeId, setActiveId] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [feeDate, setFeeDate] = useState('')
  const [resetPassword, setResetPassword] = useState('')
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const today = todayMendoza()

  async function refresh() {
    if (!supabase) return
    const { data, error: loadError } = await supabase.from('profiles').select('*').eq('role', 'client').order('display_name')
    if (loadError) setError(loadError.message)
    else setClients((data || []) as Profile[])
  }

  useEffect(() => {
    refresh()
  }, [])

  useEffect(() => {
    function close(event: MouseEvent) {
      const target = event.target as HTMLElement | null
      if (!target?.closest('.client-menu')) setMenuId(null)
    }
    document.addEventListener('click', close)
    return () => document.removeEventListener('click', close)
  }, [])

  const active = clients.find((client) => client.id === activeId) || null

  function feeText(client: Profile) {
    if (!client.fee_due_on) return 'Sin fecha de cuota'
    if (feeIsOverdue(client.fee_due_on, today)) return `Cuota vencida · ${formatFeeDate(client.fee_due_on)}`
    if (feeIsDue(client.fee_due_on, today)) return `Cuota hoy · ${money(FEE_AMOUNT)}`
    return `Próxima cuota · ${formatFeeDate(client.fee_due_on)}`
  }

  async function createClient(event: FormEvent) {
    event.preventDefault()
    if (!supabase) return
    setBusy(true)
    setError(null)
    setMessage(null)
    const { data, error: fnError } = await supabase.functions.invoke('admin-clients', {
      body: { action: 'create', username, display_name: displayName, password },
    })
    if (fnError || data?.error || !data?.id) {
      setBusy(false)
      setError(data?.error || fnError?.message || 'No se pudo crear el cliente')
      return
    }
    if (feeDate) {
      const { error: feeError } = await supabase.from('profiles').update({ fee_due_on: feeDate }).eq('id', data.id)
      if (feeError) {
        setBusy(false)
        setError(feeError.message)
        await refresh()
        return
      }
    }
    setBusy(false)
    setMessage(`Cliente creado. Usuario: ${username.trim().toLowerCase()} · Contraseña: ${password}`)
    setDisplayName('')
    setUsername('')
    setPassword('')
    setFeeDate('')
    setPanel(null)
    await refresh()
  }

  async function resetClientPassword(event: FormEvent) {
    event.preventDefault()
    if (!supabase || !active) return
    setBusy(true)
    setError(null)
    setMessage(null)
    const { data, error: fnError } = await supabase.functions.invoke('admin-clients', {
      body: { action: 'reset', client_id: active.id, password: resetPassword },
    })
    setBusy(false)
    if (fnError || data?.error) {
      setError(data?.error || fnError?.message || 'No se pudo restablecer la contraseña')
      return
    }
    setMessage(`Contraseña nueva para ${active.display_name}: ${resetPassword}`)
    setResetPassword('')
    setPanel(null)
  }

  async function saveFee(event: FormEvent) {
    event.preventDefault()
    if (!supabase || !active) return
    setBusy(true)
    setError(null)
    const { error: updateError } = await supabase.from('profiles').update({ fee_due_on: feeDate || null }).eq('id', active.id)
    setBusy(false)
    if (updateError) {
      setError(updateError.message)
      return
    }
    setPanel(null)
    setMessage(`Fecha de cuota guardada para ${active.display_name}`)
    await refresh()
  }

  async function togglePause(client: Profile) {
    if (!supabase) return
    setMenuId(null)
    const { error: updateError } = await supabase.from('profiles').update({ active: client.active === false }).eq('id', client.id)
    if (updateError) setError(updateError.message)
    else await refresh()
  }

  async function collect(client: Profile) {
    setMenuId(null)
    setBusy(true)
    const problem = await markFeePaid(client)
    setBusy(false)
    if (problem) setError(problem)
    else {
      setMessage(`Cuota marcada como paga. El próximo cobro de ${client.display_name} quedó para el mes siguiente.`)
      await refresh()
    }
  }

  const visible = clients.filter((client) => `${client.display_name} ${client.username}`.toLowerCase().includes(query.trim().toLowerCase()))

  return (
    <>
      <div className="page-head">
        <div>
          <p className="page-kicker">Cuentas</p>
          <h1 className="page-title">Clientes</h1>
        </div>
        <button className="icon-btn" type="button" aria-label="Agregar cliente" onClick={() => { setPanel('create'); setError(null) }}>+</button>
      </div>
      <label htmlFor="clientSearch">Buscar</label>
      <input id="clientSearch" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Nombre o usuario" />
      {message && <p className="ok notice">{message}</p>}
      {error && <p className="error notice">{error}</p>}
      {clients.length === 0 && <p className="empty">Todavía no hay clientes.</p>}
      {clients.length > 0 && visible.length === 0 && <p className="empty">No hay clientes con esa búsqueda.</p>}
      {visible.map((client) => (
        <div className="client-row" key={client.id}>
          <Link className="person-card" to={`/clientes/${client.id}`}>
            <span>
              <strong>{client.display_name}</strong>
              <span className="muted">
                @{client.username}
                {client.active === false ? ' · pausado' : ''}
                {` · ${feeText(client)}`}
              </span>
            </span>
          </Link>
          <div className="client-menu">
            <button
              className="icon-btn ghost"
              type="button"
              aria-label={`Opciones de ${client.display_name}`}
              aria-expanded={menuId === client.id}
              onClick={(event) => {
                event.stopPropagation()
                setMenuId((current) => current === client.id ? null : client.id)
              }}
            >
              ⋯
            </button>
            {menuId === client.id && (
              <div className="menu-pop" role="menu">
                <button type="button" role="menuitem" onClick={() => navigate(`/clientes/${client.id}`)}>Abrir ficha</button>
                <button type="button" role="menuitem" onClick={() => navigate(`/plan?cliente=${client.id}`)}>Rutina</button>
                <button type="button" role="menuitem" onClick={() => { setActiveId(client.id); setFeeDate(client.fee_due_on || ''); setPanel('fee'); setMenuId(null) }}>Fecha de cuota</button>
                {feeIsDue(client.fee_due_on, today) && (
                  <button type="button" role="menuitem" disabled={busy} onClick={() => void collect(client)}>Marcar cuota paga</button>
                )}
                <button type="button" role="menuitem" onClick={() => { setActiveId(client.id); setResetPassword(''); setPanel('reset'); setMenuId(null) }}>Restablecer contraseña</button>
                <button type="button" role="menuitem" onClick={() => void togglePause(client)}>{client.active === false ? 'Reactivar' : 'Pausar'}</button>
              </div>
            )}
          </div>
        </div>
      ))}

      {panel && (
        <div className="dialog-back" onClick={() => setPanel(null)}>
          <div className="dialog" role="dialog" aria-modal="true" onClick={(event) => event.stopPropagation()}>
            {panel === 'create' && (
              <form onSubmit={createClient}>
                <h2>Nuevo cliente</h2>
                <label htmlFor="displayName">Nombre</label>
                <input id="displayName" value={displayName} onChange={(e) => setDisplayName(e.target.value)} required />
                <label htmlFor="newUsername">Usuario</label>
                <input id="newUsername" autoCapitalize="none" value={username} onChange={(e) => setUsername(e.target.value)} required minLength={3} />
                <label htmlFor="newPassword">Contraseña inicial</label>
                <input id="newPassword" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={6} />
                <label htmlFor="newFee">Fecha de cuota</label>
                <input id="newFee" type="date" value={feeDate} onChange={(e) => setFeeDate(e.target.value)} />
                <button className="btn" disabled={busy} type="submit">Crear cliente</button>
                <button className="btn secondary" type="button" onClick={() => setPanel(null)}>Cancelar</button>
              </form>
            )}
            {panel === 'reset' && active && (
              <form onSubmit={resetClientPassword}>
                <h2>Restablecer contraseña</h2>
                <p className="muted">{active.display_name}</p>
                <label htmlFor="resetPassword">Nueva contraseña</label>
                <input id="resetPassword" value={resetPassword} onChange={(e) => setResetPassword(e.target.value)} required minLength={6} />
                <button className="btn" disabled={busy} type="submit">Guardar contraseña</button>
                <button className="btn secondary" type="button" onClick={() => setPanel(null)}>Cancelar</button>
              </form>
            )}
            {panel === 'fee' && active && (
              <form onSubmit={saveFee}>
                <h2>Fecha de cuota</h2>
                <p className="muted">{active.display_name} · {money(FEE_AMOUNT)}</p>
                <label htmlFor="feeDate">Próximo cobro</label>
                <input id="feeDate" type="date" value={feeDate} onChange={(e) => setFeeDate(e.target.value)} required />
                <button className="btn" disabled={busy} type="submit">Guardar fecha</button>
                <button className="btn secondary" type="button" onClick={() => setPanel(null)}>Cancelar</button>
              </form>
            )}
          </div>
        </div>
      )}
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
