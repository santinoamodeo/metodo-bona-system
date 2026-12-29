import { useEffect, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { dayLabel } from '../lib/days'
import { copyRoutine } from '../lib/routines'
import type { DayExercise, ExerciseCategory, LibraryExercise, Profile, Routine, RoutineBlock, RoutineDay } from '../lib/types'
import { LibrarySection } from './LibrarySection'

export function PlanPage() {
  const [params, setParams] = useSearchParams()
  const wantedClient = params.get('cliente') || ''
  const wantedTemplate = params.get('plantilla') || ''
  const [categories, setCategories] = useState<ExerciseCategory[]>([])
  const [library, setLibrary] = useState<LibraryExercise[]>([])
  const [clients, setClients] = useState<Profile[]>([])
  const [routines, setRoutines] = useState<Routine[]>([])
  const [templates, setTemplates] = useState<Routine[]>([])
  const [days, setDays] = useState<RoutineDay[]>([])
  const [blocks, setBlocks] = useState<RoutineBlock[]>([])
  const [dayExercises, setDayExercises] = useState<DayExercise[]>([])
  const [selectedClient, setSelectedClient] = useState(wantedClient)
  const [selectedRoutine, setSelectedRoutine] = useState('')
  const [selectedDay, setSelectedDay] = useState('')
  const [selectedBlock, setSelectedBlock] = useState('')
  const [routineName, setRoutineName] = useState('')
  const [dayNumber, setDayNumber] = useState('1')
  const [newDayTitle, setNewDayTitle] = useState('')
  const [dayTitle, setDayTitle] = useState('')
  const [blockTitle, setBlockTitle] = useState('')
  const [blockRounds, setBlockRounds] = useState('')
  const [blockNotes, setBlockNotes] = useState('')
  const [copyClient, setCopyClient] = useState('')
  const [assignTemplate, setAssignTemplate] = useState('')
  const [libraryPick, setLibraryPick] = useState('')
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)

  async function refresh(routineId = selectedRoutine, dayId = selectedDay, clientId = selectedClient) {
    if (!supabase) return
    setLoading(true)
    const [cats, lib, people, plans, generic] = await Promise.all([
      supabase.from('exercise_categories').select('*').order('sort_order').order('name'),
      supabase.from('exercise_library').select('*').order('name'),
      supabase.from('profiles').select('*').eq('role', 'client').order('display_name'),
      supabase.from('routines').select('*').not('client_id', 'is', null).order('created_at', { ascending: false }),
      supabase.from('routines').select('*').is('client_id', null).order('created_at', { ascending: false }),
    ])
    if (cats.error || lib.error || people.error || plans.error || generic.error) {
      setError(cats.error?.message || lib.error?.message || people.error?.message || plans.error?.message || generic.error?.message || 'No se pudo cargar el plan')
      setLoading(false)
      return
    }
    setCategories((cats.data || []) as ExerciseCategory[])
    setLibrary((lib.data || []) as LibraryExercise[])
    setClients((people.data || []) as Profile[])
    const nextRoutines = (plans.data || []) as Routine[]
    setRoutines(nextRoutines)
    setTemplates((generic.data || []) as Routine[])

    let nextClient = clientId
    let nextRoutine = routineId || wantedTemplate
    if (nextClient && !nextRoutine) {
      nextRoutine = nextRoutines.find((routine) => routine.client_id === nextClient)?.id || ''
    }
    if (nextRoutine) {
      const found = nextRoutines.find((routine) => routine.id === nextRoutine) || (generic.data || []).find((routine) => routine.id === nextRoutine)
      if (found?.client_id) nextClient = found.client_id
    }
    setSelectedClient(nextClient)
    setSelectedRoutine(nextRoutine)

    if (!nextRoutine) {
      setDays([])
      setBlocks([])
      setDayExercises([])
      setLoading(false)
      return
    }
    const { data: dayData, error: dayError } = await supabase.from('routine_days').select('*').eq('routine_id', nextRoutine).order('day_number')
    if (dayError) {
      setError(dayError.message)
      setLoading(false)
      return
    }
    const nextDays = (dayData || []) as RoutineDay[]
    setDays(nextDays)
    const lastDay = nextDays[nextDays.length - 1]?.day_number || 0
    setDayNumber(String(Math.min(21, lastDay + 1)))
    const activeDay = nextDays.some((day) => day.id === dayId) ? dayId : nextDays[0]?.id || ''
    setSelectedDay(activeDay)
    setDayTitle(nextDays.find((day) => day.id === activeDay)?.title || '')
    if (!activeDay) {
      setBlocks([])
      setDayExercises([])
      setLoading(false)
      return
    }
    const [blockResult, exerciseResult] = await Promise.all([
      supabase.from('routine_blocks').select('*').eq('day_id', activeDay).order('sort_order'),
      supabase.from('day_exercises').select('*, exercise_library(*)').eq('day_id', activeDay).order('sort_order'),
    ])
    if (blockResult.error || exerciseResult.error) {
      setError(blockResult.error?.message || exerciseResult.error?.message || 'No se pudo cargar el día')
      setLoading(false)
      return
    }
    const nextBlocks = (blockResult.data || []) as RoutineBlock[]
    setBlocks(nextBlocks)
    setDayExercises((exerciseResult.data || []) as DayExercise[])
    setSelectedBlock((current) => nextBlocks.some((block) => block.id === current) ? current : nextBlocks[0]?.id || '')
    setLoading(false)
  }

  useEffect(() => {
    setSelectedClient(wantedClient)
    void refresh(wantedTemplate, '', wantedClient)
  }, [wantedClient, wantedTemplate])

  const clientRoutines = routines.filter((routine) => routine.client_id === selectedClient)
  const currentRoutine = [...routines, ...templates].find((routine) => routine.id === selectedRoutine) || null
  const selectedClientName = clients.find((client) => client.id === selectedClient)?.display_name || ''

  async function trainerId() {
    if (!supabase) return null
    const { data } = await supabase.auth.getUser()
    return data.user?.id || null
  }

  async function createRoutine(event: FormEvent) {
    event.preventDefault()
    if (!supabase || !selectedClient) return
    setBusy(true)
    setError(null)
    const id = await trainerId()
    if (!id) {
      setBusy(false)
      setError('Sesión vencida')
      return
    }
    const { data, error: insertError } = await supabase
      .from('routines')
      .insert({ name: routineName.trim(), created_by: id, client_id: selectedClient })
      .select('*')
      .single()
    setBusy(false)
    if (insertError || !data) {
      setError(insertError?.message || 'No se pudo crear la rutina')
      return
    }
    setRoutineName('')
    setMessage('Rutina creada. Ahora sumá los días.')
    await refresh(data.id, '', selectedClient)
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
      setError(insertError?.message.includes('duplicate') ? 'Ese día ya existe' : insertError?.message || 'No se pudo crear el día')
      return
    }
    setNewDayTitle('')
    await refresh(selectedRoutine, data.id, selectedClient)
  }

  async function saveDayTitle(event: FormEvent) {
    event.preventDefault()
    if (!supabase || !selectedDay) return
    const { error: updateError } = await supabase.from('routine_days').update({ title: dayTitle.trim() || null }).eq('id', selectedDay)
    if (updateError) setError(updateError.message)
    else await refresh(selectedRoutine, selectedDay, selectedClient)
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
    await refresh(selectedRoutine, selectedDay, selectedClient)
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
      effort: 'rir',
    })
    if (insertError) setError(insertError.message)
    else await refresh(selectedRoutine, selectedDay, selectedClient)
  }

  async function saveExercise(item: DayExercise, patch: Partial<DayExercise>) {
    if (!supabase) return
    const { error: updateError } = await supabase.from('day_exercises').update(patch).eq('id', item.id)
    if (updateError) {
      setError(updateError.message.includes('target_rir') ? 'Para guardar el RIR hay que aplicar la migración 20261229_target_rir.sql en metodo-bona-app.' : updateError.message)
    } else setDayExercises((current) => current.map((row) => row.id === item.id ? { ...row, ...patch } : row))
  }

  async function removeExercise(id: string) {
    if (!supabase) return
    const { error: deleteError } = await supabase.from('day_exercises').delete().eq('id', id)
    if (deleteError) setError(deleteError.message)
    else await refresh(selectedRoutine, selectedDay, selectedClient)
  }

  async function removeBlock(id: string) {
    if (!supabase) return
    const { error: deleteError } = await supabase.from('routine_blocks').delete().eq('id', id)
    if (deleteError) setError(deleteError.message)
    else await refresh(selectedRoutine, selectedDay, selectedClient)
  }

  async function shiftExercise(item: DayExercise, direction: -1 | 1) {
    if (!supabase) return
    const ordered = dayExercises.filter((row) => row.block_id === item.block_id).sort((a, b) => a.sort_order - b.sort_order)
    const index = ordered.findIndex((row) => row.id === item.id)
    const swap = ordered[index + direction]
    if (!swap) return
    const results = await Promise.all([
      supabase.from('day_exercises').update({ sort_order: swap.sort_order }).eq('id', item.id),
      supabase.from('day_exercises').update({ sort_order: item.sort_order }).eq('id', swap.id),
    ])
    const failed = results.find((result) => result.error)
    if (failed?.error) setError(failed.error.message)
    else await refresh(selectedRoutine, selectedDay, selectedClient)
  }

  async function shiftBlock(block: RoutineBlock, direction: -1 | 1) {
    if (!supabase) return
    const ordered = [...blocks].sort((a, b) => a.sort_order - b.sort_order)
    const index = ordered.findIndex((row) => row.id === block.id)
    const swap = ordered[index + direction]
    if (!swap) return
    const results = await Promise.all([
      supabase.from('routine_blocks').update({ sort_order: swap.sort_order }).eq('id', block.id),
      supabase.from('routine_blocks').update({ sort_order: block.sort_order }).eq('id', swap.id),
    ])
    const failed = results.find((result) => result.error)
    if (failed?.error) setError(failed.error.message)
    else await refresh(selectedRoutine, selectedDay, selectedClient)
  }

  async function duplicateCurrent(target: 'client' | 'template') {
    if (!supabase || !selectedRoutine || !currentRoutine) return
    const id = await trainerId()
    if (!id) {
      setError('Sesión vencida')
      return
    }
    if (target === 'client' && !copyClient) {
      setError('Elegí a qué alumno copiar la rutina')
      return
    }
    setBusy(true)
    setError(null)
    const clientName = clients.find((client) => client.id === copyClient)?.display_name
    const name = target === 'template' ? `${currentRoutine.name} · plantilla` : `${currentRoutine.name}${clientName ? ` · ${clientName}` : ''}`
    const result = await copyRoutine(supabase, selectedRoutine, {
      name,
      clientId: target === 'template' ? null : copyClient,
      trainerId: id,
    })
    setBusy(false)
    if (result.error || !result.routine) {
      setError(result.error || 'No se pudo copiar la rutina')
      return
    }
    setMessage(target === 'template' ? 'Quedó guardada como plantilla.' : `Rutina copiada a ${clientName || 'el alumno'}.`)
    if (target === 'client') {
      setSelectedClient(copyClient)
      setParams({ cliente: copyClient })
      await refresh(result.routine.id, '', copyClient)
    } else {
      await refresh(selectedRoutine, selectedDay, selectedClient)
    }
  }

  async function assignSelectedTemplate(event: FormEvent) {
    event.preventDefault()
    if (!supabase || !assignTemplate || !selectedClient) return
    const id = await trainerId()
    if (!id) {
      setError('Sesión vencida')
      return
    }
    const template = templates.find((item) => item.id === assignTemplate)
    setBusy(true)
    setError(null)
    const result = await copyRoutine(supabase, assignTemplate, {
      name: template?.name || 'Rutina',
      clientId: selectedClient,
      trainerId: id,
    })
    setBusy(false)
    if (result.error || !result.routine) {
      setError(result.error || 'No se pudo asignar la plantilla')
      return
    }
    setMessage('Plantilla copiada. Ahora la podés ajustar para este alumno.')
    await refresh(result.routine.id, '', selectedClient)
  }

  function chooseClient(clientId: string) {
    setSelectedClient(clientId)
    setSelectedRoutine('')
    if (clientId) setParams({ cliente: clientId })
    else setParams({})
  }

  return (
    <>
      <p className="page-kicker">Plan del alumno</p>
      <h1 className="page-title">Rutina</h1>
      <p className="page-lead">Elegí al alumno, armá los días y bloques, y sumá ejercicios de la biblioteca.</p>
      {message && <p className="ok notice">{message}</p>}
      {error && <p className="error notice">{error}</p>}
      {loading && <p className="muted">Cargando plan…</p>}

      <div className="plan-grid">
        <LibrarySection
          categories={categories}
          library={library}
          busy={busy}
          onBusy={setBusy}
          onError={setError}
          onMessage={setMessage}
          onRefresh={() => refresh(selectedRoutine, selectedDay, selectedClient)}
          onAdd={(exerciseId) => void addExercise(exerciseId)}
        />

        <section className="card">
          <h2>Armar rutina</h2>
          <label htmlFor="planClient">Alumno</label>
          <select id="planClient" value={selectedClient} onChange={(e) => chooseClient(e.target.value)}>
            <option value="">Elegí un alumno</option>
            {clients.map((client) => <option key={client.id} value={client.id}>{client.display_name}</option>)}
          </select>

          {selectedClient && templates.length > 0 && (
            <form onSubmit={assignSelectedTemplate}>
              <label htmlFor="assignTemplate">Usar una plantilla</label>
              <select id="assignTemplate" value={assignTemplate} onChange={(e) => setAssignTemplate(e.target.value)} required>
                <option value="">Elegí una plantilla</option>
                {templates.map((template) => <option key={template.id} value={template.id}>{template.name}</option>)}
              </select>
              <button className="btn secondary" disabled={busy} type="submit">Copiar plantilla a {selectedClientName}</button>
            </form>
          )}

          {selectedClient && clientRoutines.length > 0 && (
            <>
              <label htmlFor="planRoutine">Rutina de {selectedClientName}</label>
              <select
                id="planRoutine"
                value={selectedRoutine}
                onChange={(e) => {
                  setSelectedRoutine(e.target.value)
                  void refresh(e.target.value, '', selectedClient)
                }}
              >
                {clientRoutines.map((routine) => (
                  <option key={routine.id} value={routine.id}>{routine.name}</option>
                ))}
              </select>
            </>
          )}

          {currentRoutine && !currentRoutine.client_id && <p className="muted">Estás editando la plantilla {currentRoutine.name}.</p>}

          {selectedClient && (
            <form onSubmit={createRoutine}>
              <label htmlFor="planName">Nueva rutina</label>
              <input id="planName" value={routineName} onChange={(e) => setRoutineName(e.target.value)} placeholder="Fuerza diciembre" required />
              <button className="btn" disabled={busy} type="submit">Crear rutina</button>
            </form>
          )}

          {selectedRoutine && (
            <div className="copy-box">
              <label htmlFor="copyClient">Duplicar a otro alumno</label>
              <select id="copyClient" value={copyClient} onChange={(e) => setCopyClient(e.target.value)}>
                <option value="">Elegí un alumno</option>
                {clients.filter((client) => client.id !== selectedClient).map((client) => (
                  <option key={client.id} value={client.id}>{client.display_name}</option>
                ))}
              </select>
              <div className="lib-actions">
                <button className="btn" disabled={busy} type="button" onClick={() => void duplicateCurrent('client')}>Duplicar rutina</button>
                <button className="btn secondary" disabled={busy} type="button" onClick={() => void duplicateCurrent('template')}>Guardar como plantilla</button>
              </div>
            </div>
          )}

          {selectedRoutine && (
            <form onSubmit={createDay}>
              <label htmlFor="dayNumber">Número de día</label>
              <input id="dayNumber" type="number" min={1} max={21} value={dayNumber} onChange={(e) => setDayNumber(e.target.value)} required />
              <label htmlFor="newDayTitle">Nombre</label>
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
                  void refresh(selectedRoutine, day.id, selectedClient)
                }}
              >
                {dayLabel(day)}
              </button>
            ))}
          </div>
          {selectedDay && (
            <form onSubmit={saveDayTitle}>
              <label htmlFor="dayTitle">Nombre de este día</label>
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
          {blocks.map((block) => {
            const items = dayExercises.filter((item) => item.block_id === block.id).sort((a, b) => a.sort_order - b.sort_order)
            return (
              <div
                className={selectedBlock === block.id ? 'routine-block on' : 'routine-block'}
                key={block.id}
                onClick={() => setSelectedBlock(block.id)}
              >
                <div className="lib-head">
                  <strong>{block.title}{block.rounds ? ` · ${block.rounds} rondas` : ''}</strong>
                  <button className="text-btn" type="button" onClick={() => void removeBlock(block.id)}>Quitar</button>
                </div>
                {block.notes && <p className="muted">{block.notes}</p>}
                <div className="reorder-row">
                  <button className="btn secondary" type="button" onClick={() => void shiftBlock(block, -1)}>Subir bloque</button>
                  <button className="btn secondary" type="button" onClick={() => void shiftBlock(block, 1)}>Bajar bloque</button>
                </div>
                {selectedBlock === block.id && (
                  <div className="inline-add" style={{ marginTop: 10 }}>
                    <select value={libraryPick} onChange={(e) => setLibraryPick(e.target.value)}>
                      <option value="">Sumar ejercicio</option>
                      {library.map((exercise) => <option key={exercise.id} value={exercise.id}>{exercise.name}</option>)}
                    </select>
                    <button
                      className="btn"
                      type="button"
                      onClick={() => {
                        if (!libraryPick) return
                        void addExercise(libraryPick, block.id)
                        setLibraryPick('')
                      }}
                    >
                      Sumar
                    </button>
                  </div>
                )}
                {items.map((item, index) => (
                  <div className="plan-exercise" key={item.id}>
                    <strong>{item.exercise_library?.name || 'Ejercicio'}</strong>
                    <div className="row">
                      <label>Series<input type="number" min={1} max={20} value={item.target_sets ?? ''} onChange={(e) => void saveExercise(item, { target_sets: e.target.value ? Number(e.target.value) : null })} /></label>
                      <label>Reps<input value={item.target_reps ?? ''} onChange={(e) => void saveExercise(item, { target_reps: e.target.value || null })} /></label>
                    </div>
                    <div className="row">
                      <label>RIR<input type="number" min={0} max={10} step={0.5} value={item.target_rir ?? ''} onChange={(e) => void saveExercise(item, { target_rir: e.target.value ? Number(e.target.value) : null, effort: 'rir' })} /></label>
                      <label>Descanso<input type="number" min={0} max={600} value={item.rest_seconds ?? 90} onChange={(e) => void saveExercise(item, { rest_seconds: Number(e.target.value) || 0 })} /></label>
                    </div>
                    <label>Carga<input value={item.target_detail ?? ''} onChange={(e) => void saveExercise(item, { target_detail: e.target.value || null })} placeholder="40 kg" /></label>
                    <label>Nota<input value={item.notes ?? ''} onChange={(e) => void saveExercise(item, { notes: e.target.value || null })} /></label>
                    <div className="reorder-row">
                      <button className="btn secondary" type="button" disabled={index === 0} onClick={() => void shiftExercise(item, -1)}>Subir</button>
                      <button className="btn secondary" type="button" disabled={index === items.length - 1} onClick={() => void shiftExercise(item, 1)}>Bajar</button>
                    </div>
                    <button className="text-btn" type="button" onClick={() => void removeExercise(item.id)}>Sacar</button>
                  </div>
                ))}
              </div>
            )
          })}
          {selectedDay && blocks.length === 0 && <p className="empty">Agregá un bloque y sumá ejercicios de la biblioteca.</p>}
          {!selectedClient && <p className="empty">Primero elegí un alumno.</p>}
        </section>
      </div>
    </>
  )
}
