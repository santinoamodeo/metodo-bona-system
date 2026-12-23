import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { dayLabel } from '../lib/days'
import { cacheGet, enqueue, isOffline, mergeCache, readDraft, readSessionCache, saveDraft, saveSessionCache } from '../lib/offline'
import type { Routine, RoutineAssignment, RoutineDay, RoutineExercise } from '../lib/types'
import { Phrase } from '../components/Phrase'
import { RestTimer } from '../components/RestTimer'
import { ClientFiles, useOpenPayments } from './OpsPages'
import { BORG } from '../lib/borg'

type AssignmentView = RoutineAssignment & { routines: Routine | null }

const FELT_OPTIONS = ['Bien', 'Cansado', 'Con molestia']

export function ClientHome() {
  const { profile } = useAuth()
  const [items, setItems] = useState<AssignmentView[]>([])
  const [nextDay, setNextDay] = useState<{ id: string; day_number: number; title: string | null; routine: string } | null>(null)
  const [pendingSurveys, setPendingSurveys] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const pendingPayments = useOpenPayments(profile?.id)

  useEffect(() => {
    if (!supabase || !profile) return
    const client = supabase
    const homeKey = `home:${profile.id}`
    if (isOffline()) {
      cacheGet<{ items: AssignmentView[]; nextDay: typeof nextDay; pendingSurveys: number }>(homeKey).then((cached) => {
        if (!cached) {
          setError('Sin conexión y todavía no hay una rutina guardada en este celular.')
          return
        }
        setItems(cached.items)
        setNextDay(cached.nextDay)
        setPendingSurveys(cached.pendingSurveys)
      })
      return
    }

    client
      .from('routine_assignments')
      .select('*, routines(*)')
      .eq('client_id', profile.id)
      .order('assigned_at', { ascending: false })
      .then(({ data, error: loadError }) => {
        if (loadError) setError(loadError.message)
        else {
          const nextItems = (data || []) as AssignmentView[]
          setItems(nextItems)
          void mergeCache(homeKey, { items: nextItems }, { items: nextItems, nextDay: null, pendingSurveys: 0 })
        }
      })
      .then(undefined, () => {
        cacheGet<{ items: AssignmentView[]; nextDay: typeof nextDay; pendingSurveys: number }>(homeKey).then((cached) => {
          if (cached) setItems(cached.items)
        })
      })

    client
      .from('routines')
      .select('*')
      .eq('client_id', profile.id)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()
      .then(async ({ data: routine, error: routineError }) => {
        if (routineError) {
          setError(routineError.message)
          return
        }
        if (!routine) return
        const [{ data: days }, { data: done }] = await Promise.all([
          client.from('routine_days').select('*').eq('routine_id', routine.id).order('day_number'),
          client.from('workout_logs').select('day_id').eq('client_id', profile.id).not('completed_at', 'is', null),
        ])
        const completed = new Set((done || []).map((row) => row.day_id).filter(Boolean))
        const ordered = (days || []) as RoutineDay[]
        const upcoming = ordered.find((day) => !completed.has(day.id)) || ordered[0]
        const next = upcoming
          ? { id: upcoming.id, day_number: upcoming.day_number, title: upcoming.title, routine: routine.name }
          : null
        if (next) setNextDay(next)
        const { count } = await client
          .from('survey_assignments')
          .select('id', { count: 'exact', head: true })
          .eq('client_id', profile.id)
          .is('completed_at', null)
        setPendingSurveys(count || 0)
        await mergeCache(homeKey, { nextDay: next, pendingSurveys: count || 0 }, { items: [], nextDay: next, pendingSurveys: count || 0 })
      })
      .then(undefined, () => {
        cacheGet<{ items: AssignmentView[]; nextDay: typeof nextDay; pendingSurveys: number }>(homeKey).then((cached) => {
          if (!cached) {
            setError('No se pudo cargar la rutina. Probá de nuevo cuando vuelva internet.')
            return
          }
          setItems(cached.items)
          setNextDay(cached.nextDay)
          setPendingSurveys(cached.pendingSurveys)
        })
      })
  }, [profile])

  return (
    <section className="client-home">
      <p className="page-kicker">Tu entrenamiento</p>
      <h1 className="page-title">Hola, {profile?.display_name}</h1>
      <Phrase />
      <p className="page-lead">Abrí la rutina y anotá cada serie con el pulgar.</p>
      {(pendingPayments > 0 || pendingSurveys > 0) && (
        <div className="notice-stack">
          {pendingPayments > 0 && <Link className="notice-pill" to="/pagos">Tenés la cuota para pagar</Link>}
          {pendingSurveys > 0 && <Link className="notice-pill" to="/encuestas">{pendingSurveys === 1 ? 'Tenés 1 encuesta pendiente' : `Tenés ${pendingSurveys} encuestas pendientes`}</Link>}
        </div>
      )}
      {error && <p className="error notice">{error}</p>}
      {nextDay && (
        <Link className="routine-card session-card" to={`/dia/${nextDay.id}`}>
          <span>
            <strong>{nextDay.routine}</strong>
            <span className="muted">{dayLabel(nextDay)} · próxima sesión</span>
          </span>
          <span className="go">Empezar</span>
        </Link>
      )}
      {items.length === 0 && !nextDay && <p className="empty">Todavía no tenés una rutina asignada.</p>}
      {items.map((item) => (
        <Link key={item.id} className="routine-card" to={`/rutina/${item.id}`}>
          <span>
            <strong>{item.routines?.name || 'Rutina'}</strong>
            <span className="muted">Tocá para cargar las series</span>
          </span>
          <span className="go">Abrir</span>
        </Link>
      ))}
      <div className="link-row">
        <Link className="btn secondary" to="/progreso">Ver progreso</Link>
        <Link className="btn secondary" to="/historial">Ver historial</Link>
      </div>
      {profile && <ClientFiles clientId={profile.id} canUpload={false} />}
    </section>
  )
}

