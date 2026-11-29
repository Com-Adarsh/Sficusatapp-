-- Unique, normalized roll numbers for student registration.
--
-- * profiles.roll_number keeps what the student typed.
-- * profiles.roll_number_normalized is derived (uppercase, letters and digits only)
--   and carries the unique index, so "2022 cs-104" and "2022CS104" collide.
-- * The signup trigger copies roll_number from auth metadata. A duplicate makes the
--   insert fail, which rolls back the auth.users row too: this is the race-safe
--   backstop for the pre-check below.
-- * public.roll_number_available() lets the registration form show
--   "This roll number is already registered. Please sign in." before calling signUp.
--   It only answers yes/no and never returns profile data.
--
-- Apply through the controlled migration process; do not run against production
-- without explicit approval.

create or replace function public.normalize_roll_number(p_roll_number text)
returns text
language sql
immutable
parallel safe
set search_path = pg_catalog
as $$
  select nullif(upper(regexp_replace(coalesce(p_roll_number, ''), '[^A-Za-z0-9]', '', 'g')), '');
$$;

comment on function public.normalize_roll_number(text) is 'Uppercases a roll number and strips everything but letters and digits. Mirrors lib/auth/roll-number.ts.';

alter table public.profiles
  add column if not exists roll_number text,
  add column if not exists roll_number_normalized text
    generated always as (public.normalize_roll_number(roll_number)) stored;

create unique index if not exists profiles_roll_number_normalized_key
  on public.profiles (roll_number_normalized)
  where roll_number_normalized is not null;

create or replace function public.roll_number_available(p_roll_number text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.normalize_roll_number(p_roll_number) is not null
     and not exists (
       select 1 from public.profiles p
       where p.roll_number_normalized = public.normalize_roll_number(p_roll_number)
     );
$$;

revoke all on function public.roll_number_available(text) from public;
grant execute on function public.roll_number_available(text) to anon, authenticated;

comment on function public.roll_number_available(text) is 'Registration pre-check. Returns only whether a roll number is free; exposes no profile data.';

create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_roll text := nullif(btrim(coalesce(new.raw_user_meta_data ->> 'roll_number', '')), '');
begin
  insert into public.profiles (id, full_name, roll_number)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', ''), v_roll)
  on conflict (id) do update
    set full_name = excluded.full_name,
        roll_number = coalesce(excluded.roll_number, public.profiles.roll_number),
        updated_at = now();
  return new;
exception
  when unique_violation then
    raise exception 'This roll number is already registered. Please sign in.'
      using errcode = 'unique_violation';
end;
$$;

revoke all on function private.handle_new_user() from public;

comment on function private.handle_new_user() is 'Creates the public profile row after Supabase Auth signup, including the unique roll number; not directly callable by API roles.';
