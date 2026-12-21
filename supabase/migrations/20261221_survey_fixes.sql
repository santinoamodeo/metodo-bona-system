-- Keep an assigned survey frozen, and only mark it complete after every answer exists.
-- Apply only to metodo-bona-app. Do not apply to metodo-bona-dev.

drop trigger if exists survey_questions_copy_pending on public.survey_questions;

create or replace function private.guard_survey_assignment()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if (select private.is_trainer()) then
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
