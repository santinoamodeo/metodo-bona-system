export type Role = 'trainer' | 'client'

export type Profile = {
  id: string
  username: string
  display_name: string
  role: Role
  created_at: string
}

export type Routine = {
  id: string
  name: string
  created_by: string
  created_at: string
}

export type RoutineExercise = {
  id: string
  routine_id: string
  name: string
  target_sets: number
  target_reps: string
  sort_order: number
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
  assignment_id: string
  performed_at: string
  felt: string | null
  notes: string | null
}

export type SetLog = {
  id: string
  workout_log_id: string
  exercise_id: string
  set_number: number
  weight_kg: number | null
  reps: number | null
  rpe: number | null
  notes: string | null
}
