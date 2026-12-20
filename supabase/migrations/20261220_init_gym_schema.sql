-- Schema for Metodo Bona. Applied to the metodo-bona-app Supabase project.
-- Do not apply this to metodo-bona-dev.

create schema if not exists private;

revoke all on schema private from public;
grant usage on schema private to authenticated;

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null unique,
  display_name text not null,
  role text not null check (role in ('trainer', 'client')),
  created_at timestamptz not null default now(),
  constraint profiles_username_format check (
    username = lower(username)
    and char_length(username) between 3 and 40
    and username ~ '^[a-z0-9._-]+$'
  ),
  constraint profiles_display_name_format check (
    char_length(btrim(display_name)) between 1 and 120
    and display_name = btrim(display_name)
  )
);

create table public.routines (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  constraint routines_name_format check (
    char_length(btrim(name)) between 1 and 120
    and name = btrim(name)
  )
);

create table public.routine_exercises (
  id uuid primary key default gen_random_uuid(),
  routine_id uuid not null references public.routines (id) on delete cascade,
  name text not null,
  target_sets integer not null check (target_sets between 1 and 20),
  target_reps text not null,
  sort_order integer not null default 0,
  constraint routine_exercises_name_format check (
    char_length(btrim(name)) between 1 and 120
    and name = btrim(name)
  ),
  constraint routine_exercises_reps_format check (
    char_length(btrim(target_reps)) between 1 and 40
  )
);

create table public.routine_assignments (
  id uuid primary key default gen_random_uuid(),
  routine_id uuid not null references public.routines (id) on delete cascade,
  client_id uuid not null references public.profiles (id) on delete cascade,
  assigned_at timestamptz not null default now(),
  unique (routine_id, client_id)
);

create table public.workout_logs (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles (id) on delete cascade,
  assignment_id uuid not null references public.routine_assignments (id) on delete cascade,
  performed_at timestamptz not null default now(),
  felt text,
  notes text,
  constraint workout_logs_felt_len check (felt is null or char_length(felt) <= 80),
  constraint workout_logs_notes_len check (notes is null or char_length(notes) <= 1000)
);

create table public.set_logs (
  id uuid primary key default gen_random_uuid(),
  workout_log_id uuid not null references public.workout_logs (id) on delete cascade,
  exercise_id uuid not null references public.routine_exercises (id) on delete cascade,
  set_number integer not null check (set_number between 1 and 20),
  weight_kg numeric(6,2),
  reps integer check (reps is null or reps between 0 and 200),
  rpe numeric(3,1) check (rpe is null or (rpe >= 1 and rpe <= 10)),
  notes text,
  unique (workout_log_id, exercise_id, set_number),
  constraint set_logs_notes_len check (notes is null or char_length(notes) <= 500)
);

create index routine_exercises_routine_id_idx on public.routine_exercises (routine_id, sort_order);
create index routine_assignments_client_id_idx on public.routine_assignments (client_id);
create index workout_logs_client_id_idx on public.workout_logs (client_id, performed_at desc);
create index set_logs_workout_log_id_idx on public.set_logs (workout_log_id);

create or replace function private.is_trainer()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and role = 'trainer'
  );
$$;

create or replace function private.owns_assignment(assignment uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.routine_assignments
    where id = assignment
      and client_id = (select auth.uid())
  );
$$;

revoke all on function private.is_trainer() from public;
revoke all on function private.owns_assignment(uuid) from public;
grant execute on function private.is_trainer() to authenticated;
grant execute on function private.owns_assignment(uuid) to authenticated;

alter table public.profiles enable row level security;
alter table public.routines enable row level security;
alter table public.routine_exercises enable row level security;
alter table public.routine_assignments enable row level security;
alter table public.workout_logs enable row level security;
alter table public.set_logs enable row level security;

create policy profiles_select on public.profiles
  for select to authenticated
  using (
    id = (select auth.uid())
    or (select private.is_trainer())
  );

create policy routines_select on public.routines
  for select to authenticated
  using (
    (select private.is_trainer())
    or exists (
      select 1 from public.routine_assignments a
      where a.routine_id = routines.id
        and a.client_id = (select auth.uid())
    )
  );

create policy routines_write on public.routines
  for all to authenticated
  using ((select private.is_trainer()))
  with check ((select private.is_trainer()));

create policy routine_exercises_select on public.routine_exercises
  for select to authenticated
  using (
    (select private.is_trainer())
    or exists (
      select 1
      from public.routine_assignments a
      where a.routine_id = routine_exercises.routine_id
        and a.client_id = (select auth.uid())
    )
  );

create policy routine_exercises_write on public.routine_exercises
  for all to authenticated
  using ((select private.is_trainer()))
  with check ((select private.is_trainer()));

create policy assignments_select on public.routine_assignments
  for select to authenticated
  using (
    (select private.is_trainer())
    or client_id = (select auth.uid())
  );

create policy assignments_write on public.routine_assignments
  for all to authenticated
  using ((select private.is_trainer()))
  with check ((select private.is_trainer()));

create policy workout_logs_select on public.workout_logs
  for select to authenticated
  using (
    client_id = (select auth.uid())
    or (select private.is_trainer())
  );

create policy workout_logs_insert on public.workout_logs
  for insert to authenticated
  with check (
    client_id = (select auth.uid())
    and private.owns_assignment(assignment_id)
  );

create policy workout_logs_update on public.workout_logs
  for update to authenticated
  using (client_id = (select auth.uid()))
  with check (client_id = (select auth.uid()));

create policy set_logs_select on public.set_logs
  for select to authenticated
  using (
    exists (
      select 1 from public.workout_logs w
      where w.id = set_logs.workout_log_id
        and (
          w.client_id = (select auth.uid())
          or (select private.is_trainer())
        )
    )
  );

create policy set_logs_insert on public.set_logs
  for insert to authenticated
  with check (
    exists (
      select 1 from public.workout_logs w
      where w.id = set_logs.workout_log_id
        and w.client_id = (select auth.uid())
    )
  );

create policy set_logs_update on public.set_logs
  for update to authenticated
  using (
    exists (
      select 1 from public.workout_logs w
      where w.id = set_logs.workout_log_id
        and w.client_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1 from public.workout_logs w
      where w.id = set_logs.workout_log_id
        and w.client_id = (select auth.uid())
    )
  );

grant usage on schema public to authenticated;

grant select on public.profiles to authenticated;
grant select, insert, update, delete on public.routines to authenticated;
grant select, insert, update, delete on public.routine_exercises to authenticated;
grant select, insert, update, delete on public.routine_assignments to authenticated;
grant select, insert, update on public.workout_logs to authenticated;
grant select, insert, update on public.set_logs to authenticated;

grant select, insert, update, delete on public.profiles to service_role;
grant select, insert, update, delete on public.routines to service_role;
grant select, insert, update, delete on public.routine_exercises to service_role;
grant select, insert, update, delete on public.routine_assignments to service_role;
grant select, insert, update, delete on public.workout_logs to service_role;
grant select, insert, update, delete on public.set_logs to service_role;
