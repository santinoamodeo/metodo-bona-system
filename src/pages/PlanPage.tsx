import { useEffect, useMemo, useState, type DragEvent, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { dayLabel } from '../lib/days'
import type { DayExercise, ExerciseCategory, LibraryExercise, Profile, Routine, RoutineBlock, RoutineDay } from '../lib/types'

function youtubeOk(url: string) {
  return /^https?:\/\/(www\.)?(youtube\.com|youtu\.be)\//i.test(url)
}

export function PlanPage() {
  const [params] = useSearchParams()
  const wantedClient = params.get('cliente') || ''
  const [categories, setCategories] = useState<ExerciseCategory[]>([])
  const [library, setLibrary] = useState<LibraryExercise[]>([])
  const [clients, setClients] = useState<Profile[]>([])
  const [routines, setRoutines] = useState<Routine[]>([])
  const [days, setDays] = useState<RoutineDay[]>([])
  const [blocks, setBlocks] = useState<RoutineBlock[]>([])
  const [dayExercises, setDayExercises] = useState<DayExercise[]>([])
  const [selectedRoutine, setSelectedRoutine] = useState('')
  const [selectedDay, setSelectedDay] = useState('')
  const [selectedBlock, setSelectedBlock] = useState('')
  const [categoryName, setCategoryName] = useState('')
  const [exerciseName, setExerciseName] = useState('')
  const [exerciseCategory, setExerciseCategory] = useState('')
  const [videoUrl, setVideoUrl] = useState('')
  const [routineName, setRoutineName] = useState('')
  const [routineClient, setRoutineClient] = useState(wantedClient)
  const [dayNumber, setDayNumber] = useState('1')
  const [newDayTitle, setNewDayTitle] = useState('')
  const [dayTitle, setDayTitle] = useState('')
  const [blockTitle, setBlockTitle] = useState('')
  const [blockRounds, setBlockRounds] = useState('')
  const [blockNotes, setBlockNotes] = useState('')
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function refresh(routineId = selectedRoutine, dayId = selectedDay) {
    if (!supabase) return
    const [cats, lib, people, plans] = await Promise.all([
      supabase.from('exercise_categories').select('*').order('sort_order').order('name'),
      supabase.from('exercise_library').select('*').order('name'),
      supabase.from('profiles').select('*').eq('role', 'client').order('display_name'),
      supabase.from('routines').select('*').not('client_id', 'is', null).order('created_at', { ascending: false }),
    ])
    if (cats.error || lib.error || people.error || plans.error) {
      setError(cats.error?.message || lib.error?.message || people.error?.message || plans.error?.message || 'No se pudo cargar el plan')
      return
    }
    setCategories((cats.data || []) as ExerciseCategory[])
    setLibrary((lib.data || []) as LibraryExercise[])
    setClients((people.data || []) as Profile[])
    const nextRoutines = (plans.data || []) as Routine[]
    setRoutines(nextRoutines)
    let nextRoutine = routineId
    if (!nextRoutine && wantedClient) {
      nextRoutine = nextRoutines.find((routine) => routine.client_id === wantedClient)?.id || ''
      if (nextRoutine) setSelectedRoutine(nextRoutine)
    }
    if (!nextRoutine) {
      setDays([])
      setBlocks([])
      setDayExercises([])
      return
    }
    const { data: dayData, error: dayError } = await supabase.from('routine_days').select('*').eq('routine_id', nextRoutine).order('day_number')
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
      setBlocks([])
      setDayExercises([])
      return
    }
    const [blockResult, exerciseResult] = await Promise.all([
      supabase.from('routine_blocks').select('*').eq('day_id', activeDay).order('sort_order'),
      supabase.from('day_exercises').select('*, exercise_library(*)').eq('day_id', activeDay).order('sort_order'),
    ])
    if (blockResult.error || exerciseResult.error) {
      setError(blockResult.error?.message || exerciseResult.error?.message || 'No se pudo cargar el día')
      return
    }
    const nextBlocks = (blockResult.data || []) as RoutineBlock[]
    setBlocks(nextBlocks)
    setDayExercises((exerciseResult.data || []) as DayExercise[])
    setSelectedBlock((current) => nextBlocks.some((block) => block.id === current) ? current : nextBlocks[0]?.id || '')
  }

  useEffect(() => {
    refresh()
  }, [])

  const groupedLibrary = useMemo(() => {
    const groups = categories.map((category) => ({
      id: category.id,
      name: category.name,
      items: library.filter((exercise) => exercise.category_id === category.id),
    }))
    const loose = library.filter((exercise) => !exercise.category_id || !categories.some((category) => category.id === exercise.category_id))
    if (loose.length) groups.push({ id: 'none', name: 'Sin categoría', items: loose })
    return groups
  }, [categories, library])

  async function createCategory(event: FormEvent) {
    event.preventDefault()
    if (!supabase) return
    setBusy(true)
    setError(null)
    const { error: insertError } = await supabase.from('exercise_categories').insert({
      name: categoryName.trim(),
      sort_order: categories.length + 1,
    })
    setBusy(false)
    if (insertError) setError(insertError.message.includes('duplicate') || insertError.message.includes('unique') ? 'Esa categoría ya existe' : insertError.message)
    else {
      setCategoryName('')
      await refresh()
    }
  }

  async function deleteCategory(category: ExerciseCategory) {
    if (!supabase) return
    if (library.some((exercise) => exercise.category_id === category.id)) {
      setError('Sacá o cambiá los ejercicios de esa categoría antes de borrarla')
      return
    }
    const { error: deleteError } = await supabase.from('exercise_categories').delete().eq('id', category.id)
    if (deleteError) setError(deleteError.message)
    else await refresh()
  }

  async function createExercise(event: FormEvent) {
    event.preventDefault()
    if (!supabase) return
    const url = videoUrl.trim()
    if (url && !youtubeOk(url)) {
      setError('El video tiene que ser un link de YouTube')
      return
    }
    setBusy(true)
    setError(null)
    const { error: insertError } = await supabase.from('exercise_library').insert({
      name: exerciseName.trim(),
      kind: 'strength',
      category_id: exerciseCategory || null,
      video_url: url || null,
    })
    setBusy(false)
    if (insertError) setError(insertError.message)
    else {
      setExerciseName('')
      setVideoUrl('')
      setMessage('Ejercicio guardado')
      await refresh()
    }
  }

  async function createRoutine(event: FormEvent) {
    event.preventDefault()
    if (!supabase) return
    setBusy(true)
    setError(null)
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
    setMessage('Rutina creada. Ahora sumá las sesiones.')
    await refresh(data.id, '')
  }

  async function createDay(event: FormEvent) {
    event.preventDefault()
    if (!supabase || !selectedRoutine) return
    setBusy(true)
    setError(null)
    const { data, error: insertError } = await supabase
      .from('routine_days')
      .insert({ routine_id: selectedRoutine, day_number: Number(dayNumber), title: newDayTitle.trim() || null })
      .select('*')
      .single()
    setBusy(false)
    if (insertError || !data) {
      setError(insertError?.message.includes('duplicate') ? 'Esa sesión ya existe' : insertError?.message || 'No se pudo crear la sesión')
      return
    }
    setNewDayTitle('')
    await refresh(selectedRoutine, data.id)
  }

  async function saveDayTitle(event: FormEvent) {
    event.preventDefault()
    if (!supabase || !selectedDay) return
    const { error: updateError } = await supabase.from('routine_days').update({ title: dayTitle.trim() || null }).eq('id', selectedDay)
    if (updateError) setError(updateError.message)
    else await refresh(selectedRoutine, selectedDay)
  }

  async function createBlock(event: FormEvent) {
    event.preventDefault()
    if (!supabase || !selectedDay) return
    setBusy(true)
    setError(null)
    const { data, error: insertError } = await supabase.from('routine_blocks').insert({
      day_id: selectedDay,
      title: blockTitle.trim(),
      rounds: blockRounds ? Number(blockRounds) : null,
      notes: blockNotes.trim() || null,
      sort_order: blocks.length,
    }).select('*').single()
    setBusy(false)
    if (insertError || !data) {
      setError(insertError?.message || 'No se pudo crear el bloque')
      return
    }
    setBlockTitle('')
    setBlockRounds('')
    setBlockNotes('')
    setSelectedBlock(data.id)
    await refresh(selectedRoutine, selectedDay)
  }

  async function addExercise(exerciseId: string, blockId = selectedBlock) {
    if (!supabase || !selectedDay || !blockId) {
      setError('Elegí un bloque y después sumá el ejercicio')
      return
    }
    const inBlock = dayExercises.filter((item) => item.block_id === blockId)
    const { error: insertError } = await supabase.from('day_exercises').insert({
      day_id: selectedDay,
      block_id: blockId,
      exercise_id: exerciseId,
      sort_order: inBlock.length,
      target_sets: 3,
      target_reps: '10',
      rest_seconds: 90,
      effort: 'rpe',
    })
    if (insertError) setError(insertError.message)
    else await refresh(selectedRoutine, selectedDay)
  }

  async function saveExercise(item: DayExercise, patch: Partial<DayExercise>) {
    if (!supabase) return
    const { error: updateError } = await supabase.from('day_exercises').update(patch).eq('id', item.id)
    if (updateError) setError(updateError.message)
    else setDayExercises((current) => current.map((row) => row.id === item.id ? { ...row, ...patch } : row))
  }

  async function removeExercise(id: string) {
    if (!supabase) return
    const { error: deleteError } = await supabase.from('day_exercises').delete().eq('id', id)
    if (deleteError) setError(deleteError.message)
    else await refresh(selectedRoutine, selectedDay)
  }

  async function removeBlock(id: string) {
    if (!supabase) return
    const { error: deleteError } = await supabase.from('routine_blocks').delete().eq('id', id)
    if (deleteError) setError(deleteError.message)
    else await refresh(selectedRoutine, selectedDay)
  }

  async function moveExercise(exerciseRowId: string, blockId: string, beforeId?: string) {
    if (!supabase) return
    const moving = dayExercises.find((item) => item.id === exerciseRowId)
    if (!moving) return
    const ordered = dayExercises
      .filter((item) => item.block_id === blockId && item.id !== exerciseRowId)
      .sort((a, b) => a.sort_order - b.sort_order)
    const index = beforeId ? ordered.findIndex((item) => item.id === beforeId) : ordered.length
    ordered.splice(index < 0 ? ordered.length : index, 0, { ...moving, block_id: blockId })
    const updates = ordered.map((item, sort) => supabase!.from('day_exercises').update({ block_id: blockId, sort_order: sort }).eq('id', item.id))
    const results = await Promise.all(updates)
    const failed = results.find((result) => result.error)
    if (failed?.error) setError(failed.error.message)
    else await refresh(selectedRoutine, selectedDay)
  }

  function onLibraryDrag(event: DragEvent, exerciseId: string) {
    event.dataTransfer.setData('text/library-id', exerciseId)
    event.dataTransfer.effectAllowed = 'copy'
  }

  function onRowDrag(event: DragEvent, rowId: string) {
    event.dataTransfer.setData('text/row-id', rowId)
    event.dataTransfer.effectAllowed = 'move'
  }

  async function onBlockDrop(event: DragEvent, blockId: string, beforeId?: string) {
    event.preventDefault()
    const libraryId = event.dataTransfer.getData('text/library-id')
    const rowId = event.dataTransfer.getData('text/row-id')
    if (libraryId) await addExercise(libraryId, blockId)
    else if (rowId) await moveExercise(rowId, blockId, beforeId)
  }

  const clientName = (id: string | null) => clients.find((client) => client.id === id)?.display_name || 'Cliente'

  return (
    <>
      <p className="page-kicker">Plan del alumno</p>
      <h1 className="page-title">Rutina</h1>
      <p className="page-lead">Creá el ejercicio, arrastralo al bloque y completá series, carga y descanso.</p>
      {message && <p className="ok notice">{message}</p>}
      {error && <p className="error notice">{error}</p>}

      <div className="plan-grid">
        <section className="card">
          <h2>Ejercicios</h2>
          <form onSubmit={createCategory}>
            <label htmlFor="categoryName">Nueva categoría</label>
            <div className="inline-add">
              <input id="categoryName" value={categoryName} onChange={(e) => setCategoryName(e.target.value)} required />
              <button className="btn secondary" disabled={busy} type="submit">Crear</button>
            </div>
          </form>
          <form onSubmit={createExercise}>
            <label htmlFor="exerciseName">Ejercicio</label>
            <input id="exerciseName" value={exerciseName} onChange={(e) => setExerciseName(e.target.value)} required />
            <label htmlFor="exerciseCategory">Categoría</label>
            <select id="exerciseCategory" value={exerciseCategory} onChange={(e) => setExerciseCategory(e.target.value)} required>
              <option value="">Elegí una categoría</option>
              {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
            </select>
            <label htmlFor="exerciseVideo">Video de YouTube</label>
            <input id="exerciseVideo" value={videoUrl} onChange={(e) => setVideoUrl(e.target.value)} placeholder="https://youtu.be/..." />
            <button className="btn" disabled={busy} type="submit">Guardar ejercicio</button>
          </form>
          {groupedLibrary.map((group) => (
            <div className="lib-group" key={group.id}>
              <div className="lib-head">
                <strong>{group.name}</strong>
                {group.id !== 'none' && (
                  <button className="text-btn" type="button" onClick={() => void deleteCategory(categories.find((category) => category.id === group.id)!)}>Borrar</button>
                )}
              </div>
              {group.items.length === 0 && <p className="muted">Sin ejercicios.</p>}
              {group.items.map((exercise) => (
                <div
                  className="drag-item"
                  key={exercise.id}
                  draggable
                  onDragStart={(event) => onLibraryDrag(event, exercise.id)}
                >
                  <span className="drag-copy">
                    <strong>{exercise.name}</strong>
                    {exercise.video_url && <span className="muted">Video</span>}
                  </span>
                  <button className="btn secondary" type="button" onClick={() => void addExercise(exercise.id)}>Sumar</button>
                </div>
              ))}
            </div>
          ))}
        </section>

        <section className="card">
          <h2>Sesión</h2>
          <form onSubmit={createRoutine}>
            <label htmlFor="planName">Nueva rutina</label>
            <input id="planName" value={routineName} onChange={(e) => setRoutineName(e.target.value)} required />
            <label htmlFor="planClient">Cliente</label>
            <select id="planClient" value={routineClient} onChange={(e) => setRoutineClient(e.target.value)} required>
              <option value="">Elegí un cliente</option>
              {clients.map((client) => <option key={client.id} value={client.id}>{client.display_name}</option>)}
            </select>
            <button className="btn" disabled={busy || clients.length === 0} type="submit">Crear rutina</button>
          </form>
          <label htmlFor="planRoutine">Rutina</label>
          <select
            id="planRoutine"
            value={selectedRoutine}
            onChange={(e) => {
              setSelectedRoutine(e.target.value)
              void refresh(e.target.value, '')
            }}
          >
            <option value="">Elegí una rutina</option>
            {routines.map((routine) => (
              <option key={routine.id} value={routine.id}>{routine.name} · {clientName(routine.client_id)}</option>
            ))}
          </select>
          {selectedRoutine && (
            <form onSubmit={createDay}>
              <label htmlFor="dayNumber">Número de sesión</label>
              <input id="dayNumber" type="number" min={1} max={21} value={dayNumber} onChange={(e) => setDayNumber(e.target.value)} required />
              <label htmlFor="newDayTitle">Nombre</label>
              <input id="newDayTitle" value={newDayTitle} onChange={(e) => setNewDayTitle(e.target.value)} placeholder="Fuerza, empuje" maxLength={80} />
              <button className="btn secondary" disabled={busy} type="submit">Agregar sesión</button>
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
                  void refresh(selectedRoutine, day.id)
                }}
              >
                {dayLabel(day)}
              </button>
            ))}
          </div>
          {selectedDay && (
            <form onSubmit={saveDayTitle}>
              <label htmlFor="dayTitle">Nombre de esta sesión</label>
              <input id="dayTitle" value={dayTitle} onChange={(e) => setDayTitle(e.target.value)} maxLength={80} />
              <button className="btn secondary" type="submit">Guardar nombre</button>
            </form>
          )}
          {selectedDay && (
            <form onSubmit={createBlock}>
              <label htmlFor="blockTitle">Nuevo bloque</label>
              <input id="blockTitle" value={blockTitle} onChange={(e) => setBlockTitle(e.target.value)} placeholder="Activación" required />
              <div className="row">
                <div>
                  <label htmlFor="blockRounds">Rondas</label>
                  <input id="blockRounds" type="number" min={1} max={20} value={blockRounds} onChange={(e) => setBlockRounds(e.target.value)} />
                </div>
                <div>
                  <label htmlFor="blockNotes">Nota</label>
                  <input id="blockNotes" value={blockNotes} onChange={(e) => setBlockNotes(e.target.value)} placeholder="90 s de descanso" />
                </div>
              </div>
              <button className="btn secondary" disabled={busy} type="submit">Agregar bloque</button>
            </form>
          )}
          {blocks.map((block) => (
            <div
              className={selectedBlock === block.id ? 'routine-block on' : 'routine-block'}
              key={block.id}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => void onBlockDrop(event, block.id)}
              onClick={() => setSelectedBlock(block.id)}
            >
              <div className="lib-head">
                <strong>{block.title}{block.rounds ? ` · ${block.rounds} rondas` : ''}</strong>
                <button className="text-btn" type="button" onClick={() => void removeBlock(block.id)}>Quitar</button>
              </div>
              {block.notes && <p className="muted">{block.notes}</p>}
              {dayExercises.filter((item) => item.block_id === block.id).sort((a, b) => a.sort_order - b.sort_order).map((item) => (
                <div
                  className="plan-exercise"
                  key={item.id}
                  draggable
                  onDragStart={(event) => onRowDrag(event, item.id)}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={(event) => {
                    event.stopPropagation()
                    void onBlockDrop(event, block.id, item.id)
                  }}
                >
                  <strong>{item.exercise_library?.name || 'Ejercicio'}</strong>
                  <div className="row">
                    <label>Series<input type="number" min={1} max={20} value={item.target_sets ?? ''} onChange={(e) => void saveExercise(item, { target_sets: e.target.value ? Number(e.target.value) : null })} /></label>
                    <label>Reps<input value={item.target_reps ?? ''} onChange={(e) => void saveExercise(item, { target_reps: e.target.value || null })} /></label>
                  </div>
                  <div className="row">
                    <label>Carga<input value={item.target_detail ?? ''} onChange={(e) => void saveExercise(item, { target_detail: e.target.value || null })} placeholder="40 kg" /></label>
                    <label>Descanso<input type="number" min={0} max={600} value={item.rest_seconds ?? 90} onChange={(e) => void saveExercise(item, { rest_seconds: Number(e.target.value) || 0 })} /></label>
                  </div>
                  <label>Nota<input value={item.notes ?? ''} onChange={(e) => void saveExercise(item, { notes: e.target.value || null })} /></label>
                  <button className="text-btn" type="button" onClick={() => void removeExercise(item.id)}>Sacar</button>
                </div>
              ))}
            </div>
          ))}
          {selectedDay && blocks.length === 0 && <p className="empty">Agregá un bloque y arrastrá ejercicios.</p>}
        </section>
      </div>
    </>
  )
}