type SetDraft = {
  weight: string
  reps: string
  borg: string
  notes: string
}

export function WorkoutPage() {
  const { assignmentId } = useParams()
  const { profile } = useAuth()
  const [routine, setRoutine] = useState<Routine | null>(null)
  const [exercises, setExercises] = useState<RoutineExercise[]>([])
  const [drafts, setDrafts] = useState<Record<string, SetDraft[]>>({})
  const [felt, setFelt] = useState('')
  const [notes, setNotes] = useState('')
  const [message, setMessage] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [needsWellness, setNeedsWellness] = useState(false)
  const [workoutId, setWorkoutId] = useState<string | null>(null)
  const [restLeft, setRestLeft] = useState<number | null>(null)
  const [manualRest, setManualRest] = useState('90')
  const stopRest = useCallback(() => setRestLeft(null), [])
  const [scores, setScores] = useState<{ sleep: number | null; stress: number | null; fatigue: number | null; soreness: number | null }>({
    sleep: null,
    stress: null,
    fatigue: null,
    soreness: null,
  })

  useEffect(() => {
    if (!assignmentId || !profile) return
    const clientId = profile.id

    async function apply(nextRoutine: Routine, list: RoutineExercise[], openId: string | null) {
      setRoutine(nextRoutine)
      setExercises(list)
      const nextDrafts: Record<string, SetDraft[]> = {}
      for (const exercise of list) {
        nextDrafts[exercise.id] = Array.from({ length: exercise.target_sets }, () => ({
          weight: '',
          reps: '',
          borg: '',
          notes: '',
        }))
      }
      if (openId) {
        const saved = await readDraft<Record<string, SetDraft[]>>(`legacy:${openId}`)
        setDrafts(saved || nextDrafts)
        setWorkoutId(openId)
        setNeedsWellness(false)
        setSaved(false)
      } else {
        setDrafts(nextDrafts)
        setNeedsWellness(true)
        setSaved(false)
      }
      setLoaded(true)
    }

    async function loadCached() {
      const cached = await readSessionCache<{ routine: Routine; exercises: RoutineExercise[]; workoutId: string | null }>(`legacy:${assignmentId}`)
      if (!cached) {
        setError('Sin conexión y esta rutina todavía no está guardada en el celular.')
        return
      }
      await apply(cached.routine, cached.exercises, cached.workoutId)
    }

    if (!supabase || isOffline()) {
      void loadCached()
      return
    }

    const client = supabase
    client
      .from('routine_assignments')
      .select('*, routines(*)')
      .eq('id', assignmentId)
      .maybeSingle()
      .then(async ({ data, error: loadError }) => {
        if (loadError || !data) {
          await loadCached()
          return
        }
        const nextRoutine = data.routines as Routine
        const { data: exData, error: exError } = await client
          .from('routine_exercises')
          .select('*')
          .eq('routine_id', data.routine_id)
          .order('sort_order')
        if (exError) {
          setError(exError.message)
          return
        }
        const list = (exData || []) as RoutineExercise[]
        const { data: open } = await client
          .from('workout_logs')
          .select('id')
          .eq('client_id', clientId)
          .eq('assignment_id', assignmentId)
          .is('completed_at', null)
          .order('performed_at', { ascending: false })
          .limit(1)
        const openId = open?.[0]?.id || null
        await apply(nextRoutine, list, openId)
        await saveSessionCache(`legacy:${assignmentId}`, { routine: nextRoutine, exercises: list, workoutId: openId })
      })
      .then(undefined, () => {
        void loadCached()
      })
  }, [assignmentId, profile])

  const canSave = useMemo(() => exercises.length > 0, [exercises.length])

  function updateSet(exerciseId: string, index: number, patch: Partial<SetDraft>) {
    setDrafts((current) => {
      const sets = [...(current[exerciseId] || [])]
      sets[index] = { ...sets[index], ...patch }
      const next = { ...current, [exerciseId]: sets }
      if (workoutId) void saveDraft(`legacy:${workoutId}`, next)
      return next
    })
  }

  async function startSession(event: FormEvent) {
    event.preventDefault()
    if (!profile || !assignmentId || !routine) return
    if (scores.sleep === null || scores.stress === null || scores.fatigue === null || scores.soreness === null) return
    setBusy(true)
    setError(null)
    const wellnessId = crypto.randomUUID()
    const nextWorkoutId = crypto.randomUUID()
    const wellnessRow = {
      id: wellnessId,
      client_id: profile.id,
      sleep: scores.sleep,
      stress: scores.stress,
      fatigue: scores.fatigue,
      soreness: scores.soreness,
    }
    const workoutRow = { id: nextWorkoutId, client_id: profile.id, assignment_id: assignmentId, wellness_id: wellnessId }

    async function keepLocal() {
      await enqueue({ kind: 'wellness', payload: wellnessRow })
      await enqueue({ kind: 'workout', payload: workoutRow })
      await saveSessionCache(`legacy:${assignmentId}`, { routine, exercises, workoutId: nextWorkoutId })
      setWorkoutId(nextWorkoutId)
      setNeedsWellness(false)
      setSaved(false)
      setMessage('Sesión empezada sin conexión. Se sube cuando vuelva internet.')
    }

    if (!supabase || isOffline()) {
      await keepLocal()
      setBusy(false)
      return
    }
    const { error: wellnessError } = await supabase.from('wellness_checks').insert(wellnessRow)
    if (wellnessError) {
      await keepLocal()
      setBusy(false)
      return
    }
    const { error: workoutError } = await supabase.from('workout_logs').insert(workoutRow)
    setBusy(false)
    if (workoutError) {
      await enqueue({ kind: 'workout', payload: workoutRow })
    }
    await saveSessionCache(`legacy:${assignmentId}`, { routine, exercises, workoutId: nextWorkoutId })
    setWorkoutId(nextWorkoutId)
    setNeedsWellness(false)
    setSaved(false)
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    if (!profile || !assignmentId || !workoutId) return
    setBusy(true)
    setError(null)
    setMessage(null)
    const pending = exercises.flatMap((exercise) =>
      (drafts[exercise.id] || [])
        .map((set, index) => ({
          exercise_id: exercise.id,
          set_number: index + 1,
          weight_kg: set.weight === '' ? null : Number(set.weight),
          reps: set.reps === '' ? null : Number(set.reps),
          borg: set.borg === '' ? null : Number(set.borg),
          notes: set.notes.trim() || null,
        }))
        .filter((set) => set.weight_kg !== null || set.reps !== null || set.borg !== null || set.notes),
    )
    if (pending.length === 0) {
      setBusy(false)
      setError('Anotá al menos una serie antes de guardar')
      return
    }
    const rows = pending.map((set) => ({ ...set, workout_log_id: workoutId }))
    const completedAt = new Date().toISOString()
    const closePayload = {
      id: workoutId,
      completed_at: completedAt,
      felt: felt.trim() || null,
      notes: notes.trim() || null,
    }

    async function keepLocal() {
      await enqueue({ kind: 'sets', payload: { rows } })
      await enqueue({ kind: 'complete', payload: closePayload })
      await enqueue({ kind: 'after-workout', payload: {} })
      await saveSessionCache(`legacy:${assignmentId}`, { routine, exercises, workoutId: null })
      setSaved(true)
      setMessage('Entrenamiento guardado en el celular. Se sube cuando vuelva internet.')
    }

    if (!supabase || isOffline()) {
      await keepLocal()
      setBusy(false)
      return
    }
    const { error: insertError } = await supabase.from('set_logs').insert(rows)
    if (insertError) {
      await keepLocal()
      setBusy(false)
      return
    }
    const { error: closeError } = await supabase
      .from('workout_logs')
      .update({
        felt: closePayload.felt,
        notes: closePayload.notes,
        completed_at: completedAt,
      })
      .eq('id', workoutId)
    setBusy(false)
    if (closeError) {
      setError(closeError.message)
      return
    }
    const { data: opened } = await supabase.rpc('open_after_workout_surveys')
    await saveSessionCache(`legacy:${assignmentId}`, { routine, exercises, workoutId: null })
    setSaved(true)
    setMessage(opened ? 'Entrenamiento guardado. Tenés una encuesta para responder.' : 'Entrenamiento guardado')
  }

  if (loaded && needsWellness) {
    const items = [
      ['sleep', 'Calidad del sueño'],
      ['stress', 'Estrés'],
      ['fatigue', 'Fatiga'],
      ['soreness', 'Dolor muscular'],
    ] as const
    return (
      <form onSubmit={startSession}>
        <Link className="back" to="/">← Tus rutinas</Link>
        <p className="page-kicker">Antes de empezar</p>
        <h1 className="page-title">Wellness</h1>
        <p className="page-lead">1 es mejor y 7 es peor. Sin esto no arranca la sesión.</p>
        {items.map(([key, label]) => (
          <section className="card" key={key}>
            <h2>{label}</h2>
            <div className="score-row">
              {[1, 2, 3, 4, 5, 6, 7].map((value) => (
                <button
                  key={value}
                  className={scores[key] === value ? 'score on' : 'score'}
                  type="button"
                  onClick={() => setScores((current) => ({ ...current, [key]: value }))}
                >
                  {value}
                </button>
              ))}
            </div>
          </section>
        ))}
        {error && <p className="error notice">{error}</p>}
        <button className="btn" disabled={busy || items.some(([key]) => scores[key] === null)} type="submit">Empezar sesión</button>
      </form>
    )
  }

  return (
    <form className="workout-form" onSubmit={save}>
      <Link className="back" to="/">← Tus rutinas</Link>
      <p className="page-kicker">Rutina</p>
      <h1 className="page-title">{routine?.name || 'Rutina'}</h1>
      {restLeft !== null && <RestTimer seconds={restLeft} onDone={stopRest} />}
      <div className="manual-timer">
        <label htmlFor="legacyRest">Descanso manual, en segundos</label>
        <div className="inline-add">
          <input id="legacyRest" inputMode="numeric" value={manualRest} onChange={(e) => setManualRest(e.target.value)} />
          <button className="btn secondary" type="button" onClick={() => setRestLeft(Math.max(1, Number(manualRest) || 0))}>Iniciar</button>
        </div>
      </div>
      {!loaded && <p className="page-lead">Cargando rutina…</p>}
      {loaded && exercises.map((exercise) => (
        <section className="card exercise-block" key={exercise.id}>
          <div className="exercise-head">
            <h2>{exercise.name}</h2>
            <span className="muted">{exercise.target_sets} × {exercise.target_reps}</span>
          </div>
          {(drafts[exercise.id] || []).map((set, index) => (
            <div className="set-card" key={index}>
              <span className="set-label">Serie {index + 1}</span>
              <div className="set-grid">
                <div>
                  <label htmlFor={`${exercise.id}-${index}-kg`}>Kg</label>
                  <input
                    id={`${exercise.id}-${index}-kg`}
                    inputMode="decimal"
                    placeholder=""
                    value={set.weight}
                    onChange={(e) => updateSet(exercise.id, index, { weight: e.target.value })}
                  />
                </div>
                <div>
                  <label htmlFor={`${exercise.id}-${index}-reps`}>Reps</label>
                  <input
                    id={`${exercise.id}-${index}-reps`}
                    inputMode="numeric"
                    placeholder=""
                    value={set.reps}
                    onChange={(e) => updateSet(exercise.id, index, { reps: e.target.value })}
                  />
                </div>
                <div className="borg-field">
                  <label htmlFor={`${exercise.id}-${index}-borg`}>Borg</label>
                  <select
                    id={`${exercise.id}-${index}-borg`}
                    value={set.borg}
                    onChange={(e) => updateSet(exercise.id, index, { borg: e.target.value })}
                  >
                    <option value="">—</option>
                    {BORG.map((item) => <option key={item.value} value={item.value}>{item.value} · {item.label}</option>)}
                  </select>
                </div>
              </div>
              <input
                className="set-note"
                placeholder="Nota de la serie"
                value={set.notes}
                onChange={(e) => updateSet(exercise.id, index, { notes: e.target.value })}
              />
              {(exercise.rest_seconds ?? 90) > 0 && (
                <button className="btn secondary" type="button" onClick={() => setRestLeft(exercise.rest_seconds ?? 90)}>
                  Terminé la serie · descanso {exercise.rest_seconds ?? 90}s
                </button>
              )}
            </div>
          ))}
        </section>
      ))}
      <section className="card">
        <h2>Cómo te fue</h2>
        <div className="chips">
          {FELT_OPTIONS.map((option) => (
            <button
              key={option}
              className={felt === option ? 'chip on' : 'chip'}
              type="button"
              onClick={() => setFelt(option)}
            >
              {option}
            </button>
          ))}
        </div>
        <label htmlFor="felt">O escribilo</label>
        <input id="felt" value={felt} onChange={(e) => setFelt(e.target.value)} placeholder="Bien, cansado, con molestia…" />
        <label htmlFor="notes">Notas del entrenamiento</label>
        <textarea id="notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
        {message && <p className="ok notice">{message}</p>}
        {message?.includes('encuesta') && <Link className="btn secondary" to="/encuestas">Responder encuesta</Link>}
        {error && <p className="error notice">{error}</p>}
      </section>
      <div className="save-bar">
        <button className="btn" disabled={busy || !canSave || !loaded || saved} type="submit">Guardar series</button>
      </div>
    </form>
  )
}
