-- Wellness before a new session, exercise library, and routines organized by numbered days.
-- Apply only to metodo-bona-app. Do not apply to metodo-bona-dev.

alter table public.routines
  add column if not exists client_id uuid references public.profiles (id);

create index if not exists routines_client_id_idx on public.routines (client_id);

create table if not exists public.exercise_library (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  video_url text,
  kind text not null check (kind in ('strength', 'bodyweight', 'cardio', 'duration')),
  created_at timestamptz not null default now(),
  constraint exercise_library_name_format check (
    char_length(btrim(name)) between 1 and 120
    and name = btrim(name)
  ),
  constraint exercise_library_description_len check (description is null or char_length(description) <= 1000),
  constraint exercise_library_video_len check (video_url is null or char_length(video_url) <= 500)
);

create table if not exists public.routine_days (
  id uuid primary key default gen_random_uuid(),
  routine_id uuid not null references public.routines (id) on delete cascade,
  day_number integer not null check (day_number between 1 and 21),
  unique (routine_id, day_number)
);

create index if not exists routine_days_routine_id_idx on public.routine_days (routine_id, day_number);

create table if not exists public.day_exercises (
  id uuid primary key default gen_random_uuid(),
  day_id uuid not null references public.routine_days (id) on delete cascade,
  exercise_id uuid not null references public.exercise_library (id),
  sort_order integer not null default 0,
  target_sets integer check (target_sets is null or target_sets between 1 and 20),
  target_reps text,
  target_detail text,
  effort text not null default 'rpe' check (effort in ('rpe', 'rir')),
  notes text,
  constraint day_exercises_reps_len check (target_reps is null or char_length(target_reps) <= 40),
  constraint day_exercises_detail_len check (target_detail is null or char_length(target_detail) <= 80),
  constraint day_exercises_notes_len check (notes is null or char_length(notes) <= 500)
);

create index if not exists day_exercises_day_id_idx on public.day_exercises (day_id, sort_order);
create index if not exists day_exercises_exercise_id_idx on public.day_exercises (exercise_id);

create table if not exists public.wellness_checks (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles (id) on delete cascade,
  sleep smallint not null check (sleep between 1 and 7),
  stress smallint not null check (stress between 1 and 7),
  fatigue smallint not null check (fatigue between 1 and 7),
  soreness smallint not null check (soreness between 1 and 7),
  created_at timestamptz not null default now()
);

create index if not exists wellness_checks_client_id_idx on public.wellness_checks (client_id, created_at desc);

alter table public.workout_logs
  alter column assignment_id drop not null;

alter table public.workout_logs
  add column if not exists day_id uuid references public.routine_days (id),
  add column if not exists wellness_id uuid references public.wellness_checks (id),
  add column if not exists completed_at timestamptz;

update public.workout_logs
set completed_at = performed_at
where completed_at is null
  and day_id is null
  and wellness_id is null;

alter table public.workout_logs
  drop constraint if exists workout_logs_source,
  add constraint workout_logs_source check (
    (assignment_id is not null and day_id is null)
    or (assignment_id is null and day_id is not null)
  );

create index if not exists workout_logs_day_id_idx on public.workout_logs (day_id);
create index if not exists workout_logs_wellness_id_idx on public.workout_logs (wellness_id);
create index if not exists workout_logs_open_idx on public.workout_logs (client_id, completed_at);

alter table public.set_logs
  alter column exercise_id drop not null;

alter table public.set_logs
  add column if not exists day_exercise_id uuid references public.day_exercises (id),
  add column if not exists rir numeric(3,1) check (rir is null or (rir >= 0 and rir <= 10));

alter table public.set_logs
  drop constraint if exists set_logs_source,
  add constraint set_logs_source check (
    (exercise_id is not null and day_exercise_id is null)
    or (exercise_id is null and day_exercise_id is not null)
  );

create unique index if not exists set_logs_day_exercise_set_idx
  on public.set_logs (workout_log_id, day_exercise_id, set_number)
  where day_exercise_id is not null;

create index if not exists set_logs_day_exercise_id_idx on public.set_logs (day_exercise_id);

