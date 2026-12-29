import { useMemo, useState, type FormEvent } from 'react'
import { YoutubePreview } from '../components/YoutubePreview'
import { parseExerciseFile } from '../lib/exerciseImport'
import { supabase } from '../lib/supabase'
import type { ExerciseCategory, LibraryExercise } from '../lib/types'
import { youtubeOk } from '../lib/youtube'

type Props = {
  categories: ExerciseCategory[]
  library: LibraryExercise[]
  busy: boolean
  onBusy: (value: boolean) => void
  onError: (value: string | null) => void
  onMessage: (value: string | null) => void
  onRefresh: () => Promise<void>
  onAdd?: (exerciseId: string) => void
}

export function LibrarySection({ categories, library, busy, onBusy, onError, onMessage, onRefresh, onAdd }: Props) {
  const [categoryName, setCategoryName] = useState('')
  const [exerciseName, setExerciseName] = useState('')
  const [exerciseCategory, setExerciseCategory] = useState('')
  const [videoUrl, setVideoUrl] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editName, setEditName] = useState('')
  const [editCategory, setEditCategory] = useState('')
  const [editVideo, setEditVideo] = useState('')
  const [openVideoId, setOpenVideoId] = useState<string | null>(null)
  const [importing, setImporting] = useState(false)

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

  function startEdit(exercise: LibraryExercise) {
    setEditingId(exercise.id)
    setEditName(exercise.name)
    setEditCategory(exercise.category_id || '')
    setEditVideo(exercise.video_url || '')
    onError(null)
  }

  async function createCategory(event: FormEvent) {
    event.preventDefault()
    if (!supabase) return
    onBusy(true)
    onError(null)
    const { error } = await supabase.from('exercise_categories').insert({
      name: categoryName.trim(),
      sort_order: categories.length + 1,
    })
    onBusy(false)
    if (error) onError(error.message.includes('duplicate') || error.message.includes('unique') ? 'Esa categoría ya existe' : error.message)
    else {
      setCategoryName('')
      await onRefresh()
    }
  }

  async function deleteCategory(category: ExerciseCategory) {
    if (!supabase) return
    if (library.some((exercise) => exercise.category_id === category.id)) {
      onError('Sacá o cambiá los ejercicios de esa categoría antes de borrarla')
      return
    }
    const { error } = await supabase.from('exercise_categories').delete().eq('id', category.id)
    if (error) onError(error.message)
    else await onRefresh()
  }

  async function createExercise(event: FormEvent) {
    event.preventDefault()
    if (!supabase) return
    const url = videoUrl.trim()
    if (url && !youtubeOk(url)) {
      onError('El video tiene que ser un link de YouTube')
      return
    }
    onBusy(true)
    onError(null)
    const { error } = await supabase.from('exercise_library').insert({
      name: exerciseName.trim(),
      kind: 'strength',
      category_id: exerciseCategory || null,
      video_url: url || null,
    })
    onBusy(false)
    if (error) onError(error.message)
    else {
      setExerciseName('')
      setVideoUrl('')
      onMessage('Ejercicio guardado')
      await onRefresh()
    }
  }

  async function saveEdit(event: FormEvent) {
    event.preventDefault()
    if (!supabase || !editingId) return
    const url = editVideo.trim()
    if (url && !youtubeOk(url)) {
      onError('El video tiene que ser un link de YouTube')
      return
    }
    onBusy(true)
    onError(null)
    const { error } = await supabase.from('exercise_library').update({
      name: editName.trim(),
      category_id: editCategory || null,
      video_url: url || null,
    }).eq('id', editingId)
    onBusy(false)
    if (error) onError(error.message)
    else {
      setEditingId(null)
      onMessage('Ejercicio actualizado')
      await onRefresh()
    }
  }

  async function deleteExercise(exercise: LibraryExercise) {
    if (!supabase) return
    const used = await supabase.from('day_exercises').select('id', { count: 'exact', head: true }).eq('exercise_id', exercise.id)
    if (used.error) {
      onError(used.error.message)
      return
    }
    if ((used.count || 0) > 0) {
      onError(`"${exercise.name}" está en una rutina. Sacalo de ahí antes de borrarlo.`)
      return
    }
    if (!window.confirm(`¿Borrar ${exercise.name}?`)) return
    const { error } = await supabase.from('exercise_library').delete().eq('id', exercise.id)
    if (error) onError(error.message)
    else {
      if (editingId === exercise.id) setEditingId(null)
      onMessage('Ejercicio borrado')
      await onRefresh()
    }
  }

  async function importFile(file: File | undefined) {
    if (!file || !supabase) return
    setImporting(true)
    onBusy(true)
    onError(null)
    onMessage(null)
    try {
      const parsed = await parseExerciseFile(file)
      if (parsed.errors.length && parsed.rows.length === 0) {
        onError(parsed.errors[0])
        return
      }
      const categoryByName = new Map(categories.map((category) => [category.name.trim().toLowerCase(), category]))
      let createdCategories = 0
      for (const row of parsed.rows) {
        if (!row.category) continue
        const key = row.category.toLowerCase()
        if (categoryByName.has(key)) continue
        const { data, error } = await supabase.from('exercise_categories').insert({
          name: row.category,
          sort_order: categoryByName.size + 1,
        }).select('*').single()
        if (error || !data) {
          onError(error?.message || `No se pudo crear la categoría ${row.category}`)
          return
        }
        categoryByName.set(key, data as ExerciseCategory)
        createdCategories += 1
      }

      const existing = new Set(library.map((exercise) => `${(exercise.category_id || '')}:${exercise.name.trim().toLowerCase()}`))
      const inserts = []
      const skipped: string[] = []
      for (const row of parsed.rows) {
        if (row.youtubeUrl && !youtubeOk(row.youtubeUrl)) {
          skipped.push(`Fila ${row.line}: el video no es de YouTube`)
          continue
        }
        const categoryId = row.category ? categoryByName.get(row.category.toLowerCase())?.id || null : null
        const key = `${categoryId || ''}:${row.name.toLowerCase()}`
        if (existing.has(key)) {
          skipped.push(`Fila ${row.line}: ${row.name} ya está en la biblioteca`)
          continue
        }
        existing.add(key)
        inserts.push({
          name: row.name,
          kind: 'strength' as const,
          category_id: categoryId,
          video_url: row.youtubeUrl || null,
        })
      }

      if (inserts.length) {
        const { error } = await supabase.from('exercise_library').insert(inserts)
        if (error) {
          onError(error.message)
          return
        }
      }
      const extra = [...parsed.errors, ...skipped]
      onMessage(`Se importaron ${inserts.length} ejercicios${createdCategories ? ` y ${createdCategories} categorías` : ''}.${extra.length ? ` ${extra.length} filas se omitieron.` : ''}`)
      if (extra.length) onError(extra.slice(0, 4).join(' · '))
      await onRefresh()
    } catch (cause) {
      onError(cause instanceof Error ? cause.message : 'No se pudo leer el archivo')
    } finally {
      setImporting(false)
      onBusy(false)
    }
  }

  return (
    <section className="card">
      <h2>Biblioteca</h2>
      <p className="muted">Creá ejercicios, editalos o subí un Excel/CSV con nombre y youtube_url.</p>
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
      <label htmlFor="exerciseImport">Importar Excel o CSV</label>
      <input
        id="exerciseImport"
        type="file"
        accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        disabled={busy || importing}
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          void importFile(file)
        }}
      />
      <p className="muted">Columnas: nombre, youtube_url y, si querés, categoria.</p>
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
            <div className="lib-item" key={exercise.id}>
              {editingId === exercise.id ? (
                <form onSubmit={saveEdit}>
                  <label htmlFor={`edit-name-${exercise.id}`}>Nombre</label>
                  <input id={`edit-name-${exercise.id}`} value={editName} onChange={(e) => setEditName(e.target.value)} required />
                  <label htmlFor={`edit-cat-${exercise.id}`}>Categoría</label>
                  <select id={`edit-cat-${exercise.id}`} value={editCategory} onChange={(e) => setEditCategory(e.target.value)}>
                    <option value="">Sin categoría</option>
                    {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
                  </select>
                  <label htmlFor={`edit-video-${exercise.id}`}>Video de YouTube</label>
                  <input id={`edit-video-${exercise.id}`} value={editVideo} onChange={(e) => setEditVideo(e.target.value)} placeholder="https://youtu.be/..." />
                  <div className="lib-actions">
                    <button className="btn" disabled={busy} type="submit">Guardar</button>
                    <button className="btn secondary" type="button" onClick={() => setEditingId(null)}>Cancelar</button>
                  </div>
                </form>
              ) : (
                <>
                  <div className="lib-item-head">
                    <strong>{exercise.name}</strong>
                    {exercise.video_url && <span className="muted">Video</span>}
                  </div>
                  <div className="lib-actions">
                    {onAdd && <button className="btn" type="button" onClick={() => onAdd(exercise.id)}>Sumar</button>}
                    {exercise.video_url && (
                      <button className="btn secondary" type="button" onClick={() => setOpenVideoId((current) => current === exercise.id ? null : exercise.id)}>
                        {openVideoId === exercise.id ? 'Cerrar video' : 'Ver video'}
                      </button>
                    )}
                    <button className="btn secondary" type="button" onClick={() => startEdit(exercise)}>Editar</button>
                    <button className="btn secondary" type="button" onClick={() => void deleteExercise(exercise)}>Borrar</button>
                  </div>
                  {openVideoId === exercise.id && exercise.video_url && <YoutubePreview url={exercise.video_url} title={exercise.name} />}
                </>
              )}
            </div>
          ))}
        </div>
      ))}
    </section>
  )
}
