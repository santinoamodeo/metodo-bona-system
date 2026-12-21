-- Day names and surveys that Bona assigns to each student.
-- Apply only to metodo-bona-app. Do not apply to metodo-bona-dev.

alter table public.routine_days
  add column if not exists title text;

alter table public.routine_days
  drop constraint if exists routine_days_title,
  add constraint routine_days_title check (title is null or char_length(btrim(title)) between 1 and 80);

create table if not exists public.surveys (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  created_at timestamptz not null default now(),
  constraint surveys_title check (
    char_length(btrim(title)) between 1 and 120
    and title = btrim(title)
  )
);

alter table public.survey_questions
  add column if not exists survey_id uuid references public.surveys (id) on delete cascade;

create table if not exists public.survey_assignments (
  id uuid primary key default gen_random_uuid(),
  survey_id uuid not null references public.surveys (id) on delete cascade,
  client_id uuid not null references public.profiles (id) on delete cascade,
  assigned_at timestamptz not null default now(),
  completed_at timestamptz,
  unique (survey_id, client_id)
);

create table if not exists public.survey_assignment_questions (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.survey_assignments (id) on delete cascade,
  question_id uuid references public.survey_questions (id) on delete set null,
  prompt text not null,
  kind text not null check (kind in ('text', 'scale')),
  sort_order integer not null default 0,
  constraint survey_assignment_questions_prompt check (
    char_length(btrim(prompt)) between 1 and 240
    and prompt = btrim(prompt)
  )
);

alter table public.survey_answers
  add column if not exists assignment_id uuid references public.survey_assignments (id) on delete cascade,
  add column if not exists assignment_question_id uuid references public.survey_assignment_questions (id) on delete set null,
  add column if not exists prompt_text text;

alter table public.survey_answers
  alter column question_id drop not null;

create index if not exists survey_assignments_client_id_idx on public.survey_assignments (client_id, completed_at);
create index if not exists survey_questions_survey_id_idx on public.survey_questions (survey_id, sort_order);
create index if not exists survey_assignment_questions_assignment_id_idx on public.survey_assignment_questions (assignment_id, sort_order);
create index if not exists survey_answers_assignment_id_idx on public.survey_answers (assignment_id);

create unique index if not exists survey_answers_assignment_question_idx
  on public.survey_answers (assignment_id, assignment_question_id)
  where assignment_id is not null and assignment_question_id is not null;

insert into public.surveys (title)
select 'Encuesta general'
where exists (select 1 from public.survey_questions where survey_id is null)
  and not exists (select 1 from public.surveys where title = 'Encuesta general');

update public.survey_questions
set survey_id = (select id from public.surveys where title = 'Encuesta general' limit 1)
where survey_id is null;

insert into public.survey_assignments (survey_id, client_id)
select s.id, p.id
from public.surveys s
join public.profiles p on p.role = 'client'
where s.title = 'Encuesta general'
on conflict (survey_id, client_id) do nothing;

insert into public.survey_assignment_questions (assignment_id, question_id, prompt, kind, sort_order)
select a.id, q.id, q.prompt, q.kind, q.sort_order
from public.survey_assignments a
join public.survey_questions q on q.survey_id = a.survey_id and q.active
where not exists (
  select 1
  from public.survey_assignment_questions existing
  where existing.assignment_id = a.id
);

create or replace function private.copy_survey_questions()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  insert into public.survey_assignment_questions (assignment_id, question_id, prompt, kind, sort_order)
  select new.id, q.id, q.prompt, q.kind, q.sort_order
  from public.survey_questions q
  where q.survey_id = new.survey_id
    and q.active
  order by q.sort_order;
  return new;
end;
$$;

drop trigger if exists survey_assignments_copy_questions on public.survey_assignments;
create trigger survey_assignments_copy_questions
  after insert on public.survey_assignments
  for each row execute procedure private.copy_survey_questions();

