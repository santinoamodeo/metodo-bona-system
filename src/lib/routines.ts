import type { SupabaseClient } from '@supabase/supabase-js'
import type { DayExercise, Routine, RoutineBlock, RoutineDay } from './types'

export async function copyRoutine(
  client: SupabaseClient,
  sourceId: string,
  options: { name: string; clientId: string | null; trainerId: string },
) {
  const { data: source, error: sourceError } = await client.from('routines').select('*').eq('id', sourceId).maybeSingle()
  if (sourceError || !source) return { error: sourceError?.message || 'No se encontró la rutina', routine: null }

  const { data: created, error: createError } = await client
    .from('routines')
    .insert({ name: options.name.trim(), created_by: options.trainerId, client_id: options.clientId })
    .select('*')
    .single()
  if (createError || !created) return { error: createError?.message || 'No se pudo copiar la rutina', routine: null }

  const { data: days, error: daysError } = await client.from('routine_days').select('*').eq('routine_id', sourceId).order('day_number')
  if (daysError) return { error: daysError.message, routine: created as Routine }

  for (const day of (days || []) as RoutineDay[]) {
    const { data: newDay, error: dayError } = await client
      .from('routine_days')
      .insert({ routine_id: created.id, day_number: day.day_number, title: day.title })
      .select('*')
      .single()
    if (dayError || !newDay) return { error: dayError?.message || 'No se pudo copiar un día', routine: created as Routine }

    const [{ data: blocks, error: blocksError }, { data: exercises, error: exercisesError }] = await Promise.all([
      client.from('routine_blocks').select('*').eq('day_id', day.id).order('sort_order'),
      client.from('day_exercises').select('*').eq('day_id', day.id).order('sort_order'),
    ])
    if (blocksError || exercisesError) {
      return { error: blocksError?.message || exercisesError?.message || 'No se pudo leer el día', routine: created as Routine }
    }

    const blockMap = new Map<string, string>()
    for (const block of (blocks || []) as RoutineBlock[]) {
      const { data: newBlock, error: blockError } = await client
        .from('routine_blocks')
        .insert({
          day_id: newDay.id,
          title: block.title,
          rounds: block.rounds,
          notes: block.notes,
          sort_order: block.sort_order,
        })
        .select('*')
        .single()
      if (blockError || !newBlock) return { error: blockError?.message || 'No se pudo copiar un bloque', routine: created as Routine }
      blockMap.set(block.id, newBlock.id)
    }

    const rows = ((exercises || []) as DayExercise[]).map((item) => ({
      day_id: newDay.id,
      block_id: item.block_id ? blockMap.get(item.block_id) || null : null,
      exercise_id: item.exercise_id,
      sort_order: item.sort_order,
      target_sets: item.target_sets,
      target_reps: item.target_reps,
      target_detail: item.target_detail,
      effort: item.effort,
      notes: item.notes,
      rest_seconds: item.rest_seconds,
      group_key: item.group_key,
      group_kind: item.group_kind,
      ...(item.target_rir != null ? { target_rir: item.target_rir } : {}),
    }))
    if (rows.length) {
      const { error: insertError } = await client.from('day_exercises').insert(rows)
      if (insertError) return { error: insertError.message, routine: created as Routine }
    }
  }

  return { error: null, routine: created as Routine }
}
