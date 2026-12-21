import { supabase } from './supabase'
import type { SetLog, WorkoutLog } from './types'

export type WorkoutSummary = WorkoutLog & {
  profiles: { display_name: string; username: string } | null
  routine_assignments: { routines: { name: string } | null } | null
  routine_days: { day_number: number; title: string | null; routines: { name: string } | null } | null
}

export function workoutTitle(workout: WorkoutSummary) {
  const assigned = workout.routine_assignments?.routines?.name
  if (assigned) return assigned
  const day = workout.routine_days
  if (day?.routines?.name) {
    const label = day.title ? `Día ${day.day_number} · ${day.title}` : `Día ${day.day_number}`
    return `${day.routines.name} · ${label}`
  }
  return 'Entrenamiento'
}

export type LoggedSet = SetLog & {
  routine_exercises: { name: string } | null
  day_exercises: { exercise_library: { name: string } | null } | null
}

export function formatWhen(iso: string) {
  return new Date(iso).toLocaleString('es-AR', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'America/Argentina/Mendoza',
  })
}

export async function loadWorkouts(clientId?: string) {
  if (!supabase) return { data: [] as WorkoutSummary[], error: 'Falta configurar Supabase' }
  let query = supabase
    .from('workout_logs')
    .select('*, profiles(display_name, username), routine_assignments(routines(name)), routine_days(day_number, title, routines(name))')
    .order('performed_at', { ascending: false })
  if (clientId) query = query.eq('client_id', clientId)
  const { data, error } = await query
  if (error) return { data: [] as WorkoutSummary[], error: error.message }
  return { data: (data || []) as WorkoutSummary[], error: null }
}

export async function loadWorkout(id: string) {
  if (!supabase) return { workout: null, sets: [] as LoggedSet[], error: 'Falta configurar Supabase' }
  const [{ data: workout, error: workoutError }, { data: sets, error: setsError }] = await Promise.all([
    supabase
      .from('workout_logs')
      .select('*, profiles(display_name, username), routine_assignments(routines(name)), routine_days(day_number, title, routines(name))')
      .eq('id', id)
      .maybeSingle(),
    supabase
      .from('set_logs')
      .select('*, routine_exercises(name), day_exercises(exercise_library(name))')
      .eq('workout_log_id', id)
      .order('set_number'),
  ])
  if (workoutError || setsError) {
    return { workout: null, sets: [] as LoggedSet[], error: workoutError?.message || setsError?.message || 'No se pudo cargar' }
  }
  return {
    workout: (workout as WorkoutSummary | null) ?? null,
    sets: (sets || []) as LoggedSet[],
    error: workout ? null : 'No se encontró el entrenamiento',
  }
}

export function groupSets(sets: LoggedSet[]) {
  const groups: { name: string; sets: LoggedSet[] }[] = []
  for (const set of sets) {
    const name = set.routine_exercises?.name || set.day_exercises?.exercise_library?.name || 'Ejercicio'
    const current = groups.find((group) => group.name === name)
    if (current) current.sets.push(set)
    else groups.push({ name, sets: [set] })
  }
  return groups
}
