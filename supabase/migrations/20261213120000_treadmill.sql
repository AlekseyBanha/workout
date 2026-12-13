-- Treadmill segments: time, speed, incline. Strength sets stay weight × reps.
-- Apply in the Supabase SQL editor or with `supabase db push`.

alter table public.exercises
  add column log_mode text not null default 'strength'
  check (log_mode in ('strength', 'treadmill'));

alter table public.workout_sets
  add column duration_min numeric(5, 1),
  add column speed_kmh numeric(4, 1),
  add column incline_pct numeric(4, 1);

alter table public.workout_sets alter column weight drop not null;
alter table public.workout_sets alter column reps drop not null;

do $$
declare
  constraint_name text;
begin
  for constraint_name in
    select con.conname
    from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    join pg_namespace nsp on nsp.oid = rel.relnamespace
    where nsp.nspname = 'public'
      and rel.relname = 'workout_sets'
      and con.contype = 'c'
      and (
        pg_get_constraintdef(con.oid) ilike '%weight%'
        or pg_get_constraintdef(con.oid) ilike '%reps%'
      )
  loop
    execute format('alter table public.workout_sets drop constraint %I', constraint_name);
  end loop;
end $$;

alter table public.workout_sets
  add constraint workout_sets_payload_check check (
    (
      weight is not null
      and reps is not null
      and duration_min is null
      and speed_kmh is null
      and incline_pct is null
      and weight >= 0
      and weight <= 999
      and (weight * 2) = trunc(weight * 2)
      and reps > 0
      and reps <= 100
    )
    or
    (
      weight is null
      and reps is null
      and duration_min is not null
      and speed_kmh is not null
      and incline_pct is not null
      and duration_min >= 0.5
      and duration_min <= 300
      and (duration_min * 2) = trunc(duration_min * 2)
      and speed_kmh >= 0.1
      and speed_kmh <= 30
      and (speed_kmh * 10) = trunc(speed_kmh * 10)
      and incline_pct >= 0
      and incline_pct <= 15
      and (incline_pct * 2) = trunc(incline_pct * 2)
    )
  );

create or replace function public.workout_sets_match_mode()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  mode text;
begin
  select log_mode into mode from public.exercises where id = new.exercise_id;
  if mode is null then
    raise exception 'exercise not found';
  end if;
  if mode = 'treadmill' then
    if new.weight is not null
      or new.reps is not null
      or new.duration_min is null
      or new.speed_kmh is null
      or new.incline_pct is null then
      raise exception 'treadmill set needs duration, speed, and incline';
    end if;
  elsif new.duration_min is not null
    or new.speed_kmh is not null
    or new.incline_pct is not null
    or new.weight is null
    or new.reps is null then
    raise exception 'strength set needs weight and reps';
  end if;
  return new;
end;
$$;

drop trigger if exists workout_sets_match_mode on public.workout_sets;
create trigger workout_sets_match_mode
  before insert or update on public.workout_sets
  for each row execute function public.workout_sets_match_mode();

create or replace function public.exercises_lock_log_mode()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.log_mode is distinct from old.log_mode
    and exists (select 1 from public.workout_sets where exercise_id = old.id) then
    raise exception 'log mode locked';
  end if;
  return new;
end;
$$;

drop trigger if exists exercises_lock_log_mode on public.exercises;
create trigger exercises_lock_log_mode
  before update on public.exercises
  for each row execute function public.exercises_lock_log_mode();

revoke all on function public.workout_sets_match_mode() from public;
grant execute on function public.workout_sets_match_mode() to authenticated;

revoke all on function public.exercises_lock_log_mode() from public;
grant execute on function public.exercises_lock_log_mode() to authenticated;

insert into public.exercises (id, name, muscle_group, description, log_mode)
values (
  'b1000000-0000-4000-8000-000000000001',
  'Бігова доріжка',
  'Кардіо',
  'Час, швидкість і нахил. Калорії рахуються приблизно за вагою з замірів.',
  'treadmill'
)
on conflict (id) do nothing;