create or replace function private.owns_day(day uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.routine_days d
    join public.routines r on r.id = d.routine_id
    where d.id = day
      and (
        r.client_id = (select auth.uid())
        or exists (
          select 1
          from public.routine_assignments a
          where a.routine_id = r.id
            and a.client_id = (select auth.uid())
        )
      )
  );
$$;

revoke all on function private.owns_day(uuid) from public;
grant execute on function private.owns_day(uuid) to authenticated;

drop policy if exists routines_select on public.routines;
create policy routines_select on public.routines
  for select to authenticated
  using (
    (select private.is_trainer())
    or client_id = (select auth.uid())
    or exists (
      select 1 from public.routine_assignments a
      where a.routine_id = routines.id
        and a.client_id = (select auth.uid())
    )
  );

alter table public.exercise_library enable row level security;
alter table public.routine_days enable row level security;
alter table public.day_exercises enable row level security;
alter table public.wellness_checks enable row level security;

drop policy if exists exercise_library_select on public.exercise_library;
create policy exercise_library_select on public.exercise_library
  for select to authenticated
  using (true);

drop policy if exists exercise_library_write on public.exercise_library;
create policy exercise_library_write on public.exercise_library
  for all to authenticated
  using ((select private.is_trainer()))
  with check ((select private.is_trainer()));

drop policy if exists routine_days_select on public.routine_days;
create policy routine_days_select on public.routine_days
  for select to authenticated
  using (
    (select private.is_trainer())
    or private.owns_day(id)
  );

drop policy if exists routine_days_write on public.routine_days;
create policy routine_days_write on public.routine_days
  for all to authenticated
  using ((select private.is_trainer()))
  with check ((select private.is_trainer()));

drop policy if exists day_exercises_select on public.day_exercises;
create policy day_exercises_select on public.day_exercises
  for select to authenticated
  using (
    (select private.is_trainer())
    or private.owns_day(day_id)
  );

drop policy if exists day_exercises_write on public.day_exercises;
create policy day_exercises_write on public.day_exercises
  for all to authenticated
  using ((select private.is_trainer()))
  with check ((select private.is_trainer()));

drop policy if exists wellness_select on public.wellness_checks;
create policy wellness_select on public.wellness_checks
  for select to authenticated
  using (
    client_id = (select auth.uid())
    or (select private.is_trainer())
  );

drop policy if exists wellness_insert on public.wellness_checks;
create policy wellness_insert on public.wellness_checks
  for insert to authenticated
  with check (client_id = (select auth.uid()));

drop policy if exists workout_logs_insert on public.workout_logs;
create policy workout_logs_insert on public.workout_logs
  for insert to authenticated
  with check (
    client_id = (select auth.uid())
    and (
      (assignment_id is not null and day_id is null and private.owns_assignment(assignment_id))
      or (day_id is not null and assignment_id is null and private.owns_day(day_id))
    )
  );

drop policy if exists set_logs_insert on public.set_logs;
create policy set_logs_insert on public.set_logs
  for insert to authenticated
  with check (
    exists (
      select 1
      from public.workout_logs w
      where w.id = set_logs.workout_log_id
        and w.client_id = (select auth.uid())
        and w.completed_at is null
        and (
          (
            w.assignment_id is not null
            and set_logs.exercise_id is not null
            and set_logs.day_exercise_id is null
            and exists (
              select 1
              from public.routine_exercises e
              join public.routine_assignments a on a.routine_id = e.routine_id
              where e.id = set_logs.exercise_id
                and a.id = w.assignment_id
            )
          )
          or (
            w.day_id is not null
            and set_logs.day_exercise_id is not null
            and set_logs.exercise_id is null
            and exists (
              select 1
              from public.day_exercises d
              where d.id = set_logs.day_exercise_id
                and d.day_id = w.day_id
            )
          )
        )
    )
  );

grant select, insert, update, delete on public.exercise_library to authenticated;
grant select, insert, update, delete on public.routine_days to authenticated;
grant select, insert, update, delete on public.day_exercises to authenticated;
grant select, insert on public.wellness_checks to authenticated;

grant select, insert, update, delete on public.exercise_library to service_role;
grant select, insert, update, delete on public.routine_days to service_role;
grant select, insert, update, delete on public.day_exercises to service_role;
grant select, insert, update, delete on public.wellness_checks to service_role;