create or replace function private.copy_new_survey_question()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.survey_id is null or not new.active then
    return new;
  end if;
  insert into public.survey_assignment_questions (assignment_id, question_id, prompt, kind, sort_order)
  select a.id, new.id, new.prompt, new.kind, new.sort_order
  from public.survey_assignments a
  where a.survey_id = new.survey_id
    and a.completed_at is null;
  return new;
end;
$$;

drop trigger if exists survey_questions_copy_pending on public.survey_questions;
create trigger survey_questions_copy_pending
  after insert on public.survey_questions
  for each row execute procedure private.copy_new_survey_question();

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
  return new;
end;
$$;

drop trigger if exists survey_assignments_guard on public.survey_assignments;
create trigger survey_assignments_guard
  before update on public.survey_assignments
  for each row execute procedure private.guard_survey_assignment();

revoke all on function private.copy_survey_questions() from public;
revoke all on function private.copy_new_survey_question() from public;
revoke all on function private.guard_survey_assignment() from public;
grant execute on function private.copy_survey_questions() to authenticated;
grant execute on function private.copy_new_survey_question() to authenticated;
grant execute on function private.guard_survey_assignment() to authenticated;

alter table public.surveys enable row level security;
alter table public.survey_assignments enable row level security;
alter table public.survey_assignment_questions enable row level security;

drop policy if exists surveys_select on public.surveys;
create policy surveys_select on public.surveys
  for select to authenticated
  using (
    (select private.is_trainer())
    or exists (
      select 1 from public.survey_assignments a
      where a.survey_id = surveys.id
        and a.client_id = (select auth.uid())
    )
  );

drop policy if exists surveys_write on public.surveys;
create policy surveys_write on public.surveys
  for all to authenticated
  using ((select private.is_trainer()))
  with check ((select private.is_trainer()));

drop policy if exists survey_assignments_select on public.survey_assignments;
create policy survey_assignments_select on public.survey_assignments
  for select to authenticated
  using (client_id = (select auth.uid()) or (select private.is_trainer()));

drop policy if exists survey_assignments_write on public.survey_assignments;
create policy survey_assignments_write on public.survey_assignments
  for all to authenticated
  using ((select private.is_trainer()))
  with check ((select private.is_trainer()));

drop policy if exists survey_assignments_complete on public.survey_assignments;
create policy survey_assignments_complete on public.survey_assignments
  for update to authenticated
  using (client_id = (select auth.uid()) and completed_at is null)
  with check (client_id = (select auth.uid()) and completed_at is not null);

drop policy if exists survey_assignment_questions_select on public.survey_assignment_questions;
create policy survey_assignment_questions_select on public.survey_assignment_questions
  for select to authenticated
  using (
    (select private.is_trainer())
    or exists (
      select 1 from public.survey_assignments a
      where a.id = survey_assignment_questions.assignment_id
        and a.client_id = (select auth.uid())
    )
  );

drop policy if exists survey_assignment_questions_write on public.survey_assignment_questions;
create policy survey_assignment_questions_write on public.survey_assignment_questions
  for all to authenticated
  using ((select private.is_trainer()))
  with check ((select private.is_trainer()));

drop policy if exists survey_questions_select on public.survey_questions;
create policy survey_questions_select on public.survey_questions
  for select to authenticated
  using (
    (select private.is_trainer())
    or exists (
      select 1 from public.survey_assignments a
      where a.survey_id = survey_questions.survey_id
        and a.client_id = (select auth.uid())
    )
  );

drop policy if exists survey_answers_insert on public.survey_answers;
create policy survey_answers_insert on public.survey_answers
  for insert to authenticated
  with check (
    client_id = (select auth.uid())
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

grant select, insert, update, delete on public.surveys to authenticated;
grant select, insert, update, delete on public.survey_assignments to authenticated;
grant select, insert, update, delete on public.survey_assignment_questions to authenticated;
grant select, insert, update, delete on public.surveys to service_role;
grant select, insert, update, delete on public.survey_assignments to service_role;
grant select, insert, update, delete on public.survey_assignment_questions to service_role;
