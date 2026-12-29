import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { BorgPicker } from '../components/BorgPicker'
import { RestTimer } from '../components/RestTimer'
import { YoutubePreview } from '../components/YoutubePreview'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'
import { dayLabel } from '../lib/days'
import { enqueue, flushQueue, isOffline, readDraft, readSessionCache, saveDraft, saveSessionCache } from '../lib/offline'
import { youtubeWatchUrl } from '../lib/youtube'
import type { DayExercise, Routine, RoutineBlock, RoutineDay } from '../lib/types'

const WELLNESS = [
  { key: 'sleep', label: 'Calidad del sueño' },
  { key: 'stress', label: 'Estrés' },
  { key: 'fatigue', label: 'Fatiga' },
  { key: 'soreness', label: 'Dolor muscular' },
] as const

type WellnessKey = (typeof WELLNESS)[number]['key']

export function DaySessionPage() {
  const { dayId } = useParams()
  const { profile } = useAuth()
  const [day, setDay] = useState<RoutineDay | null>(null)
  const [routine, setRoutine] = useState<Routine | null>(null)
  const [exercises, setExercises] = useState<DayExercise[]>([])
  const [blocks, setBlocks] = useState<RoutineBlock[]>([])
  const [manualRest, setManualRest] = useState('90')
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
  const [restEndsAt, setRestEndsAt] = useState<number | null>(null)
  const [openVideoId, setOpenVideoId] = useState<string | null>(null)
  const stopRest = useCallback(() => setRestEndsAt(null), [])
  const startRest = useCallback((seconds: number) => {
    if (seconds <= 0) return
    setRestEndsAt(Date.now() + seconds * 1000)
  }, [])

  useEffect(() => {
    if (!dayId || !profile) return
    const clientId = profile.id

    async function applySession(nextDay: RoutineDay, nextRoutine: Routine | null, list: DayExercise[], openId: string | null, nextBlocks: RoutineBlock[] = []) {
      setDay(nextDay)
      setRoutine(nextRoutine)
      setExercises(list)
      setBlocks(nextBlocks)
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
        blocks?: RoutineBlock[]
        workoutId: string | null
      }>(dayId || '')
      if (!cached) {
        setError('Sin conexión y esta sesión todavía no está guardada en el celular.')
        return
      }
      await applySession(cached.day, cached.routine, cached.exercises, cached.workoutId, cached.blocks || [])
    }

    if (!supabase || isOffline()) {
      void loadCached()
      return
    }

    const client = supabase
    Promise.all([
      client.from('routine_days').select('*').eq('id', dayId).maybeSingle(),
      client.from('day_exercises').select('*, exercise_library(*)').eq('day_id', dayId).order('sort_order'),
      client.from('routine_blocks').select('*').eq('day_id', dayId).order('sort_order'),
      client.from('workout_logs').select('*').eq('client_id', clientId).eq('day_id', dayId).is('completed_at', null).order('performed_at', { ascending: false }).limit(1),
    ]).then(async ([dayResult, exerciseResult, blockResult, openResult]) => {
      if (dayResult.error || !dayResult.data) {
        await loadCached()
        if (!dayResult.data && dayResult.error) setError(dayResult.error.message)
        return
      }
      const nextDay = dayResult.data as RoutineDay
      const { data: routineData } = await client.from('routines').select('*').eq('id', nextDay.routine_id).maybeSingle()
      const list = (exerciseResult.data || []) as DayExercise[]
      const nextBlocks = (blockResult.data || []) as RoutineBlock[]
      const openId = openResult.data?.[0]?.id || null
      await applySession(nextDay, (routineData as Routine | null) ?? null, list, openId, nextBlocks)
      await saveSessionCache(dayId, {
        day: nextDay,
        routine: (routineData as Routine | null) ?? null,
        exercises: list,
        blocks: nextBlocks,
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
      await saveSessionCache(dayId || '', { day, routine, exercises, blocks, workoutId: nextWorkoutId })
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
      await saveSessionCache(dayId, { day, routine, exercises, blocks, workoutId: nextWorkoutId })
      setWorkoutId(nextWorkoutId)
      setNeedsWellness(false)
      setSaved(false)
      setMessage('La sesión quedó guardada en el celular hasta que vuelva internet.')
      return
    }
    await saveSessionCache(dayId, { day, routine, exercises, blocks, workoutId: nextWorkoutId })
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
          borg: set.effort === '' ? null : Number(set.effort),
          notes: set.notes.trim() || null,
        }))
        .filter((set) => set.weight_kg !== null || set.reps !== null || set.borg !== null || set.notes),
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
      if (dayId) await saveSessionCache(dayId, { day, routine, exercises, blocks, workoutId: null })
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
    if (dayId) await saveSessionCache(dayId, { day, routine, exercises, blocks, workoutId: null })
    setBusy(false)
    setSaved(true)
    setMessage(opened ? 'Entrenamiento guardado. Tenés una encuesta para responder.' : 'Entrenamiento guardado')
    void flushQueue()
  }

  if (!ready && !error) return <p className="page-lead">Cargando sesión…</p>
  if (!ready && error) {
    return (
      <section>
        <Link className="back" to="/">← Inicio</Link>
        <p className="error notice">{error}</p>
      </section>
    )
  }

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
      {restEndsAt !== null && <RestTimer endsAt={restEndsAt} onDone={stopRest} />}
      <div className="manual-timer">
        <label htmlFor="manualRest">Descanso manual, en segundos</label>
        <div className="inline-add">
          <input id="manualRest" inputMode="numeric" value={manualRest} onChange={(e) => setManualRest(e.target.value)} />
          <button className="btn secondary" type="button" onClick={() => startRest(Number(manualRest) || 0)}>Iniciar</button>
        </div>
      </div>
      {exercises.length === 0 && <p className="empty">Este día todavía no tiene ejercicios.</p>}
      {(blocks.length ? blocks : [{ id: '', title: '', rounds: null, notes: null, day_id: '', sort_order: 0 }]).map((block) => {
        const list = exercises.filter((exercise) => (block.id ? exercise.block_id === block.id : !exercise.block_id) || (!blocks.length))
        if (blocks.length && list.length === 0 && !block.title) return null
        return (
          <section key={block.id || 'sueltos'}>
            {block.title && <h2 className="block-title">{block.title}{block.rounds ? ` · ${block.rounds} rondas` : ''}</h2>}
            {block.notes && <p className="muted">{block.notes}</p>}
            {list.map((exercise) => {
              const library = exercise.exercise_library
              return (
                <section className="card exercise-block" key={exercise.id}>
                  <div className="exercise-head">
                    <h2>{library?.name || 'Ejercicio'}</h2>
                    <span className="muted">
                      {exercise.target_sets || 1} × {exercise.target_reps || 'libre'}
                      {exercise.target_rir != null ? ` · RIR ${exercise.target_rir}` : ''}
                      {exercise.target_detail ? ` · ${exercise.target_detail}` : ''}
                    </span>
                  </div>
                  {library?.description && <p className="muted">{library.description}</p>}
                  {library?.video_url && (
                    <div className="video-actions">
                      <a className="btn" href={youtubeWatchUrl(library.video_url)} target="_blank" rel="noreferrer">Ver video en YouTube</a>
                      <button className="btn secondary" type="button" onClick={() => setOpenVideoId((current) => current === exercise.id ? null : exercise.id)}>
                        {openVideoId === exercise.id ? 'Cerrar video' : 'Ver acá'}
                      </button>
                    </div>
                  )}
                  {openVideoId === exercise.id && library?.video_url && <YoutubePreview url={library.video_url} title={library.name} />}
                  {exercise.notes && <p className="muted">{exercise.notes}</p>}
                  {(drafts[exercise.id] || []).map((set, index) => {
                    const filled = Boolean(set.load || set.reps || set.effort)
                    return (
                    <div className={filled ? 'set-card done' : 'set-card'} key={index}>
                      <span className="set-label">Serie {index + 1}</span>
                      <div className="set-grid">
                        <div>
                          <label htmlFor={`${exercise.id}-${index}-kg`}>Kg</label>
                          <input id={`${exercise.id}-${index}-kg`} inputMode="decimal" value={set.load} onChange={(e) => updateSet(exercise.id, index, { load: e.target.value })} />
                        </div>
                        <div>
                          <label htmlFor={`${exercise.id}-${index}-reps`}>Reps</label>
                          <input id={`${exercise.id}-${index}-reps`} inputMode="numeric" value={set.reps} onChange={(e) => updateSet(exercise.id, index, { reps: e.target.value })} />
                        </div>
                      </div>
                      <BorgPicker name={`Borg serie ${index + 1}`} value={set.effort} onChange={(effort) => updateSet(exercise.id, index, { effort })} />
                      <input className="set-note" placeholder="Nota de la serie" value={set.notes} onChange={(e) => updateSet(exercise.id, index, { notes: e.target.value })} />
                      {(exercise.rest_seconds ?? 90) > 0 && (
                        <button className="btn secondary" type="button" onClick={() => startRest(exercise.rest_seconds ?? 90)}>
                          Terminé la serie · descanso {exercise.rest_seconds ?? 90}s
                        </button>
                      )}
                    </div>
                    )
                  })}
                </section>
              )
            })}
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
