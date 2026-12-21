import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { RestTimer } from '../components/RestTimer'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'
import { dayLabel } from '../lib/days'
import { enqueue, flushQueue, isOffline, readDraft, readSessionCache, saveDraft, saveSessionCache } from '../lib/offline'
import type { DayExercise, EffortKind, ExerciseKind, LibraryExercise, Profile, Routine, RoutineDay } from '../lib/types'

const KIND_LABEL: Record<ExerciseKind, string> = {
  strength: 'Fuerza',
  bodyweight: 'Peso corporal',
  cardio: 'Cardio',
  duration: 'Duración',
}

const WELLNESS = [
  { key: 'sleep', label: 'Calidad del sueño' },
  { key: 'stress', label: 'Estrés' },
  { key: 'fatigue', label: 'Fatiga' },
  { key: 'soreness', label: 'Dolor muscular' },
] as const

type WellnessKey = (typeof WELLNESS)[number]['key']

export function PlanPage() {
  const [library, setLibrary] = useState<LibraryExercise[]>([])
  const [clients, setClients] = useState<Profile[]>([])
  const [routines, setRoutines] = useState<Routine[]>([])
  const [days, setDays] = useState<RoutineDay[]>([])
  const [dayExercises, setDayExercises] = useState<DayExercise[]>([])
  const [selectedRoutine, setSelectedRoutine] = useState('')
  const [selectedDay, setSelectedDay] = useState('')
  const [exerciseName, setExerciseName] = useState('')
  const [exerciseKind, setExerciseKind] = useState<ExerciseKind>('strength')
  const [description, setDescription] = useState('')
  const [videoUrl, setVideoUrl] = useState('')
  const [routineName, setRoutineName] = useState('')
  const [routineClient, setRoutineClient] = useState('')
  const [dayNumber, setDayNumber] = useState('1')
  const [newDayTitle, setNewDayTitle] = useState('')
  const [dayTitle, setDayTitle] = useState('')
  const [pickedExercise, setPickedExercise] = useState('')
  const [targetSets, setTargetSets] = useState('3')
  const [targetReps, setTargetReps] = useState('10')
  const [targetDetail, setTargetDetail] = useState('')
  const [effort, setEffort] = useState<EffortKind>('rpe')
  const [restSeconds, setRestSeconds] = useState('90')
  const [groupKey, setGroupKey] = useState('')
  const [groupKind, setGroupKind] = useState<'superset' | 'circuit'>('superset')
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function refresh(routineId = selectedRoutine, dayId = selectedDay) {
    if (!supabase) return
    const [lib, people, plans] = await Promise.all([
      supabase.from('exercise_library').select('*').order('name'),
      supabase.from('profiles').select('*').eq('role', 'client').order('display_name'),
      supabase.from('routines').select('*').not('client_id', 'is', null).order('created_at', { ascending: false }),
    ])
    if (lib.error || people.error || plans.error) {
      setError(lib.error?.message || people.error?.message || plans.error?.message || 'No se pudo cargar el plan')
      return
    }
    setLibrary((lib.data || []) as LibraryExercise[])
    setClients((people.data || []) as Profile[])
    setRoutines((plans.data || []) as Routine[])
    if (!routineId) {
      setDays([])
      setDayExercises([])
      return
    }
    const { data: dayData, error: dayError } = await supabase.from('routine_days').select('*').eq('routine_id', routineId).order('day_number')
    if (dayError) {
      setError(dayError.message)
      return
    }
    const nextDays = (dayData || []) as RoutineDay[]
    setDays(nextDays)
    const lastDay = nextDays[nextDays.length - 1]?.day_number || 0
    setDayNumber(String(Math.min(21, lastDay + 1)))
    const activeDay = nextDays.some((day) => day.id === dayId) ? dayId : nextDays[0]?.id || ''
    setSelectedDay(activeDay)
    if (activeDay !== selectedDay) setDayTitle(nextDays.find((day) => day.id === activeDay)?.title || '')
    if (!activeDay) {
      setDayExercises([])
      return
    }
    const { data: exData, error: exError } = await supabase
      .from('day_exercises')
      .select('*, exercise_library(*)')
      .eq('day_id', activeDay)
      .order('sort_order')
    if (exError) setError(exError.message)
    else setDayExercises((exData || []) as DayExercise[])
  }

  useEffect(() => {
    refresh()
  }, [])

  async function createExercise(event: FormEvent) {
    event.preventDefault()
    if (!supabase) return
    setBusy(true)
    setError(null)
    setMessage(null)
    const url = videoUrl.trim()
    if (url && !/^https?:\/\//i.test(url)) {
      setBusy(false)
      setError('El video tiene que ser un link de YouTube o Instagram')
      return
    }
    const { error: insertError } = await supabase.from('exercise_library').insert({
      name: exerciseName.trim(),
      kind: exerciseKind,
      description: description.trim() || null,
      video_url: url || null,
    })
    setBusy(false)
    if (insertError) {
      setError(insertError.message)
      return
    }
    setExerciseName('')
    setDescription('')
    setVideoUrl('')
    setMessage('Ejercicio guardado en la biblioteca')
    await refresh()
  }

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
    const { data, error: insertError } = await supabase
      .from('routines')
      .insert({ name: routineName.trim(), created_by: trainerId, client_id: routineClient })
      .select('*')
      .single()
    setBusy(false)
    if (insertError || !data) {
      setError(insertError?.message || 'No se pudo crear la rutina')
      return
    }
    setRoutineName('')
    setSelectedRoutine(data.id)
    setMessage('Rutina creada. Ahora sumá los días.')
    await refresh(data.id, '')
  }

  async function createDay(event: FormEvent) {
    event.preventDefault()
    if (!supabase || !selectedRoutine) return
    setBusy(true)
    setError(null)
    setMessage(null)
    const { data, error: insertError } = await supabase
      .from('routine_days')
      .insert({ routine_id: selectedRoutine, day_number: Number(dayNumber), title: newDayTitle.trim() || null })
      .select('*')
      .single()
    setBusy(false)
    if (insertError || !data) {
      setError(insertError?.message.includes('duplicate') ? 'Ese día ya existe en la rutina' : insertError?.message || 'No se pudo crear el día')
      return
    }
    setNewDayTitle('')
    setMessage(`${dayLabel(data as RoutineDay)} creado`)
    await refresh(selectedRoutine, data.id)
  }

  async function saveDayTitle(event: FormEvent) {
    event.preventDefault()
    if (!supabase || !selectedDay) return
    setBusy(true)
    setError(null)
    setMessage(null)
    const title = dayTitle.trim() || null
    const { error: updateError } = await supabase.from('routine_days').update({ title }).eq('id', selectedDay)
    setBusy(false)
    if (updateError) {
      setError(updateError.message)
      return
    }
    setMessage(title ? 'Nombre del día guardado' : 'El día quedó sin nombre')
    await refresh(selectedRoutine, selectedDay)
  }

  async function addDayExercise(event: FormEvent) {
    event.preventDefault()
    if (!supabase || !selectedDay) return
    setBusy(true)
    setError(null)
    setMessage(null)
    const { error: insertError } = await supabase.from('day_exercises').insert({
      day_id: selectedDay,
      exercise_id: pickedExercise,
      sort_order: dayExercises.length,
      target_sets: targetSets ? Number(targetSets) : null,
      target_reps: targetReps.trim() || null,
      target_detail: targetDetail.trim() || null,
      effort,
      rest_seconds: Number(restSeconds) || 0,
      group_key: groupKey || null,
      group_kind: groupKey ? groupKind : null,
    })
    setBusy(false)
    if (insertError) {
      setError(insertError.message)
      return
    }
    setMessage('Ejercicio sumado al día')
    await refresh(selectedRoutine, selectedDay)
  }

  const clientName = (id: string | null) => clients.find((client) => client.id === id)?.display_name || 'Cliente'

  return (
    <>
      <p className="page-kicker">Plan del alumno</p>
      <h1 className="page-title">Rutina por días</h1>
      <p className="page-lead">Armá la biblioteca y después la rutina de cada cliente, día por día.</p>

      <section className="card" style={{ marginTop: 16 }}>
        <h2>Biblioteca</h2>
        <form onSubmit={createExercise}>
          <label htmlFor="exerciseName">Ejercicio</label>
          <input id="exerciseName" value={exerciseName} onChange={(e) => setExerciseName(e.target.value)} required />
          <label htmlFor="exerciseKind">Tipo</label>
          <select id="exerciseKind" value={exerciseKind} onChange={(e) => setExerciseKind(e.target.value as ExerciseKind)}>
            {Object.entries(KIND_LABEL).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
          <label htmlFor="exerciseDescription">Descripción</label>
          <textarea id="exerciseDescription" value={description} onChange={(e) => setDescription(e.target.value)} />
          <label htmlFor="exerciseVideo">Video de YouTube o Instagram</label>
          <input id="exerciseVideo" value={videoUrl} onChange={(e) => setVideoUrl(e.target.value)} placeholder="https://" />
          <button className="btn" disabled={busy} type="submit">Guardar ejercicio</button>
        </form>
        {library.length === 0 && <p className="empty">Todavía no hay ejercicios.</p>}
        {library.map((exercise) => (
          <div className="person-card" key={exercise.id}>
            <span>
              <strong>{exercise.name}</strong>
              <span className="muted">{KIND_LABEL[exercise.kind]}</span>
            </span>
          </div>
        ))}
      </section>

      <section className="card">
        <h2>Nueva rutina</h2>
        <form onSubmit={createRoutine}>
          <label htmlFor="planName">Nombre</label>
          <input id="planName" value={routineName} onChange={(e) => setRoutineName(e.target.value)} required />
          <label htmlFor="planClient">Cliente</label>
          <select id="planClient" value={routineClient} onChange={(e) => setRoutineClient(e.target.value)} required>
            <option value="">Elegí un cliente</option>
            {clients.map((client) => (
              <option key={client.id} value={client.id}>{client.display_name}</option>
            ))}
          </select>
          <button className="btn" disabled={busy || clients.length === 0} type="submit">Crear rutina</button>
        </form>
      </section>

      <section className="card">
        <h2>Días</h2>
        <label htmlFor="planRoutine">Rutina</label>
        <select
          id="planRoutine"
          value={selectedRoutine}
          onChange={(e) => {
            setSelectedRoutine(e.target.value)
            refresh(e.target.value, '')
          }}
        >
          <option value="">Elegí una rutina</option>
          {routines.map((routine) => (
            <option key={routine.id} value={routine.id}>{routine.name} · {clientName(routine.client_id)}</option>
          ))}
        </select>
        {selectedRoutine && (
          <form onSubmit={createDay}>
            <label htmlFor="dayNumber">Número de día</label>
            <input id="dayNumber" type="number" min={1} max={21} value={dayNumber} onChange={(e) => setDayNumber(e.target.value)} required />
            <label htmlFor="newDayTitle">Nombre del día</label>
            <input id="newDayTitle" value={newDayTitle} onChange={(e) => setNewDayTitle(e.target.value)} placeholder="Tren superior" maxLength={80} />
            <button className="btn secondary" disabled={busy} type="submit">Agregar día</button>
          </form>
        )}
        <div className="chips">
          {days.map((day) => (
            <button
              key={day.id}
              className={selectedDay === day.id ? 'chip on' : 'chip'}
              type="button"
              onClick={() => {
                setSelectedDay(day.id)
                setDayTitle(day.title || '')
                refresh(selectedRoutine, day.id)
              }}
            >
              {dayLabel(day)}
            </button>
          ))}
        </div>
        {selectedDay && (
          <form onSubmit={saveDayTitle}>
            <label htmlFor="dayTitle">Nombre de este día</label>
            <input id="dayTitle" value={dayTitle} onChange={(e) => setDayTitle(e.target.value)} placeholder="Tren inferior" maxLength={80} />
            <button className="btn secondary" disabled={busy} type="submit">Guardar nombre</button>
          </form>
        )}
        {selectedDay && (
          <form onSubmit={addDayExercise}>
            <label htmlFor="pickedExercise">Ejercicio</label>
            <select id="pickedExercise" value={pickedExercise} onChange={(e) => setPickedExercise(e.target.value)} required>
              <option value="">Elegí un ejercicio</option>
              {library.map((exercise) => (
                <option key={exercise.id} value={exercise.id}>{exercise.name}</option>
              ))}
            </select>
            <div className="row">
              <div>
                <label htmlFor="targetSets">Series</label>
                <input id="targetSets" type="number" min={1} max={20} value={targetSets} onChange={(e) => setTargetSets(e.target.value)} />
              </div>
              <div>
                <label htmlFor="targetReps">Reps o tiempo</label>
                <input id="targetReps" value={targetReps} onChange={(e) => setTargetReps(e.target.value)} />
              </div>
            </div>
            <label htmlFor="targetDetail">Detalle</label>
            <input id="targetDetail" value={targetDetail} onChange={(e) => setTargetDetail(e.target.value)} placeholder="Distancia, ritmo o nota corta" />
            <label htmlFor="effort">Esfuerzo</label>
            <select id="effort" value={effort} onChange={(e) => setEffort(e.target.value as EffortKind)}>
              <option value="rpe">RPE</option>
              <option value="rir">RIR</option>
            </select>
            <label htmlFor="restSeconds">Descanso entre series, en segundos</label>
            <input id="restSeconds" type="number" min={0} max={600} value={restSeconds} onChange={(e) => setRestSeconds(e.target.value)} />
            <div className="row">
              <div>
                <label htmlFor="groupKey">Grupo</label>
                <select id="groupKey" value={groupKey} onChange={(e) => setGroupKey(e.target.value)}>
                  <option value="">Suelto</option>
                  {['A', 'B', 'C', 'D'].map((key) => <option key={key} value={key}>Grupo {key}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="groupKind">Tipo de grupo</label>
                <select id="groupKind" value={groupKind} onChange={(e) => setGroupKind(e.target.value as 'superset' | 'circuit')} disabled={!groupKey}>
                  <option value="superset">Superserie</option>
                  <option value="circuit">Circuito</option>
                </select>
              </div>
            </div>
            <button className="btn" disabled={busy || library.length === 0} type="submit">Sumar al día</button>
          </form>
        )}
        {dayExercises.map((item) => (
          <div className="person-card" key={item.id}>
            <span>
              <strong>{item.exercise_library?.name || 'Ejercicio'}</strong>
              <span className="muted">
                {item.target_sets ? `${item.target_sets} series` : 'Sin series'}
                {item.target_reps ? ` · ${item.target_reps}` : ''}
                {` · ${item.effort.toUpperCase()}`}
                {` · ${item.rest_seconds ?? 90}s`}
                {item.group_key ? ` · ${item.group_kind === 'circuit' ? 'Circuito' : 'Superserie'} ${item.group_key}` : ''}
              </span>
            </span>
          </div>
        ))}
        {message && <p className="ok notice">{message}</p>}
        {error && <p className="error notice">{error}</p>}
      </section>
    </>
  )
}

export function DaySessionPage() {
  const { dayId } = useParams()
  const { profile } = useAuth()
  const [day, setDay] = useState<RoutineDay | null>(null)
  const [routine, setRoutine] = useState<Routine | null>(null)
  const [exercises, setExercises] = useState<DayExercise[]>([])
  const [workoutId, setWorkoutId] = useState<string | null>(null)
  const [scores, setScores] = useState<Record<WellnessKey, number | null>>({ sleep: null, stress: null, fatigue: null, soreness: null })
  const [drafts, setDrafts] = useState<Record<string, { load: string; reps: string; effort: string; notes: string }[]>>({})
  const [felt, setFelt] = useState('')
  const [notes, setNotes] = useState('')
  const [ready, setReady] = useState(false)
  const [needsWellness, setNeedsWellness] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [restLeft, setRestLeft] = useState<number | null>(null)
  const stopRest = useCallback(() => setRestLeft(null), [])

  useEffect(() => {
    if (!dayId || !profile) return
    const clientId = profile.id

    async function applySession(nextDay: RoutineDay, nextRoutine: Routine | null, list: DayExercise[], openId: string | null) {
      setDay(nextDay)
      setRoutine(nextRoutine)
      setExercises(list)
      const nextDrafts: typeof drafts = {}
      for (const exercise of list) {
        const count = exercise.target_sets && exercise.target_sets > 0 ? exercise.target_sets : 1
        nextDrafts[exercise.id] = Array.from({ length: count }, () => ({ load: '', reps: '', effort: '', notes: '' }))
      }
      if (openId) {
        const savedDrafts = await readDraft<typeof drafts>(openId)
        setWorkoutId(openId)
        setNeedsWellness(false)
        setSaved(false)
        setDrafts(savedDrafts || nextDrafts)
      } else {
        setDrafts(nextDrafts)
        setNeedsWellness(true)
        setSaved(false)
      }
      setReady(true)
    }

    async function loadCached() {
      const cached = await readSessionCache<{
        day: RoutineDay
        routine: Routine | null
        exercises: DayExercise[]
        workoutId: string | null
      }>(dayId || '')
      if (!cached) {
        setError('Sin conexión y esta sesión todavía no está guardada en el celular.')
        return
      }
      await applySession(cached.day, cached.routine, cached.exercises, cached.workoutId)
    }

    if (!supabase || isOffline()) {
      void loadCached()
      return
    }

    const client = supabase
    Promise.all([
      client.from('routine_days').select('*').eq('id', dayId).maybeSingle(),
      client.from('day_exercises').select('*, exercise_library(*)').eq('day_id', dayId).order('sort_order'),
      client.from('workout_logs').select('*').eq('client_id', clientId).eq('day_id', dayId).is('completed_at', null).order('performed_at', { ascending: false }).limit(1),
    ]).then(async ([dayResult, exerciseResult, openResult]) => {
      if (dayResult.error || !dayResult.data) {
        await loadCached()
        if (!dayResult.data && dayResult.error) setError(dayResult.error.message)
        return
      }
      const nextDay = dayResult.data as RoutineDay
      const { data: routineData } = await client.from('routines').select('*').eq('id', nextDay.routine_id).maybeSingle()
      const list = (exerciseResult.data || []) as DayExercise[]
      const openId = openResult.data?.[0]?.id || null
      await applySession(nextDay, (routineData as Routine | null) ?? null, list, openId)
      await saveSessionCache(dayId, {
        day: nextDay,
        routine: (routineData as Routine | null) ?? null,
        exercises: list,
        workoutId: openId,
      })
    }).catch(() => {
      void loadCached()
    })
  }, [dayId, profile])

  const wellnessComplete = useMemo(() => WELLNESS.every((item) => scores[item.key] !== null), [scores])

  async function startSession(event: FormEvent) {
    event.preventDefault()
    if (!profile || !dayId || !wellnessComplete || !day) return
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
    const workoutRow = { id: nextWorkoutId, client_id: profile.id, day_id: dayId, wellness_id: wellnessId }

    async function keepLocal() {
      await enqueue({ kind: 'wellness', payload: wellnessRow })
      await enqueue({ kind: 'workout', payload: workoutRow })
      await saveSessionCache(dayId || '', { day, routine, exercises, workoutId: nextWorkoutId })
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
      await saveSessionCache(dayId, { day, routine, exercises, workoutId: nextWorkoutId })
      setWorkoutId(nextWorkoutId)
      setNeedsWellness(false)
      setSaved(false)
      setMessage('La sesión quedó guardada en el celular hasta que vuelva internet.')
      return
    }
    await saveSessionCache(dayId, { day, routine, exercises, workoutId: nextWorkoutId })
    setWorkoutId(nextWorkoutId)
    setNeedsWellness(false)
    setSaved(false)
  }

  function updateSet(exerciseId: string, index: number, patch: Partial<{ load: string; reps: string; effort: string; notes: string }>) {
    setDrafts((current) => {
      const sets = [...(current[exerciseId] || [])]
      sets[index] = { ...sets[index], ...patch }
      const next = { ...current, [exerciseId]: sets }
      if (workoutId) void saveDraft(workoutId, next)
      return next
    })
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    if (!workoutId) return
    setBusy(true)
    setError(null)
    setMessage(null)
    const rows = exercises.flatMap((exercise) =>
      (drafts[exercise.id] || [])
        .map((set, index) => ({
          workout_log_id: workoutId,
          day_exercise_id: exercise.id,
          set_number: index + 1,
          weight_kg: set.load === '' ? null : Number(set.load),
          reps: set.reps === '' ? null : Number(set.reps),
          rpe: exercise.effort === 'rpe' && set.effort !== '' ? Number(set.effort) : null,
          rir: exercise.effort === 'rir' && set.effort !== '' ? Number(set.effort) : null,
          notes: set.notes.trim() || null,
        }))
        .filter((set) => set.weight_kg !== null || set.reps !== null || set.rpe !== null || set.rir !== null || set.notes),
    )
    if (rows.length === 0) {
      setBusy(false)
      setError('Anotá al menos una serie antes de guardar')
      return
    }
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
      if (dayId) await saveSessionCache(dayId, { day, routine, exercises, workoutId: null })
      setSaved(true)
      setMessage('Entrenamiento guardado en el celular. Se sube cuando vuelva internet.')
    }

    if (!supabase || isOffline()) {
      await keepLocal()
      setBusy(false)
      return
    }

    const { error: setsError } = await supabase.from('set_logs').insert(rows)
    if (setsError) {
      await keepLocal()
      setBusy(false)
      return
    }
    const { error: closeError } = await supabase
      .from('workout_logs')
      .update({ completed_at: completedAt, felt: closePayload.felt, notes: closePayload.notes })
      .eq('id', workoutId)
    if (closeError) {
      await enqueue({ kind: 'complete', payload: closePayload })
      await enqueue({ kind: 'after-workout', payload: {} })
      setBusy(false)
      setSaved(true)
      setMessage('Las series se subieron. El cierre se completa cuando vuelva internet.')
      return
    }
    const { data: opened } = await supabase.rpc('open_after_workout_surveys')
    if (dayId) await saveSessionCache(dayId, { day, routine, exercises, workoutId: null })
    setBusy(false)
    setSaved(true)
    setMessage(opened ? 'Entrenamiento guardado. Tenés una encuesta para responder.' : 'Entrenamiento guardado')
    void flushQueue()
  }

  if (!ready && !error) return <p className="page-lead">Cargando sesión…</p>

  if (needsWellness) {
    return (
      <form onSubmit={startSession}>
        <Link className="back" to="/">← Inicio</Link>
        <p className="page-kicker">Antes de empezar</p>
        <h1 className="page-title">Wellness</h1>
        <p className="page-lead">1 es mejor y 7 es peor. Sin esto no arranca la sesión.</p>
        {WELLNESS.map((item) => (
          <section className="card" key={item.key}>
            <h2>{item.label}</h2>
            <div className="score-row">
              {[1, 2, 3, 4, 5, 6, 7].map((value) => (
                <button
                  key={value}
                  className={scores[item.key] === value ? 'score on' : 'score'}
                  type="button"
                  onClick={() => setScores((current) => ({ ...current, [item.key]: value }))}
                >
                  {value}
                </button>
              ))}
            </div>
          </section>
        ))}
        {error && <p className="error notice">{error}</p>}
        <button className="btn" disabled={busy || !wellnessComplete} type="submit">Empezar sesión</button>
      </form>
    )
  }

  return (
    <form className="workout-form" onSubmit={save}>
      <Link className="back" to="/">← Inicio</Link>
      <p className="page-kicker">{routine?.name || 'Rutina'} · {day ? dayLabel(day) : 'Día'}</p>
      <h1 className="page-title">{day?.title || 'Sesión'}</h1>
      {restLeft !== null && <RestTimer seconds={restLeft} onDone={stopRest} />}
      {exercises.length === 0 && <p className="empty">Este día todavía no tiene ejercicios.</p>}
      {exercises.map((exercise) => {
        const library = exercise.exercise_library
        return (
          <section className="card exercise-block" key={exercise.id}>
            <div className="exercise-head">
              <h2>{library?.name || 'Ejercicio'}</h2>
              <span className="muted">{exercise.target_sets || 1} × {exercise.target_reps || exercise.target_detail || 'libre'}</span>
            </div>
            {exercise.group_key && <p className="muted">{exercise.group_kind === 'circuit' ? 'Circuito' : 'Superserie'} {exercise.group_key}</p>}
            {library?.description && <p className="muted">{library.description}</p>}
            {library?.video_url && <p><a href={library.video_url} target="_blank" rel="noreferrer">Ver video</a></p>}
            {exercise.notes && <p className="muted">{exercise.notes}</p>}
            {(drafts[exercise.id] || []).map((set, index) => (
              <div className="set-card" key={index}>
                <span className="set-label">Serie {index + 1}</span>
                <div className="set-grid">
                  <div>
                    <label>Kg</label>
                    <input inputMode="decimal" value={set.load} onChange={(e) => updateSet(exercise.id, index, { load: e.target.value })} />
                  </div>
                  <div>
                    <label>{library?.kind === 'duration' || library?.kind === 'cardio' ? 'Min' : 'Reps'}</label>
                    <input inputMode="numeric" value={set.reps} onChange={(e) => updateSet(exercise.id, index, { reps: e.target.value })} />
                  </div>
                  <div>
                    <label>{exercise.effort.toUpperCase()}</label>
                    <input inputMode="decimal" value={set.effort} onChange={(e) => updateSet(exercise.id, index, { effort: e.target.value })} />
                  </div>
                </div>
                <input className="set-note" placeholder="Nota de la serie" value={set.notes} onChange={(e) => updateSet(exercise.id, index, { notes: e.target.value })} />
                {(exercise.rest_seconds ?? 90) > 0 && (
                  <button className="btn secondary" type="button" onClick={() => setRestLeft(exercise.rest_seconds ?? 90)}>
                    Terminé la serie · descanso {exercise.rest_seconds ?? 90}s
                  </button>
                )}
              </div>
            ))}
          </section>
        )
      })}
      <section className="card">
        <h2>Cómo te fue</h2>
        <label htmlFor="dayFelt">Sensación</label>
        <input id="dayFelt" value={felt} onChange={(e) => setFelt(e.target.value)} />
        <label htmlFor="dayNotes">Notas</label>
        <textarea id="dayNotes" value={notes} onChange={(e) => setNotes(e.target.value)} />
        {message && <p className="ok notice">{message}</p>}
        {message?.includes('encuesta') && <Link className="btn secondary" to="/encuestas">Responder encuesta</Link>}
        {error && <p className="error notice">{error}</p>}
      </section>
      <div className="save-bar">
        <button className="btn" disabled={busy || exercises.length === 0 || saved} type="submit">Guardar series</button>
      </div>
    </form>
  )
}
