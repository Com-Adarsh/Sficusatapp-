-- Explore (Student Spots directory). NOT APPLIED TO PRODUCTION.
-- Design: docs/EXPLORE_DESIGN.md. Tests: supabase/tests/explore_spots_rls.sql.
--
-- Scope (approved 2026-12-13): text-and-location directory only.
--   * Students submit name, short description, Google Maps link, category.
--   * No photos, no storage buckets, no lat/lng entry, no takedown contact.
--   * Submission -> pending -> moderator approval -> public.
--   * Edits to an approved spot go to public.spot_revisions; the approved
--     version stays live until the revision is approved.
--   * Nobody can approve their own submission or import (four-eyes rule).
--
-- Works on both migration lineages:
--   * phase2-safety-reconciliation: staff = private.has_role('moderator'|'admin').
--   * main (0020 per-area moderators): staff = public.can_moderate('explore')
--     or public.is_app_admin(); an 'explore' moderation area is registered.
--
-- Every function uses tagged dollar quotes and search_path = ''.

-- ---------------------------------------------------------------------------
-- 1. Types
-- ---------------------------------------------------------------------------

do $do$
begin
  create type public.spot_category as enum (
    'tea_snacks', 'cafe_restaurant', 'study_work', 'hangout', 'hidden_gem', 'salon_parlour'
  );
exception when duplicate_object then null;
end
$do$;

do $do$
begin
  create type public.spot_report_reason as enum (
    'wrong_info', 'closed_permanently', 'spam_or_advert', 'personal_info',
    'offensive', 'unsafe_place', 'other'
  );
exception when duplicate_object then null;
end
$do$;

do $do$
begin
  create type public.spot_report_status as enum ('open', 'actioned', 'dismissed');
exception when duplicate_object then null;
end
$do$;

-- Google Maps links only. A domain check needs no function EXECUTE grant.
-- Accepted forms:
--   https://www.google.com/maps/...   https://google.com/maps/...
--   https://www.google.co.in/maps/... https://maps.google.com/...
--   https://maps.app.goo.gl/<id>      https://goo.gl/maps/<id>
do $do$
begin
  create domain public.google_maps_url as text
    check (
      char_length(value) between 20 and 500
      and value !~ '[[:space:]"''<>\\]'
      and (
        value ~ '^https://(www\.)?google\.(com|co\.in)/maps([/?#].*)?$'
        or value ~ '^https://maps\.google\.(com|co\.in)/.+$'
        or value ~ '^https://maps\.app\.goo\.gl/[A-Za-z0-9_-]+/?([?#].*)?$'
        or value ~ '^https://goo\.gl/maps/[A-Za-z0-9_-]+/?([?#].*)?$'
      )
    );
exception when duplicate_object then null;
end
$do$;

-- ---------------------------------------------------------------------------
-- 2. Who is Explore staff (lineage-aware)
-- ---------------------------------------------------------------------------

create schema if not exists private;

do $do$
begin
  if to_regprocedure('public.can_moderate(text,text)') is not null
     and to_regprocedure('public.is_app_admin()') is not null then
    execute $ddl$
      create or replace function private.explore_is_staff()
      returns boolean
      language sql
      stable
      security definer
      set search_path = ''
      as $fn$
        select auth.uid() is not null
           and (public.can_moderate('explore', null) or public.is_app_admin());
      $fn$
    $ddl$;
  else
    execute $ddl$
      create or replace function private.explore_is_staff()
      returns boolean
      language sql
      stable
      security definer
      set search_path = ''
      as $fn$
        select auth.uid() is not null
           and (private.has_role('moderator'::public.user_role)
                or private.has_role('admin'::public.user_role));
      $fn$
    $ddl$;
  end if;
end
$do$;

revoke all on function private.explore_is_staff() from public, anon;
grant execute on function private.explore_is_staff() to authenticated;

-- Register the moderation area where per-area moderators exist (main / 0020).
do $do$
begin
  if to_regclass('public.moderation_areas') is not null then
    execute $ins$
      insert into public.moderation_areas (id, name, description, scope, workspace_path, sort_order)
      values ('explore', 'Explore', 'Review student spot suggestions, edits, reviews and reports.',
              'area', '/admin/explore', 90)
      on conflict (id) do nothing
    $ins$;
  end if;
end
$do$;

-- ---------------------------------------------------------------------------
-- 3. Site settings: explore_enabled (public row)
-- ---------------------------------------------------------------------------

alter table public.site_settings add column if not exists is_public boolean not null default false;

do $do$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'site_settings'
      and policyname = 'site_settings_public_read'
  ) then
    execute 'create policy site_settings_public_read on public.site_settings
             for select to anon, authenticated using (is_public = true)';
  end if;
end
$do$;

