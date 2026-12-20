import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import type { Routine, RoutineAssignment, RoutineExercise } from '../lib/types'

type AssignmentView = RoutineAssignment & { routines: Routine | null }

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
    <section className="card">
      <h1>Hola, {profile?.display_name}</h1>
      <p className="muted">Abrí tu rutina y anotá cada serie.</p>
      {error && <p className="error">{error}</p>}
      {items.length === 0 && <p className="muted">Todavía no tenés una rutina asignada.</p>}
      {items.map((item) => (
        <Link key={item.id} className="list-btn" to={`/rutina/${item.id}`} style={{ display: 'block', textDecoration: 'none' }}>
          {item.routines?.name || 'Rutina'}
        </Link>
      ))}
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
    <form className="card" onSubmit={save}>
      <h1>{routine?.name || 'Rutina'}</h1>
      {!loaded && <p className="muted">Cargando rutina…</p>}
      {loaded && exercises.map((exercise) => (
        <div className="exercise-block" key={exercise.id}>
          <h2>{exercise.name}</h2>
          <p className="muted">{exercise.target_sets} series · {exercise.target_reps} reps</p>
          {(drafts[exercise.id] || []).map((set, index) => (
            <div key={index}>
              <div className="set-grid">
                <span>{index + 1}</span>
                <input
                  inputMode="decimal"
                  placeholder="kg"
                  value={set.weight}
                  onChange={(e) => updateSet(exercise.id, index, { weight: e.target.value })}
                />
                <input
                  inputMode="numeric"
                  placeholder="reps"
                  value={set.reps}
                  onChange={(e) => updateSet(exercise.id, index, { reps: e.target.value })}
                />
                <input
                  inputMode="decimal"
                  placeholder="RPE"
                  value={set.rpe}
                  onChange={(e) => updateSet(exercise.id, index, { rpe: e.target.value })}
                />
              </div>
              <input
                placeholder="Nota de la serie"
                value={set.notes}
                onChange={(e) => updateSet(exercise.id, index, { notes: e.target.value })}
              />
            </div>
          ))}
        </div>
      ))}
      <label htmlFor="felt">Cómo te sentiste</label>
      <input id="felt" value={felt} onChange={(e) => setFelt(e.target.value)} placeholder="Bien, cansado, con molestia…" />
      <label htmlFor="notes">Notas del entrenamiento</label>
      <textarea id="notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
      {message && <p className="ok">{message}</p>}
      {error && <p className="error">{error}</p>}
      <button className="btn" disabled={busy || !canSave || !loaded} type="submit">Guardar series</button>
    </form>
  )
}
