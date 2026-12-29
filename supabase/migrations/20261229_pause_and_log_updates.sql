-- Pause active=false in the database, and lock workout/set updates.
-- Apply only to metodo-bona-app. Do not apply to metodo-bona-dev.

create or replace function private.client_is_active()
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
      and role = 'client'
      and active = true
  );
$$;

revoke all on function private.client_is_active() from public;
grant execute on function private.client_is_active() to authenticated;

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
      and (select private.client_is_active())
  );
$$;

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
      and (select private.client_is_active())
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

drop policy if exists routines_select on public.routines;
create policy routines_select on public.routines
  for select to authenticated
  using (
    (select private.is_trainer())
    or (
      (select private.client_is_active())
      and (
        client_id = (select auth.uid())
        or exists (
          select 1 from public.routine_assignments a
          where a.routine_id = routines.id
            and a.client_id = (select auth.uid())
        )
      )
    )
  );

drop policy if exists assignments_select on public.routine_assignments;
create policy assignments_select on public.routine_assignments
  for select to authenticated
  using (
    (select private.is_trainer())
    or (client_id = (select auth.uid()) and (select private.client_is_active()))
  );

drop policy if exists routine_exercises_select on public.routine_exercises;
create policy routine_exercises_select on public.routine_exercises
  for select to authenticated
  using (
    (select private.is_trainer())
    or exists (
      select 1
      from public.routine_assignments a
      where a.routine_id = routine_exercises.routine_id
        and a.client_id = (select auth.uid())
        and (select private.client_is_active())
    )
  );

drop policy if exists wellness_select on public.wellness_checks;
create policy wellness_select on public.wellness_checks
  for select to authenticated
  using (
    (select private.is_trainer())
    or (client_id = (select auth.uid()) and (select private.client_is_active()))
  );

drop policy if exists wellness_insert on public.wellness_checks;
create policy wellness_insert on public.wellness_checks
  for insert to authenticated
  with check (
    client_id = (select auth.uid())
    and (select private.client_is_active())
  );

drop policy if exists workout_logs_select on public.workout_logs;
create policy workout_logs_select on public.workout_logs
  for select to authenticated
  using (
    (select private.is_trainer())
    or (client_id = (select auth.uid()) and (select private.client_is_active()))
  );

drop policy if exists workout_logs_insert on public.workout_logs;
create policy workout_logs_insert on public.workout_logs
  for insert to authenticated
  with check (
    client_id = (select auth.uid())
    and (select private.client_is_active())
    and (
      (assignment_id is not null and day_id is null and private.owns_assignment(assignment_id))
      or (day_id is not null and assignment_id is null and private.owns_day(day_id))
    )
  );

drop policy if exists workout_logs_update on public.workout_logs;
create policy workout_logs_update on public.workout_logs
  for update to authenticated
  using (
    client_id = (select auth.uid())
    and (select private.client_is_active())
    and completed_at is null
  )
  with check (
    client_id = (select auth.uid())
    and (select private.client_is_active())
  );

drop policy if exists set_logs_select on public.set_logs;
create policy set_logs_select on public.set_logs
  for select to authenticated
  using (
    exists (
      select 1 from public.workout_logs w
      where w.id = set_logs.workout_log_id
        and (
          (select private.is_trainer())
          or (w.client_id = (select auth.uid()) and (select private.client_is_active()))
        )
    )
  );