-- The public-read policy needs a SELECT privilege to be useful. Grant only the
-- columns the app reads (not updated_by). Harmless if a table grant exists.
grant select (key, value, is_public) on public.site_settings to anon, authenticated;

insert into public.site_settings (key, value, description, is_public)
values ('explore_enabled', 'false',
        'Explore directory: indexable and in navigation/sitemap only when true. Switch on at 20+ approved spots.',
        true)
on conflict (key) do nothing;

-- ---------------------------------------------------------------------------
-- 4. Tables
-- ---------------------------------------------------------------------------

create table if not exists public.spots (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique
    constraint spots_slug_format check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) between 3 and 90),
  name text not null
    constraint spots_name_length check (char_length(btrim(name)) between 2 and 80),
  category public.spot_category not null,
  description text not null
    constraint spots_description_length check (char_length(btrim(description)) between 10 and 500),
  address text
    constraint spots_address_length check (address is null or char_length(btrim(address)) between 2 and 160),
  maps_url public.google_maps_url not null,
  status public.moderation_status not null default 'pending',
  verified boolean not null default false,
  source text not null default 'student'
    constraint spots_source check (source in ('student', 'volunteer_import')),
  owner_id uuid default auth.uid() references auth.users(id) on delete set null,
  last_verified_at timestamptz,
  published_at timestamptz,
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  rejection_reason text
    constraint spots_rejection_reason_length check (rejection_reason is null or char_length(rejection_reason) <= 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists spots_status_category_idx on public.spots (status, category);
create index if not exists spots_owner_id_idx on public.spots (owner_id);
create index if not exists spots_reviewed_by_idx on public.spots (reviewed_by);
create index if not exists spots_published_at_idx on public.spots (published_at desc) where status = 'approved';

-- Proposed edits to an approved spot. The approved spot stays public until a
-- moderator approves the revision, which then copies its fields onto the spot.
create table if not exists public.spot_revisions (
  id uuid primary key default gen_random_uuid(),
  spot_id uuid not null references public.spots(id) on delete cascade,
  owner_id uuid default auth.uid() references auth.users(id) on delete set null,
  name text not null
    constraint spot_revisions_name_length check (char_length(btrim(name)) between 2 and 80),
  category public.spot_category not null,
  description text not null
    constraint spot_revisions_description_length check (char_length(btrim(description)) between 10 and 500),
  maps_url public.google_maps_url not null,
  status public.moderation_status not null default 'pending',
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  rejection_reason text
    constraint spot_revisions_rejection_reason_length check (rejection_reason is null or char_length(rejection_reason) <= 300),
  created_at timestamptz not null default now()
);

create unique index if not exists spot_revisions_one_pending_idx
  on public.spot_revisions (spot_id) where status = 'pending';
create index if not exists spot_revisions_owner_id_idx on public.spot_revisions (owner_id);
create index if not exists spot_revisions_reviewed_by_idx on public.spot_revisions (reviewed_by);

create table if not exists public.spot_reviews (
  id uuid primary key default gen_random_uuid(),
  spot_id uuid not null references public.spots(id) on delete cascade,
  owner_id uuid default auth.uid() references auth.users(id) on delete cascade,
  rating smallint not null constraint spot_reviews_rating check (rating between 1 and 5),
  body text
    constraint spot_reviews_body_length check (body is null or char_length(btrim(body)) between 2 and 500),
  status public.moderation_status not null default 'pending',
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  rejection_reason text
    constraint spot_reviews_rejection_reason_length check (rejection_reason is null or char_length(rejection_reason) <= 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint spot_reviews_one_per_user unique (spot_id, owner_id)
);

create index if not exists spot_reviews_owner_id_idx on public.spot_reviews (owner_id);
create index if not exists spot_reviews_reviewed_by_idx on public.spot_reviews (reviewed_by);
create index if not exists spot_reviews_spot_status_idx on public.spot_reviews (spot_id, status);

create table if not exists public.spot_favorites (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  spot_id uuid not null references public.spots(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, spot_id)
);

create index if not exists spot_favorites_spot_id_idx on public.spot_favorites (spot_id);

create table if not exists public.spot_reports (
  id uuid primary key default gen_random_uuid(),
  spot_id uuid not null references public.spots(id) on delete cascade,
  review_id uuid references public.spot_reviews(id) on delete cascade,
  reporter_id uuid default auth.uid() references auth.users(id) on delete set null,
  reason public.spot_report_reason not null,
  details text
    constraint spot_reports_details_length check (details is null or char_length(details) <= 500),
  status public.spot_report_status not null default 'open',
  handled_by uuid references auth.users(id) on delete set null,
  handled_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists spot_reports_spot_id_idx on public.spot_reports (spot_id);
create index if not exists spot_reports_review_id_idx on public.spot_reports (review_id);
create index if not exists spot_reports_reporter_id_idx on public.spot_reports (reporter_id);
create index if not exists spot_reports_handled_by_idx on public.spot_reports (handled_by);
create index if not exists spot_reports_open_idx on public.spot_reports (created_at) where status = 'open';

-- Server-side rate-limit counters (written only by the service role through
-- private.explore_rate_hit). Keys are HMAC'd IP hashes or user ids, never raw IPs.
create table if not exists private.explore_rate_limits (
  bucket text not null,
  window_start timestamptz not null,
  hits integer not null default 0,
  primary key (bucket, window_start)
);

-- ---------------------------------------------------------------------------
-- 5. Trigger functions
-- ---------------------------------------------------------------------------

-- Trusted paths: the service role (server API after its own checks).
create or replace function private.explore_is_trusted()
returns boolean
language sql
stable
security definer
set search_path = ''
as $fn$
  select coalesce(auth.role(), '') = 'service_role'
      or session_user = 'supabase_auth_admin';
$fn$;
revoke all on function private.explore_is_trusted() from public, anon, authenticated;

create or replace function private.explore_slugify(p_name text, p_id uuid)
returns text
language sql
immutable
set search_path = ''
as $fn$
  select coalesce(
           nullif(left(trim(both '-' from regexp_replace(lower(p_name), '[^a-z0-9]+', '-', 'g')), 70), ''),
           'spot'
         ) || '-' || left(replace(p_id::text, '-', ''), 8);
$fn$;
revoke all on function private.explore_slugify(text, uuid) from public, anon, authenticated;

create or replace function private.explore_touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $fn$
begin
  new.updated_at := now();
  return new;
end;
$fn$;
revoke all on function private.explore_touch_updated_at() from public, anon, authenticated;

-- BEFORE INSERT on spots. Every new spot starts pending, whoever inserts it,
-- so staff cannot publish their own suggestion without a second moderator.
create or replace function private.explore_spots_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  pending_count integer;
begin
  if new.id is null then
    new.id := gen_random_uuid();
  end if;
  new.slug := private.explore_slugify(new.name, new.id);

  if private.explore_is_trusted() then
    return new;
  end if;

  if auth.uid() is null then
    raise exception 'sign in to suggest a spot' using errcode = '42501';
  end if;

  new.owner_id := auth.uid();
  new.status := 'pending';
  new.verified := false;
  new.published_at := null;
  new.last_verified_at := null;
  new.reviewed_by := null;
  new.reviewed_at := null;
  new.rejection_reason := null;
  new.created_at := now();
  new.updated_at := now();

  if not private.explore_is_staff() then
    new.source := 'student';
    new.address := null;

    select count(*) into pending_count
    from public.spots s
    where s.owner_id = auth.uid() and s.status = 'pending';

    if pending_count >= 5 then
      raise exception 'you already have 5 spots waiting for review' using errcode = 'P0001';
    end if;
  end if;

  return new;
end;
$fn$;
revoke all on function private.explore_spots_before_insert() from public, anon, authenticated;

-- BEFORE UPDATE on spots. Non-staff may only edit content of their own pending
-- or rejected rows (RLS enforces the row filter). Editing a rejected row sends
-- it back to pending. Approved rows are never edited in place by owners: they
-- submit a spot_revisions row instead.
create or replace function private.explore_spots_before_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if private.explore_is_trusted() or private.explore_is_staff() then
    return new;
  end if;

  if new.owner_id is distinct from old.owner_id then
    raise exception 'owner_id may only be changed by staff' using errcode = '42501';
  end if;

  if new.status is distinct from old.status
     or new.verified is distinct from old.verified
     or new.source is distinct from old.source
     or new.slug is distinct from old.slug
     or new.address is distinct from old.address
     or new.published_at is distinct from old.published_at
     or new.last_verified_at is distinct from old.last_verified_at
     or new.reviewed_by is distinct from old.reviewed_by
     or new.reviewed_at is distinct from old.reviewed_at
     or new.rejection_reason is distinct from old.rejection_reason then
    raise exception 'moderation fields may only be changed by staff' using errcode = '42501';
  end if;

  if old.status = 'approved' then
    raise exception 'approved spots are edited by submitting a revision' using errcode = '42501';
  end if;

  if old.status = 'rejected' then
    new.status := 'pending';
    new.rejection_reason := null;
    new.reviewed_by := null;
    new.reviewed_at := null;
  end if;

  return new;
end;
$fn$;
revoke all on function private.explore_spots_before_update() from public, anon, authenticated;

-- BEFORE INSERT/UPDATE on spot_revisions, spot_reviews: force pending for non-staff.
create or replace function private.explore_child_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  row_data jsonb := to_jsonb(new);
  old_data jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) else null end;
begin
  if private.explore_is_trusted() or private.explore_is_staff() then
    return new;
  end if;

  if auth.uid() is null then
    raise exception 'sign in required' using errcode = '42501';
  end if;

  if tg_op = 'INSERT' then
    new := jsonb_populate_record(new, jsonb_build_object(
      'owner_id', auth.uid(),
      'status', 'pending',
      'reviewed_by', null,
      'reviewed_at', null,
      'rejection_reason', null,
      'created_at', now()
    ));
    return new;
  end if;

  -- UPDATE by a non-staff owner (RLS limits it to their own pending/rejected rows).
  if row_data->'owner_id' is distinct from old_data->'owner_id'
     or row_data->'reviewed_by' is distinct from old_data->'reviewed_by'
     or row_data->'reviewed_at' is distinct from old_data->'reviewed_at'
     or row_data->'rejection_reason' is distinct from old_data->'rejection_reason' then
    raise exception 'moderation fields may only be changed by staff' using errcode = '42501';
  end if;

  if row_data->>'status' is distinct from old_data->>'status'
     and not (old_data->>'status' = 'rejected' and row_data->>'status' = 'pending') then
    raise exception 'moderation status may only be changed by staff' using errcode = '42501';
  end if;

  if old_data->>'status' = 'approved' then
    raise exception 'approved items cannot be edited; delete and resubmit' using errcode = '42501';
  end if;

  if old_data->>'status' = 'rejected' then
    new := jsonb_populate_record(new, jsonb_build_object('status', 'pending'));
  end if;

  return new;
end;
$fn$;
revoke all on function private.explore_child_before_write() from public, anon, authenticated;

-- BEFORE INSERT on spot_reports: reporter is the caller, 20 reports a day.
create or replace function private.explore_reports_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  today_count integer;
begin
  if private.explore_is_trusted() then
    return new;
  end if;

  if auth.uid() is null then
    raise exception 'sign in to report' using errcode = '42501';
  end if;

  new.reporter_id := auth.uid();
  new.status := 'open';
  new.handled_by := null;
  new.handled_at := null;
  new.created_at := now();

  select count(*) into today_count
  from public.spot_reports r
  where r.reporter_id = auth.uid() and r.created_at > now() - interval '1 day';

  if today_count >= 20 then
    raise exception 'too many reports today' using errcode = 'P0001';
  end if;

  return new;
end;
$fn$;
revoke all on function private.explore_reports_before_insert() from public, anon, authenticated;

drop trigger if exists explore_spots_before_insert on public.spots;
create trigger explore_spots_before_insert before insert on public.spots
for each row execute function private.explore_spots_before_insert();

drop trigger if exists explore_spots_before_update on public.spots;
create trigger explore_spots_before_update before update on public.spots
for each row execute function private.explore_spots_before_update();

drop trigger if exists explore_spots_touch on public.spots;
create trigger explore_spots_touch before update on public.spots
for each row execute function private.explore_touch_updated_at();

drop trigger if exists explore_revisions_before_write on public.spot_revisions;
create trigger explore_revisions_before_write before insert or update on public.spot_revisions
for each row execute function private.explore_child_before_write();

drop trigger if exists explore_reviews_before_write on public.spot_reviews;
create trigger explore_reviews_before_write before insert or update on public.spot_reviews
for each row execute function private.explore_child_before_write();

drop trigger if exists explore_reviews_touch on public.spot_reviews;
create trigger explore_reviews_touch before update on public.spot_reviews
for each row execute function private.explore_touch_updated_at();

drop trigger if exists explore_reports_before_insert on public.spot_reports;
create trigger explore_reports_before_insert before insert on public.spot_reports
for each row execute function private.explore_reports_before_insert();

-- ---------------------------------------------------------------------------
-- 6. Policy helpers (security definer so policies need no column grants)
-- ---------------------------------------------------------------------------

create or replace function private.explore_spot_is_approved(p_spot_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $fn$
  select exists (select 1 from public.spots s where s.id = p_spot_id and s.status = 'approved');
$fn$;
revoke all on function private.explore_spot_is_approved(uuid) from public, anon;
grant execute on function private.explore_spot_is_approved(uuid) to authenticated;

create or replace function private.explore_owns_approved_spot(p_spot_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $fn$
  select auth.uid() is not null and exists (
    select 1 from public.spots s
    where s.id = p_spot_id and s.status = 'approved' and s.owner_id = auth.uid()
  );
$fn$;
revoke all on function private.explore_owns_approved_spot(uuid) from public, anon;
grant execute on function private.explore_owns_approved_spot(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 7. RLS
-- ---------------------------------------------------------------------------

alter table public.spots enable row level security;
alter table public.spot_revisions enable row level security;
alter table public.spot_reviews enable row level security;
alter table public.spot_favorites enable row level security;
alter table public.spot_reports enable row level security;
alter table private.explore_rate_limits enable row level security;

-- spots
drop policy if exists spots_public_read on public.spots;
create policy spots_public_read on public.spots
for select to anon using (status = 'approved');

drop policy if exists spots_authenticated_read on public.spots;
create policy spots_authenticated_read on public.spots
for select to authenticated
using (status = 'approved' or owner_id = auth.uid() or private.explore_is_staff());

drop policy if exists spots_insert on public.spots;
create policy spots_insert on public.spots
for insert to authenticated
with check (
  private.explore_is_staff()
  or (owner_id = auth.uid() and status = 'pending' and verified = false)
);

drop policy if exists spots_owner_update on public.spots;
create policy spots_owner_update on public.spots
for update to authenticated
using (owner_id = auth.uid() and status in ('pending', 'rejected'))
with check (owner_id = auth.uid() and status = 'pending');

drop policy if exists spots_staff_update on public.spots;
create policy spots_staff_update on public.spots
for update to authenticated
using (private.explore_is_staff())
with check (private.explore_is_staff());

drop policy if exists spots_delete on public.spots;
create policy spots_delete on public.spots
for delete to authenticated
using (private.explore_is_staff() or (owner_id = auth.uid() and status in ('pending', 'rejected')));

-- spot_revisions
drop policy if exists spot_revisions_read on public.spot_revisions;
create policy spot_revisions_read on public.spot_revisions
for select to authenticated
using (owner_id = auth.uid() or private.explore_is_staff());

drop policy if exists spot_revisions_insert on public.spot_revisions;
create policy spot_revisions_insert on public.spot_revisions
for insert to authenticated
with check (
  private.explore_is_staff()
  or (owner_id = auth.uid() and status = 'pending' and private.explore_owns_approved_spot(spot_id))
);

drop policy if exists spot_revisions_owner_update on public.spot_revisions;
create policy spot_revisions_owner_update on public.spot_revisions
for update to authenticated
using (owner_id = auth.uid() and status in ('pending', 'rejected'))
with check (owner_id = auth.uid() and status = 'pending');

drop policy if exists spot_revisions_delete on public.spot_revisions;
create policy spot_revisions_delete on public.spot_revisions
for delete to authenticated
using (private.explore_is_staff() or (owner_id = auth.uid() and status <> 'approved'));

-- spot_reviews
drop policy if exists spot_reviews_public_read on public.spot_reviews;
create policy spot_reviews_public_read on public.spot_reviews
for select to anon using (status = 'approved');

drop policy if exists spot_reviews_authenticated_read on public.spot_reviews;
create policy spot_reviews_authenticated_read on public.spot_reviews
for select to authenticated
using (status = 'approved' or owner_id = auth.uid() or private.explore_is_staff());

drop policy if exists spot_reviews_insert on public.spot_reviews;
create policy spot_reviews_insert on public.spot_reviews
for insert to authenticated
with check (
  owner_id = auth.uid() and status = 'pending' and private.explore_spot_is_approved(spot_id)
);

drop policy if exists spot_reviews_owner_update on public.spot_reviews;
create policy spot_reviews_owner_update on public.spot_reviews
for update to authenticated
using (owner_id = auth.uid() and status in ('pending', 'rejected'))
with check (owner_id = auth.uid() and status = 'pending');

drop policy if exists spot_reviews_delete on public.spot_reviews;
create policy spot_reviews_delete on public.spot_reviews
for delete to authenticated
using (owner_id = auth.uid() or private.explore_is_staff());

-- spot_favorites: self only
drop policy if exists spot_favorites_self_read on public.spot_favorites;
create policy spot_favorites_self_read on public.spot_favorites
for select to authenticated using (user_id = auth.uid());

drop policy if exists spot_favorites_self_insert on public.spot_favorites;
create policy spot_favorites_self_insert on public.spot_favorites
for insert to authenticated
with check (user_id = auth.uid() and private.explore_spot_is_approved(spot_id));

drop policy if exists spot_favorites_self_delete on public.spot_favorites;
create policy spot_favorites_self_delete on public.spot_favorites
for delete to authenticated using (user_id = auth.uid());

-- spot_reports: users insert only; staff read and handle
drop policy if exists spot_reports_insert on public.spot_reports;
create policy spot_reports_insert on public.spot_reports
for insert to authenticated
with check (reporter_id = auth.uid() and status = 'open');

drop policy if exists spot_reports_staff_read on public.spot_reports;
create policy spot_reports_staff_read on public.spot_reports
for select to authenticated using (private.explore_is_staff());

drop policy if exists spot_reports_staff_update on public.spot_reports;
create policy spot_reports_staff_update on public.spot_reports
for update to authenticated
using (private.explore_is_staff()) with check (private.explore_is_staff());

drop policy if exists spot_reports_staff_delete on public.spot_reports;
create policy spot_reports_staff_delete on public.spot_reports
for delete to authenticated using (private.explore_is_staff());

-- ---------------------------------------------------------------------------
-- 8. Grants. Supabase's default privileges grant ALL to anon/authenticated on
-- new tables, so start from nothing and grant columns explicitly. No API role
-- ever gets a column privilege on owner_id, reviewed_by or reporter_id.
-- ---------------------------------------------------------------------------

revoke all on public.spots, public.spot_revisions, public.spot_reviews,
              public.spot_favorites, public.spot_reports
  from public, anon, authenticated;
revoke all on private.explore_rate_limits from public, anon, authenticated;

grant select (id, slug, name, category, description, address, maps_url, status, verified,
              last_verified_at, published_at, created_at, updated_at)
  on public.spots to anon, authenticated;
grant insert (name, category, description, maps_url) on public.spots to authenticated;
grant update (name, category, description, maps_url) on public.spots to authenticated;
grant delete on public.spots to authenticated;

grant select (id, spot_id, name, category, description, maps_url, status, rejection_reason, created_at)
  on public.spot_revisions to authenticated;
grant insert (spot_id, name, category, description, maps_url) on public.spot_revisions to authenticated;
grant update (name, category, description, maps_url) on public.spot_revisions to authenticated;
grant delete on public.spot_revisions to authenticated;

grant select (id, spot_id, rating, body, status, created_at, updated_at) on public.spot_reviews to anon;
grant select (id, spot_id, rating, body, status, rejection_reason, created_at, updated_at)
  on public.spot_reviews to authenticated;
grant insert (spot_id, rating, body) on public.spot_reviews to authenticated;
grant update (rating, body) on public.spot_reviews to authenticated;
grant delete on public.spot_reviews to authenticated;

grant select (spot_id, created_at) on public.spot_favorites to authenticated;
grant insert (spot_id) on public.spot_favorites to authenticated;
grant delete on public.spot_favorites to authenticated;

grant insert (spot_id, review_id, reason, details) on public.spot_reports to authenticated;
-- Staff read reports through RLS (spot_reports_staff_read); for everyone else
-- the SELECT returns no rows, so reports are insert-only for students.
grant select (id, spot_id, review_id, reason, details, status, handled_at, created_at)
  on public.spot_reports to authenticated;
grant update (status) on public.spot_reports to authenticated;

grant all on public.spots, public.spot_revisions, public.spot_reviews,
             public.spot_favorites, public.spot_reports to service_role;
grant all on private.explore_rate_limits to service_role;

-- ---------------------------------------------------------------------------
-- 9. Public views (no owner column; security_invoker so RLS + grants apply)
-- ---------------------------------------------------------------------------

drop view if exists public.public_spots;
create view public.public_spots with (security_invoker = true, security_barrier = true) as
select
  s.id, s.slug, s.name, s.category, s.description, s.address, s.maps_url,
  s.verified, s.last_verified_at, s.published_at, s.updated_at,
  r.rating_avg, coalesce(r.rating_count, 0) as rating_count
from public.spots s
left join lateral (
  select round(avg(v.rating)::numeric, 1) as rating_avg, count(*)::integer as rating_count
  from public.spot_reviews v
  where v.spot_id = s.id and v.status = 'approved'
) r on true
where s.status = 'approved';

drop view if exists public.public_spot_reviews;
create view public.public_spot_reviews with (security_invoker = true, security_barrier = true) as
select v.id, v.spot_id, v.rating, v.body, v.created_at
from public.spot_reviews v
join public.spots s on s.id = v.spot_id and s.status = 'approved'
where v.status = 'approved';

revoke all on public.public_spots, public.public_spot_reviews from public, anon, authenticated;
grant select on public.public_spots, public.public_spot_reviews to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 10. RPCs (owner and staff paths that need private columns)
-- ---------------------------------------------------------------------------

create or replace function public.my_spot_submissions()
returns table (
  id uuid, slug text, name text, category public.spot_category, description text,
  maps_url text, status public.moderation_status, rejection_reason text,
  created_at timestamptz, pending_revision boolean
)
language sql
stable
security definer
set search_path = ''
as $fn$
  select s.id, s.slug, s.name, s.category, s.description, s.maps_url::text, s.status,
         s.rejection_reason, s.created_at,
         exists (select 1 from public.spot_revisions r where r.spot_id = s.id and r.status = 'pending')
  from public.spots s
  where auth.uid() is not null and s.owner_id = auth.uid()
  order by s.created_at desc;
$fn$;
revoke all on function public.my_spot_submissions() from public, anon;
grant execute on function public.my_spot_submissions() to authenticated;

create or replace function public.explore_moderation_queue()
returns table (
  kind text, id uuid, spot_id uuid, name text, category public.spot_category,
  description text, maps_url text, address text, source text, rating smallint,
  current_name text, current_description text, current_maps_url text,
  submitted_at timestamptz, is_own boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $fn$
begin
  if not private.explore_is_staff() then
    raise exception 'Explore moderators only' using errcode = '42501';
  end if;

  return query
    select 'spot'::text, s.id, s.id, s.name, s.category, s.description, s.maps_url::text,
           s.address, s.source, null::smallint, null::text, null::text, null::text,
           s.created_at, s.owner_id = auth.uid()
    from public.spots s where s.status = 'pending'
    union all
    select 'revision'::text, r.id, r.spot_id, r.name, r.category, r.description, r.maps_url::text,
           null::text, null::text, null::smallint, s.name, s.description, s.maps_url::text,
           r.created_at, r.owner_id = auth.uid()
    from public.spot_revisions r join public.spots s on s.id = r.spot_id
    where r.status = 'pending'
    union all
    select 'review'::text, v.id, v.spot_id, s.name, s.category, v.body, null::text,
           null::text, null::text, v.rating, null::text, null::text, null::text,
           v.created_at, v.owner_id = auth.uid()
    from public.spot_reviews v join public.spots s on s.id = v.spot_id
    where v.status = 'pending'
    order by 14;
end;
$fn$;
revoke all on function public.explore_moderation_queue() from public, anon;
grant execute on function public.explore_moderation_queue() to authenticated;

create or replace function private.explore_audit(p_action text, p_table text, p_row uuid, p_data jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if to_regclass('public.audit_log') is not null then
    execute 'insert into public.audit_log (actor_id, action, table_name, row_id, new_data)
             values ($1, $2, $3, $4, $5)'
      using auth.uid(), p_action, p_table, p_row, p_data;
  end if;
exception when others then
  -- Auditing must never block moderation; the reviewed_by/at columns remain.
  raise warning 'explore audit failed: %', sqlerrm;
end;
$fn$;
revoke all on function private.explore_audit(text, text, uuid, jsonb) from public, anon, authenticated;

-- Approve or reject a pending spot. Four-eyes: never your own submission/import.
create or replace function public.explore_moderate_spot(
  p_spot_id uuid,
  p_decision public.moderation_status,
  p_reason text default null,
  p_verified boolean default null,
  p_address text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  target public.spots%rowtype;
begin
  if not private.explore_is_staff() then
    raise exception 'Explore moderators only' using errcode = '42501';
  end if;

  select * into target from public.spots where id = p_spot_id for update;
  if not found then
    raise exception 'spot not found' using errcode = 'P0002';
  end if;
  if target.owner_id = auth.uid() then
    raise exception 'you cannot moderate your own submission or import' using errcode = '42501';
  end if;

  if p_decision = 'approved' then
    update public.spots set
      status = 'approved',
      published_at = coalesce(target.published_at, now()),
      reviewed_by = auth.uid(),
      reviewed_at = now(),
      rejection_reason = null,
      verified = coalesce(p_verified, target.verified),
      last_verified_at = case when p_verified then now() else target.last_verified_at end,
      address = coalesce(nullif(btrim(p_address), ''), target.address)
    where id = p_spot_id;
  elsif p_decision = 'rejected' then
    if coalesce(btrim(p_reason), '') = '' then
      raise exception 'a reason is required to reject' using errcode = '22023';
    end if;
    update public.spots set
      status = 'rejected',
      published_at = null,
      reviewed_by = auth.uid(),
      reviewed_at = now(),
      rejection_reason = left(btrim(p_reason), 300)
    where id = p_spot_id;
  else
    raise exception 'decision must be approved or rejected' using errcode = '22023';
  end if;

  perform private.explore_audit('explore_spot_' || p_decision::text, 'spots', p_spot_id,
                                jsonb_build_object('reason', p_reason, 'verified', p_verified));
end;
$fn$;
revoke all on function public.explore_moderate_spot(uuid, public.moderation_status, text, boolean, text) from public, anon;
grant execute on function public.explore_moderate_spot(uuid, public.moderation_status, text, boolean, text) to authenticated;

-- Approve (copy onto the live spot) or reject a pending revision.
create or replace function public.explore_moderate_revision(
  p_revision_id uuid,
  p_decision public.moderation_status,
  p_reason text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  rev public.spot_revisions%rowtype;
begin
  if not private.explore_is_staff() then
    raise exception 'Explore moderators only' using errcode = '42501';
  end if;

  select * into rev from public.spot_revisions where id = p_revision_id and status = 'pending' for update;
  if not found then
    raise exception 'pending revision not found' using errcode = 'P0002';
  end if;
  if rev.owner_id = auth.uid() then
    raise exception 'you cannot moderate your own revision' using errcode = '42501';
  end if;

  if p_decision = 'approved' then
    update public.spots set
      name = rev.name,
      category = rev.category,
      description = rev.description,
      maps_url = rev.maps_url,
      reviewed_by = auth.uid(),
      reviewed_at = now()
    where id = rev.spot_id;
    update public.spot_revisions set status = 'approved', reviewed_by = auth.uid(), reviewed_at = now()
    where id = p_revision_id;
  elsif p_decision = 'rejected' then
    if coalesce(btrim(p_reason), '') = '' then
      raise exception 'a reason is required to reject' using errcode = '22023';
    end if;
    update public.spot_revisions set status = 'rejected', reviewed_by = auth.uid(), reviewed_at = now(),
      rejection_reason = left(btrim(p_reason), 300)
    where id = p_revision_id;
  else
    raise exception 'decision must be approved or rejected' using errcode = '22023';
  end if;

  perform private.explore_audit('explore_revision_' || p_decision::text, 'spot_revisions', p_revision_id,
                                jsonb_build_object('spot_id', rev.spot_id, 'reason', p_reason));
end;
$fn$;
revoke all on function public.explore_moderate_revision(uuid, public.moderation_status, text) from public, anon;
grant execute on function public.explore_moderate_revision(uuid, public.moderation_status, text) to authenticated;

create or replace function public.explore_moderate_review(
  p_review_id uuid,
  p_decision public.moderation_status,
  p_reason text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  rev public.spot_reviews%rowtype;
begin
  if not private.explore_is_staff() then
    raise exception 'Explore moderators only' using errcode = '42501';
  end if;
  select * into rev from public.spot_reviews where id = p_review_id for update;
  if not found then
    raise exception 'review not found' using errcode = 'P0002';
  end if;
  if rev.owner_id = auth.uid() then
    raise exception 'you cannot moderate your own review' using errcode = '42501';
  end if;
  if p_decision not in ('approved', 'rejected') then
    raise exception 'decision must be approved or rejected' using errcode = '22023';
  end if;
  if p_decision = 'rejected' and coalesce(btrim(p_reason), '') = '' then
    raise exception 'a reason is required to reject' using errcode = '22023';
  end if;
  update public.spot_reviews set status = p_decision, reviewed_by = auth.uid(), reviewed_at = now(),
    rejection_reason = case when p_decision = 'rejected' then left(btrim(p_reason), 300) end
  where id = p_review_id;
  perform private.explore_audit('explore_review_' || p_decision::text, 'spot_reviews', p_review_id,
                                jsonb_build_object('reason', p_reason));
end;
$fn$;
revoke all on function public.explore_moderate_review(uuid, public.moderation_status, text) from public, anon;
grant execute on function public.explore_moderate_review(uuid, public.moderation_status, text) to authenticated;

-- Volunteer CSV import (already parsed and validated by the admin page).
-- Rows go in as pending with source = 'volunteer_import' and the importer as
-- owner, so the four-eyes rule makes a different moderator approve them.
create or replace function public.explore_import_spots(p_rows jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  item jsonb;
  inserted integer := 0;
begin
  if not private.explore_is_staff() then
    raise exception 'Explore moderators only' using errcode = '42501';
  end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then
    raise exception 'rows must be a non-empty array' using errcode = '22023';
  end if;
  if jsonb_array_length(p_rows) > 200 then
    raise exception 'import at most 200 rows at a time' using errcode = '22023';
  end if;

  for item in select value from jsonb_array_elements(p_rows) loop
    insert into public.spots (name, category, description, maps_url, address, source, owner_id)
    values (
      item->>'name',
      (item->>'category')::public.spot_category,
      item->>'description',
      (item->>'maps_url')::public.google_maps_url,
      nullif(btrim(item->>'address'), ''),
      'volunteer_import',
      auth.uid()
    );
    inserted := inserted + 1;
  end loop;

  perform private.explore_audit('explore_import', 'spots', null, jsonb_build_object('rows', inserted));
  return inserted;
end;
$fn$;
revoke all on function public.explore_import_spots(jsonb) from public, anon;
grant execute on function public.explore_import_spots(jsonb) to authenticated;

-- Rate limiting for the server API (service role only).
create or replace function private.explore_rate_hit(p_bucket text, p_limit integer, p_window_seconds integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  win timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  current_hits integer;
begin
  if p_bucket is null or char_length(p_bucket) > 200 or p_limit < 1 or p_window_seconds < 1 then
    raise exception 'invalid rate-limit arguments' using errcode = '22023';
  end if;

  delete from private.explore_rate_limits where window_start < now() - interval '2 days';

  insert into private.explore_rate_limits as l (bucket, window_start, hits)
  values (p_bucket, win, 1)
  on conflict (bucket, window_start) do update set hits = l.hits + 1
  returning hits into current_hits;

  return current_hits <= p_limit;
end;
$fn$;
revoke all on function private.explore_rate_hit(text, integer, integer) from public, anon, authenticated;
grant usage on schema private to service_role;
grant execute on function private.explore_rate_hit(text, integer, integer) to service_role;
