-- Fee date per client, exercise categories, routine blocks, and Borg effort.
-- Apply only to metodo-bona-app. Do not apply to metodo-bona-dev.

alter table public.profiles
  add column if not exists fee_due_on date;

create index if not exists profiles_fee_due_on_idx
  on public.profiles (fee_due_on)
  where role = 'client' and fee_due_on is not null;

grant update (display_name, active, fee_due_on) on public.profiles to authenticated;

create table if not exists public.exercise_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  constraint exercise_categories_name_format check (
    char_length(btrim(name)) between 1 and 40
    and name = btrim(name)
  )
);

create unique index if not exists exercise_categories_name_idx
  on public.exercise_categories (lower(name));

insert into public.exercise_categories (name, sort_order)
select seed.name, seed.sort_order
from (
  values
    ('Espalda', 1),
    ('Pecho', 2),
    ('Biceps', 3),
    ('Triceps', 4),
    ('Piernas', 5)
) as seed(name, sort_order)
where not exists (
  select 1
  from public.exercise_categories existing
  where lower(existing.name) = lower(seed.name)
);

alter table public.exercise_library
  add column if not exists category_id uuid references public.exercise_categories (id) on delete set null;

create index if not exists exercise_library_category_id_idx
  on public.exercise_library (category_id, name);

create table if not exists public.routine_blocks (
  id uuid primary key default gen_random_uuid(),
  day_id uuid not null references public.routine_days (id) on delete cascade,
  title text not null,
  rounds integer,
  notes text,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  constraint routine_blocks_title_format check (
    char_length(btrim(title)) between 1 and 80
    and title = btrim(title)
  ),
  constraint routine_blocks_rounds check (rounds is null or rounds between 1 and 20),
  constraint routine_blocks_notes_len check (notes is null or char_length(notes) <= 240)
);

create index if not exists routine_blocks_day_id_idx
  on public.routine_blocks (day_id, sort_order);

alter table public.day_exercises
  add column if not exists block_id uuid references public.routine_blocks (id) on delete cascade;

create index if not exists day_exercises_block_id_idx
  on public.day_exercises (block_id, sort_order);

insert into public.routine_blocks (day_id, title, sort_order)
select distinct d.day_id, 'Ejercicios', 0
from public.day_exercises d
where d.block_id is null
  and not exists (
    select 1 from public.routine_blocks b where b.day_id = d.day_id
  );

update public.day_exercises d
set block_id = b.id
from public.routine_blocks b
where d.block_id is null
  and b.day_id = d.day_id
  and b.title = 'Ejercicios';

alter table public.set_logs
  add column if not exists borg smallint;

alter table public.set_logs
  drop constraint if exists set_logs_borg,
  add constraint set_logs_borg check (borg is null or borg between 0 and 10);

alter table public.exercise_categories enable row level security;
alter table public.routine_blocks enable row level security;

drop policy if exists exercise_categories_select on public.exercise_categories;
create policy exercise_categories_select on public.exercise_categories
  for select to authenticated
  using (true);

drop policy if exists exercise_categories_write on public.exercise_categories;
create policy exercise_categories_write on public.exercise_categories
  for all to authenticated
  using ((select private.is_trainer()))
  with check ((select private.is_trainer()));

drop policy if exists routine_blocks_select on public.routine_blocks;
create policy routine_blocks_select on public.routine_blocks
  for select to authenticated
  using (
    (select private.is_trainer())
    or private.owns_day(day_id)
  );

drop policy if exists routine_blocks_write on public.routine_blocks;
create policy routine_blocks_write on public.routine_blocks
  for all to authenticated
  using ((select private.is_trainer()))
  with check ((select private.is_trainer()));

grant select, insert, update, delete on public.exercise_categories to authenticated;
grant select, insert, update, delete on public.routine_blocks to authenticated;
grant select, insert, update, delete on public.exercise_categories to service_role;
grant select, insert, update, delete on public.routine_blocks to service_role;
