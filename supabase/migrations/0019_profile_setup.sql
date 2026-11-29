-- Student profile setup: the academic profile lives in public.profiles.
--
-- Why: the profile page used to save to a second backend (Convex) that only
-- works when Convex can verify the Supabase access token. When it could not,
-- the page showed "profile service unavailable" and nothing could be saved,
-- while the row Supabase already creates at signup (name, roll number) was
-- never used. Production's public.profiles already has the academic columns
-- (student_id, department_id, programme_id, semester, year_of_study, scheme,
-- campus), so this migration makes that the one place the profile is stored
-- and locks it down so each student can only read and write their own row.
--
-- Safe to run more than once. Works on both shapes of the table:
-- * the repo's 0001 shape (department_id/programme_id uuid, no semester etc.)
-- * production's shape (those columns already text/smallint).
-- Requires 0011 (roll_number columns) to have run first.

-- 1. Columns ----------------------------------------------------------------
alter table public.profiles
  add column if not exists student_id text,
  add column if not exists semester smallint,
  add column if not exists year_of_study smallint,
  add column if not exists scheme text,
  add column if not exists campus text,
  add column if not exists department_id text,
  add column if not exists programme_id text,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

-- department_id / programme_id hold lib/cusat-catalog ids such as
-- "computer-science", not uuids. Convert the 0001 uuid columns to text.
do $do$
declare
  r record;
  fk record;
begin
  for r in
    select c.column_name
    from information_schema.columns c
    where c.table_schema = 'public' and c.table_name = 'profiles'
      and c.column_name in ('department_id', 'programme_id')
      and c.data_type <> 'text'
  loop
    -- Drop any foreign key on the column before changing its type.
    for fk in
      select con.conname
      from pg_constraint con
      join pg_attribute a on a.attrelid = con.conrelid and a.attnum = any (con.conkey)
      where con.conrelid = 'public.profiles'::regclass and con.contype = 'f' and a.attname = r.column_name
    loop
      execute format('alter table public.profiles drop constraint %I', fk.conname);
    end loop;
    execute format('alter table public.profiles alter column %I type text using %I::text', r.column_name, r.column_name);
  end loop;
end
$do$;

-- 2. Value rules ------------------------------------------------------------
-- NOT VALID: enforced for every new insert/update, without failing on any
-- older row that predates the rules.
alter table public.profiles drop constraint if exists profiles_semester_range;
alter table public.profiles add constraint profiles_semester_range
  check (semester is null or semester between 1 and 10) not valid;
alter table public.profiles drop constraint if exists profiles_year_range;
alter table public.profiles add constraint profiles_year_range
  check (year_of_study is null or year_of_study between 1 and 6) not valid;
alter table public.profiles drop constraint if exists profiles_scheme_allowed;
alter table public.profiles add constraint profiles_scheme_allowed
  check (scheme is null or scheme in ('2019', '2024', 'other')) not valid;
alter table public.profiles drop constraint if exists profiles_text_lengths;
alter table public.profiles add constraint profiles_text_lengths
  check (
    coalesce(length(full_name), 0) <= 120
    and coalesce(length(student_id), 0) <= 40
    and coalesce(length(roll_number), 0) <= 40
    and coalesce(length(campus), 0) <= 80
    and coalesce(length(department_id), 0) <= 80
    and coalesce(length(programme_id), 0) <= 80
  ) not valid;

-- 3. Guard trigger ----------------------------------------------------------
-- Students may not change their row id, and may not change a roll number once
-- one is on file (it identifies them to the registration duplicate check).
-- Server-side roles (service_role, postgres) are not restricted.
create schema if not exists private;

create or replace function private.guard_profile_update()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $fn$
begin
  if current_user in ('authenticated', 'anon') then
    if new.id is distinct from old.id then
      raise exception 'A profile cannot be moved to another account.' using errcode = '42501';
    end if;
    if old.roll_number is not null and new.roll_number is distinct from old.roll_number then
      raise exception 'Your roll number is already on file. Ask an admin to correct it.' using errcode = '42501';
    end if;
  end if;
  new.updated_at := now();
  new.created_at := old.created_at;
  return new;
end;
$fn$;

revoke all on function private.guard_profile_update() from public;

drop trigger if exists guard_profile_update on public.profiles;
create trigger guard_profile_update
  before update on public.profiles
  for each row execute procedure private.guard_profile_update();

-- 4. Row level security: own row only ---------------------------------------
alter table public.profiles enable row level security;

-- Remove every existing policy (including any created outside the repo) so no
-- older or broader policy can expose other students' profiles.
do $do$
declare
  p record;
begin
  for p in select policyname from pg_policies where schemaname = 'public' and tablename = 'profiles' loop
    execute format('drop policy %I on public.profiles', p.policyname);
  end loop;
end
$do$;

create policy "profiles: read own" on public.profiles
  for select to authenticated using (id = auth.uid());
create policy "profiles: create own" on public.profiles
  for insert to authenticated with check (id = auth.uid());
create policy "profiles: update own" on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
-- No delete policy: the row is removed with the auth user (on delete cascade).

-- 5. Column privileges ------------------------------------------------------
-- Students can write only the profile fields, never timestamps or derived
-- columns. anon gets nothing.
revoke all on public.profiles from anon;
revoke insert, update, delete on public.profiles from authenticated;
grant select on public.profiles to authenticated;
grant insert (id, full_name, student_id, roll_number, department_id, programme_id, semester, year_of_study, scheme, campus)
  on public.profiles to authenticated;
grant update (full_name, student_id, roll_number, department_id, programme_id, semester, year_of_study, scheme, campus)
  on public.profiles to authenticated;

comment on table public.profiles is 'One row per account. Academic profile (department/programme are lib/cusat-catalog ids). RLS: each user reads and writes only their own row.';
