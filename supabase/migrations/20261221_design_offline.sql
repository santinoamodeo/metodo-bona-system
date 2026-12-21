-- Post-workout surveys. Offline logging itself stays on the device and syncs later.
-- Apply only to metodo-bona-app. Do not apply to metodo-bona-dev.

alter table public.surveys
  add column if not exists after_workout boolean not null default false;

create or replace function private.guard_survey_assignment()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if current_user <> 'authenticated' or (select private.is_trainer()) then
    return new;
  end if;
  if new.survey_id is distinct from old.survey_id
     or new.client_id is distinct from old.client_id
     or new.assigned_at is distinct from old.assigned_at then
    raise exception 'solo se puede marcar la encuesta como completada';
  end if;
  if old.completed_at is not null or new.completed_at is null then
    raise exception 'la encuesta no se puede reabrir';
  end if;
  if exists (
    select 1
    from public.survey_assignment_questions q
    where q.assignment_id = new.id
      and not exists (
        select 1
        from public.survey_answers a
        where a.assignment_id = new.id
          and a.assignment_question_id = q.id
      )
  ) then
    raise exception 'faltan respuestas de la encuesta';
  end if;
  return new;
end;
$$;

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
