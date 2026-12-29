export type Role = 'trainer' | 'client'

export type Profile = {
  id: string
  username: string
  display_name: string
  role: Role
  active: boolean
  fee_due_on: string | null
  created_at: string
}

export type Routine = {
  id: string
  name: string
  created_by: string
  client_id: string | null
  created_at: string
}

export type ExerciseKind = 'strength' | 'bodyweight' | 'cardio' | 'duration'
export type EffortKind = 'rpe' | 'rir'

export type ExerciseCategory = {
  id: string
  name: string
  sort_order: number
}

export type LibraryExercise = {
  id: string
  name: string
  description: string | null
  video_url: string | null
  kind: ExerciseKind
  category_id: string | null
  created_at: string
}

export type RoutineBlock = {
  id: string
  day_id: string
  title: string
  rounds: number | null
  notes: string | null
  sort_order: number
}

export type RoutineDay = {
  id: string
  routine_id: string
  day_number: number
  title: string | null
}

export type DayExercise = {
  id: string
  day_id: string
  exercise_id: string
  block_id: string | null
  sort_order: number
  target_sets: number | null
  target_reps: string | null
  target_detail: string | null
  effort: EffortKind
  notes: string | null
  rest_seconds: number
  target_rir?: number | null
  group_key: string | null
  group_kind: 'superset' | 'circuit' | null
  exercise_library: LibraryExercise | null
}

export type RoutineExercise = {
  id: string
  routine_id: string
  name: string
  target_sets: number
  target_reps: string
  sort_order: number
  rest_seconds: number
}

export type RoutineAssignment = {
  id: string
  routine_id: string
  client_id: string
  assigned_at: string
}

export type WorkoutLog = {
  id: string
  client_id: string
  assignment_id: string | null
  day_id: string | null
  wellness_id: string | null
  performed_at: string
  completed_at: string | null
  felt: string | null
  notes: string | null
}

export type SetLog = {
  id: string
  workout_log_id: string
  exercise_id: string | null
  day_exercise_id: string | null
  set_number: number
  weight_kg: number | null
  reps: number | null
  rpe: number | null
  rir: number | null
  borg: number | null
  notes: string | null
}
