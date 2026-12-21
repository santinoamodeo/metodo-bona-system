import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import type { Routine, RoutineAssignment, RoutineExercise } from '../lib/types'

type AssignmentView = RoutineAssignment & { routines: Routine | null }

const FELT_OPTIONS = ['Bien', 'Cansado', 'Con molestia']

export function ClientHome() {
  const { profile } = useAuth()
  const [items, setItems] = useState<AssignmentView[]>([])
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!supabase || !profile) return
    supabase
      .from('routine_assignments')
      .select('*, routines(*)')
      .eq('client_id', profile.id)
      .order('assigned_at', { ascending: false })
      .then(({ data, error: loadError }) => {
        if (loadError) setError(loadError.message)
        else setItems((data || []) as AssignmentView[])
      })
  }, [profile])

  return (
    <section>
      <p className="page-kicker">Tu entrenamiento</p>
      <h1 className="page-title">Hola, {profile?.display_name}</h1>
      <p className="page-lead">Abrí la rutina y anotá cada serie con el pulgar.</p>
      {error && <p className="error notice">{error}</p>}
      {items.length === 0 && <p className="empty">Todavía no tenés una rutina asignada.</p>}
      {items.map((item) => (
        <Link key={item.id} className="routine-card" to={`/rutina/${item.id}`}>
          <span>
            <strong>{item.routines?.name || 'Rutina'}</strong>
            <span className="muted">Tocá para cargar las series</span>
          </span>
          <span className="go">Abrir</span>
        </Link>
      ))}
      <Link className="btn secondary" to="/historial">Ver historial</Link>
    </section>
  )
}

type SetDraft = {
  weight: string
  reps: string
  rpe: string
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
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    if (!supabase || !assignmentId) return
    supabase
      .from('routine_assignments')
      .select('*, routines(*)')
      .eq('id', assignmentId)
      .maybeSingle()
      .then(async ({ data, error: loadError }) => {
        if (loadError || !data) {
          setError(loadError?.message || 'No se encontró la rutina')
          return
        }
        const nextRoutine = data.routines as Routine
        setRoutine(nextRoutine)
        const client = supabase
        if (!client) return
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
        setExercises(list)
        const nextDrafts: Record<string, SetDraft[]> = {}
        for (const exercise of list) {
          nextDrafts[exercise.id] = Array.from({ length: exercise.target_sets }, () => ({
            weight: '',
            reps: '',
            rpe: '',
            notes: '',
          }))
        }
        setDrafts(nextDrafts)
        setLoaded(true)
      })
  }, [assignmentId])

  const canSave = useMemo(() => exercises.length > 0, [exercises.length])

  function updateSet(exerciseId: string, index: number, patch: Partial<SetDraft>) {
    setDrafts((current) => {
      const sets = [...(current[exerciseId] || [])]
      sets[index] = { ...sets[index], ...patch }
      return { ...current, [exerciseId]: sets }
    })
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    if (!supabase || !profile || !assignmentId) return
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
          rpe: set.rpe === '' ? null : Number(set.rpe),
          notes: set.notes.trim() || null,
        }))
        .filter((set) => set.weight_kg !== null || set.reps !== null || set.rpe !== null || set.notes),
    )
    if (pending.length === 0) {
      setBusy(false)
      setError('Anotá al menos una serie antes de guardar')
      return
    }
    const { data: log, error: logError } = await supabase
      .from('workout_logs')
      .insert({
        client_id: profile.id,
        assignment_id: assignmentId,
        felt: felt.trim() || null,
        notes: notes.trim() || null,
      })
      .select('*')
      .single()
    if (logError || !log) {
      setBusy(false)
      setError(logError?.message || 'No se pudo guardar el entrenamiento')
      return
    }
    const rows = pending.map((set) => ({ ...set, workout_log_id: log.id }))
    const { error: insertError } = await supabase.from('set_logs').insert(rows)
    setBusy(false)
    if (insertError) {
      setError(insertError.message)
      return
    }
    setMessage('Entrenamiento guardado')
  }

  return (
    <form className="workout-form" onSubmit={save}>
      <Link className="back" to="/">← Tus rutinas</Link>
      <p className="page-kicker">Rutina</p>
      <h1 className="page-title">{routine?.name || 'Rutina'}</h1>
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
                <div>
                  <label htmlFor={`${exercise.id}-${index}-rpe`}>RPE</label>
                  <input
                    id={`${exercise.id}-${index}-rpe`}
                    inputMode="decimal"
                    placeholder=""
                    value={set.rpe}
                    onChange={(e) => updateSet(exercise.id, index, { rpe: e.target.value })}
                  />
                </div>
              </div>
              <input
                className="set-note"
                placeholder="Nota de la serie"
                value={set.notes}
                onChange={(e) => updateSet(exercise.id, index, { notes: e.target.value })}
              />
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
        {error && <p className="error notice">{error}</p>}
      </section>
      <div className="save-bar">
        <button className="btn" disabled={busy || !canSave || !loaded} type="submit">Guardar series</button>
      </div>
    </form>
  )
}
