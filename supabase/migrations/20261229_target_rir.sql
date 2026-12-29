-- Target RIR for prescribed exercises in the day/block routine model.
-- Apply only to metodo-bona-app. Do not apply to metodo-bona-dev.

alter table public.day_exercises
  add column if not exists target_rir numeric(3,1);

alter table public.day_exercises
  drop constraint if exists day_exercises_target_rir,
  add constraint day_exercises_target_rir check (target_rir is null or (target_rir >= 0 and target_rir <= 10));
