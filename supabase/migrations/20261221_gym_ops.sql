-- Rest timers, supersets, evaluations, surveys, payments, and client status.
-- Apply only to metodo-bona-app. Do not apply to metodo-bona-dev.

alter table public.profiles
  add column if not exists active boolean not null default true;

grant update (display_name, active) on public.profiles to authenticated;

drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles
  for update to authenticated
  using ((select private.is_trainer()) and role = 'client')
  with check ((select private.is_trainer()) and role = 'client');

alter table public.routine_exercises
  add column if not exists rest_seconds integer not null default 90;

alter table public.routine_exercises
  drop constraint if exists routine_exercises_rest_seconds,
  add constraint routine_exercises_rest_seconds check (rest_seconds between 0 and 600);

alter table public.day_exercises
  add column if not exists rest_seconds integer not null default 90,
  add column if not exists group_key text,
  add column if not exists group_kind text;

alter table public.day_exercises
  drop constraint if exists day_exercises_rest_seconds,
  add constraint day_exercises_rest_seconds check (rest_seconds between 0 and 600);

alter table public.day_exercises
  drop constraint if exists day_exercises_group_key,
  add constraint day_exercises_group_key check (group_key is null or group_key ~ '^[A-Z]$');

alter table public.day_exercises
  drop constraint if exists day_exercises_group_kind,
  add constraint day_exercises_group_kind check (
    (group_key is null and group_kind is null)
    or (group_key is not null and group_kind in ('superset', 'circuit'))
  );

create table if not exists public.evaluation_files (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles (id) on delete cascade,
  title text not null,
  kind text not null check (kind in ('evaluacion', 'reevaluacion')),
  storage_path text not null unique,
  created_at timestamptz not null default now(),
  constraint evaluation_files_title check (
    char_length(btrim(title)) between 1 and 120
    and title = btrim(title)
  )
);

create index if not exists evaluation_files_client_id_idx on public.evaluation_files (client_id, created_at desc);

create table if not exists public.survey_questions (
  id uuid primary key default gen_random_uuid(),
  prompt text not null,
  kind text not null check (kind in ('text', 'scale')),
  sort_order integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint survey_questions_prompt check (
    char_length(btrim(prompt)) between 1 and 240
    and prompt = btrim(prompt)
  )
);

create table if not exists public.survey_answers (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles (id) on delete cascade,
  question_id uuid not null references public.survey_questions (id) on delete cascade,
  answer text not null,
  created_at timestamptz not null default now(),
  constraint survey_answers_answer check (char_length(btrim(answer)) between 1 and 500)
);

create index if not exists survey_answers_client_id_idx on public.survey_answers (client_id, created_at desc);
create index if not exists survey_answers_question_id_idx on public.survey_answers (question_id);

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles (id) on delete cascade,
  amount numeric(10,2) not null check (amount >= 0),
  period_label text not null,
  due_on date,
  paid_on date,
  notes text,
  created_at timestamptz not null default now(),
  constraint payments_period check (
    char_length(btrim(period_label)) between 1 and 40
    and period_label = btrim(period_label)
  ),
  constraint payments_notes check (notes is null or char_length(notes) <= 240)
);

create index if not exists payments_client_id_idx on public.payments (client_id, created_at desc);

alter table public.evaluation_files enable row level security;
alter table public.survey_questions enable row level security;
alter table public.survey_answers enable row level security;
alter table public.payments enable row level security;

drop policy if exists evaluation_files_select on public.evaluation_files;
create policy evaluation_files_select on public.evaluation_files
  for select to authenticated
  using (client_id = (select auth.uid()) or (select private.is_trainer()));

drop policy if exists evaluation_files_write on public.evaluation_files;
create policy evaluation_files_write on public.evaluation_files
  for all to authenticated
  using ((select private.is_trainer()))
  with check ((select private.is_trainer()));

drop policy if exists survey_questions_select on public.survey_questions;
create policy survey_questions_select on public.survey_questions
  for select to authenticated
  using ((select private.is_trainer()) or active);

drop policy if exists survey_questions_write on public.survey_questions;
create policy survey_questions_write on public.survey_questions
  for all to authenticated
  using ((select private.is_trainer()))
  with check ((select private.is_trainer()));

drop policy if exists survey_answers_select on public.survey_answers;
create policy survey_answers_select on public.survey_answers
  for select to authenticated
  using (client_id = (select auth.uid()) or (select private.is_trainer()));

drop policy if exists survey_answers_insert on public.survey_answers;
create policy survey_answers_insert on public.survey_answers
  for insert to authenticated
  with check (client_id = (select auth.uid()));

drop policy if exists payments_select on public.payments;
create policy payments_select on public.payments
  for select to authenticated
  using (client_id = (select auth.uid()) or (select private.is_trainer()));

drop policy if exists payments_write on public.payments;
create policy payments_write on public.payments
  for all to authenticated
  using ((select private.is_trainer()))
  with check ((select private.is_trainer()));

grant select, insert, update, delete on public.evaluation_files to authenticated;
grant select, insert, update, delete on public.survey_questions to authenticated;
grant select, insert on public.survey_answers to authenticated;
grant select, insert, update, delete on public.payments to authenticated;

grant select, insert, update, delete on public.evaluation_files to service_role;
grant select, insert, update, delete on public.survey_questions to service_role;
grant select, insert, update, delete on public.survey_answers to service_role;
grant select, insert, update, delete on public.payments to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('evaluations', 'evaluations', false, 10485760, array['application/pdf'])
on conflict (id) do update
set public = false,
    file_size_limit = 10485760,
    allowed_mime_types = array['application/pdf'];

drop policy if exists evaluations_read on storage.objects;
create policy evaluations_read on storage.objects
  for select to authenticated
  using (
    bucket_id = 'evaluations'
    and (
      (select private.is_trainer())
      or (storage.foldername(name))[1] = (select auth.uid())::text
    )
  );

drop policy if exists evaluations_insert on storage.objects;
create policy evaluations_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'evaluations'
    and (select private.is_trainer())
  );

drop policy if exists evaluations_delete on storage.objects;
create policy evaluations_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'evaluations'
    and (select private.is_trainer())
  );