drop policy if exists set_logs_insert on public.set_logs;
create policy set_logs_insert on public.set_logs
  for insert to authenticated
  with check (
    (select private.client_is_active())
    and exists (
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

drop policy if exists set_logs_update on public.set_logs;
create policy set_logs_update on public.set_logs
  for update to authenticated
  using (
    (select private.client_is_active())
    and exists (
      select 1 from public.workout_logs w
      where w.id = set_logs.workout_log_id
        and w.client_id = (select auth.uid())
        and w.completed_at is null
    )
  )
  with check (
    (select private.client_is_active())
    and exists (
      select 1 from public.workout_logs w
      where w.id = set_logs.workout_log_id
        and w.client_id = (select auth.uid())
        and w.completed_at is null
    )
  );

drop policy if exists survey_assignments_select on public.survey_assignments;
create policy survey_assignments_select on public.survey_assignments
  for select to authenticated
  using (
    (select private.is_trainer())
    or (client_id = (select auth.uid()) and (select private.client_is_active()))
  );

drop policy if exists survey_assignments_complete on public.survey_assignments;
create policy survey_assignments_complete on public.survey_assignments
  for update to authenticated
  using (
    client_id = (select auth.uid())
    and completed_at is null
    and (select private.client_is_active())
  )
  with check (
    client_id = (select auth.uid())
    and completed_at is not null
    and (select private.client_is_active())
  );

drop policy if exists survey_answers_select on public.survey_answers;
create policy survey_answers_select on public.survey_answers
  for select to authenticated
  using (
    (select private.is_trainer())
    or (client_id = (select auth.uid()) and (select private.client_is_active()))
  );

drop policy if exists survey_answers_insert on public.survey_answers;
create policy survey_answers_insert on public.survey_answers
  for insert to authenticated
  with check (
    client_id = (select auth.uid())
    and (select private.client_is_active())
    and (
      assignment_id is null
      or exists (
        select 1 from public.survey_assignments a
        where a.id = assignment_id
          and a.client_id = (select auth.uid())
          and a.completed_at is null
      )
    )
  );

drop policy if exists payments_select on public.payments;
create policy payments_select on public.payments
  for select to authenticated
  using (
    (select private.is_trainer())
    or (client_id = (select auth.uid()) and (select private.client_is_active()))
  );

drop policy if exists evaluation_files_select on public.evaluation_files;
create policy evaluation_files_select on public.evaluation_files
  for select to authenticated
  using (
    (select private.is_trainer())
    or (client_id = (select auth.uid()) and (select private.client_is_active()))
  );

drop policy if exists surveys_select on public.surveys;
create policy surveys_select on public.surveys
  for select to authenticated
  using (
    (select private.is_trainer())
    or (
      (select private.client_is_active())
      and exists (
        select 1 from public.survey_assignments a
        where a.survey_id = surveys.id
          and a.client_id = (select auth.uid())
      )
    )
  );

drop policy if exists survey_assignment_questions_select on public.survey_assignment_questions;
create policy survey_assignment_questions_select on public.survey_assignment_questions
  for select to authenticated
  using (
    (select private.is_trainer())
    or (
      (select private.client_is_active())
      and exists (
        select 1 from public.survey_assignments a
        where a.id = survey_assignment_questions.assignment_id
          and a.client_id = (select auth.uid())
      )
    )
  );

drop policy if exists survey_questions_select on public.survey_questions;
create policy survey_questions_select on public.survey_questions
  for select to authenticated
  using (
    (select private.is_trainer())
    or (
      (select private.client_is_active())
      and exists (
        select 1 from public.survey_assignments a
        where a.survey_id = survey_questions.survey_id
          and a.client_id = (select auth.uid())
      )
    )
  );

drop policy if exists evaluations_read on storage.objects;
create policy evaluations_read on storage.objects
  for select to authenticated
  using (
    bucket_id = 'evaluations'
    and (
      (select private.is_trainer())
      or (
        (select private.client_is_active())
        and (storage.foldername(name))[1] = (select auth.uid())::text
      )
    )
  );

create or replace function private.guard_workout_log_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select private.is_trainer()) then
    return new;
  end if;
  if new.client_id is distinct from old.client_id
     or new.assignment_id is distinct from old.assignment_id
     or new.day_id is distinct from old.day_id
     or new.wellness_id is distinct from old.wellness_id
     or new.performed_at is distinct from old.performed_at then
    raise exception 'No se puede cambiar el entrenamiento';
  end if;
  if old.completed_at is not null then
    raise exception 'El entrenamiento ya está cerrado';
  end if;
  return new;
end;
$$;

drop trigger if exists workout_logs_guard_update on public.workout_logs;
create trigger workout_logs_guard_update
before update on public.workout_logs
for each row
execute function private.guard_workout_log_update();

revoke all on function private.guard_workout_log_update() from public;

create or replace function private.guard_set_log_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select private.is_trainer()) then
    return new;
  end if;
  if new.workout_log_id is distinct from old.workout_log_id
     or new.exercise_id is distinct from old.exercise_id
     or new.day_exercise_id is distinct from old.day_exercise_id
     or new.set_number is distinct from old.set_number then
    raise exception 'No se puede cambiar la serie';
  end if;
  return new;
end;
$$;

drop trigger if exists set_logs_guard_update on public.set_logs;
create trigger set_logs_guard_update
before update on public.set_logs
for each row
execute function private.guard_set_log_update();

revoke all on function private.guard_set_log_update() from public;

create or replace function public.open_after_workout_surveys()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  opened integer := 0;
  survey_row record;
  assignment uuid;
begin
  if uid is null then
    raise exception 'sesión requerida';
  end if;
  if exists (
    select 1 from public.profiles p
    where p.id = uid and p.role = 'trainer'
  ) then
    return 0;
  end if;
  if not exists (
    select 1 from public.profiles p
    where p.id = uid and p.role = 'client' and p.active = true
  ) then
    raise exception 'acceso pausado';
  end if;

  for survey_row in
    select s.id
    from public.surveys s
    where s.after_workout
  loop
    insert into public.survey_assignments (survey_id, client_id)
    values (survey_row.id, uid)
    on conflict (survey_id, client_id) do update
      set completed_at = null
    returning id into assignment;

    delete from public.survey_assignment_questions q
    where q.assignment_id = assignment;

    insert into public.survey_assignment_questions (assignment_id, question_id, prompt, kind, sort_order)
    select assignment, q.id, q.prompt, q.kind, q.sort_order
    from public.survey_questions q
    where q.survey_id = survey_row.id
      and q.active
    order by q.sort_order;

    opened := opened + 1;
  end loop;

  return opened;
end;
$$;

revoke all on function public.open_after_workout_surveys() from public;
grant execute on function public.open_after_workout_surveys() to authenticated;
