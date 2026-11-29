-- Department coordinators, Samskara moderation and student attendance.
--
-- 1. Academic Helpdesk: department information that only the coordinator
--    assigned to that department (or an admin) can create or edit.
-- 2. Samskara: student photo/video submissions that stay hidden until a
--    Samskara moderator approves them, plus moderator-only event management.
-- 3. Attendance: courses, enrolments, class sessions and per-student marks.
--    Students read only their own marks; admins and the department's
--    coordinators record them.
--
-- Role model. Production's user_roles has a plain `role text` column; the
-- repo's 0001 uses role_id -> public.roles. public.has_app_role() reads
-- whichever exists, like is_support_staff() in 0013/0015.
--   * admin            = user_roles role 'admin' or 'super_admin'
--   * dept coordinator = a row in public.academic_department_coordinators
--                        (assigned by an admin, per department)
--   * Samskara moderator = a row in public.samskara_moderators, or user_roles
--                        role 'samskara_moderator', or an admin
-- A generic 'coordinator' or 'moderator' role alone does NOT grant these
-- powers: assignments are explicit, so a coordinator of one department can
-- never edit another.
--
-- Every rule below is enforced by row level security and storage policies,
-- not only by the app. Safe to run more than once. Does not depend on
-- 0013-0016 having been applied.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- 0. Role helpers
-- ---------------------------------------------------------------------------

create or replace function public.has_app_role(p_roles text[])
returns boolean
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
  result boolean := false;
begin
  if auth.uid() is null or to_regclass('public.user_roles') is null then
    return false;
  end if;

  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'user_roles' and column_name = 'role') then
    execute $q$
      select exists (select 1 from public.user_roles ur
                     where ur.user_id = auth.uid() and ur.role::text = any($1))
    $q$ into result using p_roles;
  end if;

  if not coalesce(result, false)
     and to_regclass('public.roles') is not null
     and exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'user_roles' and column_name = 'role_id') then
    execute $q$
      select exists (select 1 from public.user_roles ur
                     join public.roles r on r.id = ur.role_id
                     where ur.user_id = auth.uid() and r.name::text = any($1))
    $q$ into result using p_roles;
  end if;

  return coalesce(result, false);
end;
$fn$;

create or replace function public.is_app_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select public.has_app_role(array['admin','super_admin']);
$fn$;

revoke all on function public.has_app_role(text[]) from public;
revoke all on function public.is_app_admin() from public;
grant execute on function public.has_app_role(text[]) to authenticated;
grant execute on function public.is_app_admin() to anon, authenticated;

-- Looks up an account by the email it signed up with. Internal helper.
create or replace function public.app_user_id_by_email(p_email text)
returns uuid
language sql
stable
security definer
set search_path = public, auth, pg_temp
as $fn$
  select id from auth.users where lower(email) = lower(trim(p_email)) limit 1;
$fn$;
revoke all on function public.app_user_id_by_email(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 1. Academic Helpdesk: department coordinators and department information
-- ---------------------------------------------------------------------------
-- department_key is the department id from lib/cusat-catalog.ts
-- (e.g. 'computer-science'), so this works whatever type departments.id has.

create table if not exists public.academic_department_coordinators (
  department_key text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  email text,
  assigned_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (department_key, user_id),
  constraint academic_department_coordinators_key_format check (department_key ~ '^[a-z0-9][a-z0-9-]{1,79}$')
);
create index if not exists academic_department_coordinators_user_idx on public.academic_department_coordinators(user_id);

create table if not exists public.academic_department_info (
  department_key text primary key,
  department_name text not null,
  coordinator_name text,
  designation text,
  contact_email text,
  phone text,
  office text,
  office_hours text,
  webpage text,
  guidance text,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint academic_department_info_key_format check (department_key ~ '^[a-z0-9][a-z0-9-]{1,79}$'),
  constraint academic_department_info_lengths check (
    char_length(department_name) between 2 and 200
    and coalesce(char_length(coordinator_name), 0) <= 120
    and coalesce(char_length(designation), 0) <= 120
    and coalesce(char_length(contact_email), 0) <= 200
    and coalesce(char_length(phone), 0) <= 60
    and coalesce(char_length(office), 0) <= 200
    and coalesce(char_length(office_hours), 0) <= 200
    and coalesce(char_length(webpage), 0) <= 300
    and coalesce(char_length(guidance), 0) <= 4000
  ),
  constraint academic_department_info_email check (contact_email is null or contact_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  constraint academic_department_info_webpage check (webpage is null or webpage ~* '^https?://')
);

create or replace function public.is_department_coordinator(p_department_key text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select auth.uid() is not null and exists (
    select 1 from public.academic_department_coordinators c
    where c.user_id = auth.uid() and c.department_key = p_department_key
  );
$fn$;

create or replace function public.can_edit_department(p_department_key text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select public.is_app_admin() or public.is_department_coordinator(p_department_key);
$fn$;

revoke all on function public.is_department_coordinator(text) from public;
revoke all on function public.can_edit_department(text) from public;
grant execute on function public.is_department_coordinator(text) to anon, authenticated;
grant execute on function public.can_edit_department(text) to anon, authenticated;

-- Stamps who edited and when; the department key never changes.
create or replace function public.academic_department_info_stamp()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $fn$
begin
  if tg_op = 'UPDATE' and new.department_key is distinct from old.department_key then
    raise exception 'The department of an entry cannot be changed' using errcode = '42501';
  end if;
  new.updated_by := coalesce(auth.uid(), new.updated_by);
  new.updated_at := now();
  if tg_op = 'INSERT' then
    new.created_at := now();
  else
    new.created_at := old.created_at;
  end if;
  return new;
end;
$fn$;

drop trigger if exists academic_department_info_stamp on public.academic_department_info;
create trigger academic_department_info_stamp
  before insert or update on public.academic_department_info
  for each row execute function public.academic_department_info_stamp();

alter table public.academic_department_coordinators enable row level security;
alter table public.academic_department_info enable row level security;

drop policy if exists "Coordinators see their own assignments" on public.academic_department_coordinators;
create policy "Coordinators see their own assignments"
  on public.academic_department_coordinators for select to authenticated
  using ((select auth.uid()) = user_id or (select public.is_app_admin()));
-- No insert/update/delete policies: admins assign through the functions below.

drop policy if exists "Department information is public" on public.academic_department_info;
create policy "Department information is public"
  on public.academic_department_info for select to anon, authenticated
  using (true);

drop policy if exists "Assigned coordinators add their department" on public.academic_department_info;
create policy "Assigned coordinators add their department"
  on public.academic_department_info for insert to authenticated
  with check ((select public.can_edit_department(department_key)));

drop policy if exists "Assigned coordinators edit their department" on public.academic_department_info;
create policy "Assigned coordinators edit their department"
  on public.academic_department_info for update to authenticated
  using ((select public.can_edit_department(department_key)))
  with check ((select public.can_edit_department(department_key)));

drop policy if exists "Admins delete department information" on public.academic_department_info;
create policy "Admins delete department information"
  on public.academic_department_info for delete to authenticated
  using ((select public.is_app_admin()));

grant select on public.academic_department_info to anon, authenticated;
grant insert, update, delete on public.academic_department_info to authenticated;
grant select on public.academic_department_coordinators to authenticated;

create or replace function public.academic_assign_coordinator(p_department_key text, p_email text)
returns public.academic_department_coordinators
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_user uuid;
  v_row public.academic_department_coordinators;
begin
  if not public.is_app_admin() then
    raise exception 'Only admins can assign department coordinators' using errcode = '42501';
  end if;
  if p_department_key is null or p_department_key !~ '^[a-z0-9][a-z0-9-]{1,79}$' then
    raise exception 'Choose a department' using errcode = '22023';
  end if;
  v_user := public.app_user_id_by_email(p_email);
  if v_user is null then
    raise exception 'No account uses that email. Ask the coordinator to sign up first.' using errcode = 'P0002';
  end if;
  insert into public.academic_department_coordinators (department_key, user_id, email, assigned_by)
  values (p_department_key, v_user, lower(trim(p_email)), auth.uid())
  on conflict (department_key, user_id) do update set email = excluded.email
  returning * into v_row;
  return v_row;
end;
$fn$;

create or replace function public.academic_remove_coordinator(p_department_key text, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
begin
  if not public.is_app_admin() then
    raise exception 'Only admins can remove department coordinators' using errcode = '42501';
  end if;
  delete from public.academic_department_coordinators
  where department_key = p_department_key and user_id = p_user_id;
end;
$fn$;

revoke all on function public.academic_assign_coordinator(text, text) from public;
revoke all on function public.academic_remove_coordinator(text, uuid) from public;
grant execute on function public.academic_assign_coordinator(text, text) to authenticated;
grant execute on function public.academic_remove_coordinator(text, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Samskara moderators
-- ---------------------------------------------------------------------------

create table if not exists public.samskara_moderators (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text,
  added_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.samskara_moderators enable row level security;

create or replace function public.is_samskara_moderator()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select auth.uid() is not null and (
    exists (select 1 from public.samskara_moderators m where m.user_id = auth.uid())
    or public.has_app_role(array['samskara_moderator','admin','super_admin'])
  );
$fn$;
revoke all on function public.is_samskara_moderator() from public;
grant execute on function public.is_samskara_moderator() to anon, authenticated;

drop policy if exists "Moderators see the moderator list" on public.samskara_moderators;
create policy "Moderators see the moderator list"
  on public.samskara_moderators for select to authenticated
  using ((select auth.uid()) = user_id or (select public.is_app_admin()));
grant select on public.samskara_moderators to authenticated;

create or replace function public.samskara_add_moderator(p_email text)
returns public.samskara_moderators
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_user uuid;
  v_row public.samskara_moderators;
begin
  if not public.is_app_admin() then
    raise exception 'Only admins can add Samskara moderators' using errcode = '42501';
  end if;
  v_user := public.app_user_id_by_email(p_email);
  if v_user is null then
    raise exception 'No account uses that email. Ask the moderator to sign up first.' using errcode = 'P0002';
  end if;
  insert into public.samskara_moderators (user_id, email, added_by)
  values (v_user, lower(trim(p_email)), auth.uid())
  on conflict (user_id) do update set email = excluded.email
  returning * into v_row;
  return v_row;
end;
$fn$;

create or replace function public.samskara_remove_moderator(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
begin
  if not public.is_app_admin() then
    raise exception 'Only admins can remove Samskara moderators' using errcode = '42501';
  end if;
  delete from public.samskara_moderators where user_id = p_user_id;
end;
$fn$;

revoke all on function public.samskara_add_moderator(text) from public;
revoke all on function public.samskara_remove_moderator(uuid) from public;
grant execute on function public.samskara_add_moderator(text) to authenticated;
grant execute on function public.samskara_remove_moderator(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Samskara media submissions
-- ---------------------------------------------------------------------------

create table if not exists public.samskara_media (
  id uuid primary key default gen_random_uuid(),
  submitted_by uuid not null default auth.uid() references auth.users(id) on delete cascade,
  media_type text not null,
  storage_path text not null unique,
  mime_type text not null,
  size_bytes bigint not null,
  caption text not null,
  alt_text text,
  description text,
  event_name text,
  consent_confirmed boolean not null default false,
  status text not null default 'pending',
  rejection_reason text,
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint samskara_media_type check (media_type in ('image','video')),
  constraint samskara_media_status check (status in ('pending','approved','rejected','removed')),
  constraint samskara_media_mime check (
    (media_type = 'image' and mime_type in ('image/jpeg','image/png','image/webp','image/gif'))
    or (media_type = 'video' and mime_type in ('video/mp4','video/webm','video/quicktime'))
  ),
  constraint samskara_media_size check (
    size_bytes > 0 and (
      (media_type = 'image' and size_bytes <= 10485760)      -- 10 MB
      or (media_type = 'video' and size_bytes <= 52428800)   -- 50 MB
    )
  ),
  constraint samskara_media_path check (storage_path like submitted_by::text || '/%'),
  constraint samskara_media_text check (
    char_length(caption) between 3 and 200
    and coalesce(char_length(alt_text), 0) <= 300
    and coalesce(char_length(description), 0) <= 1000
    and coalesce(char_length(event_name), 0) <= 160
    and coalesce(char_length(rejection_reason), 0) <= 500
  ),
  constraint samskara_media_alt_for_images check (media_type <> 'image' or char_length(coalesce(alt_text, '')) >= 3),
  constraint samskara_media_consent check (consent_confirmed)
);
create index if not exists samskara_media_status_idx on public.samskara_media(status, created_at desc);
create index if not exists samskara_media_submitter_idx on public.samskara_media(submitted_by, created_at desc);

-- New submissions always start pending. Reviews are stamped; submitter,
-- file and type never change after upload.
create or replace function public.samskara_media_guard()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
begin
  if tg_op = 'INSERT' then
    new.status := 'pending';
    new.rejection_reason := null;
    new.reviewed_by := null;
    new.reviewed_at := null;
    new.created_at := now();
    new.updated_at := now();
    return new;
  end if;

  if new.submitted_by is distinct from old.submitted_by
     or new.storage_path is distinct from old.storage_path
     or new.media_type is distinct from old.media_type
     or new.mime_type is distinct from old.mime_type
     or new.size_bytes is distinct from old.size_bytes then
    raise exception 'The uploaded file of a submission cannot be changed' using errcode = '42501';
  end if;
  if new.status is distinct from old.status then
    new.reviewed_by := auth.uid();
    new.reviewed_at := now();
  end if;
  if new.status <> 'rejected' then
    new.rejection_reason := null;
  end if;
  new.updated_at := now();
  return new;
end;
$fn$;

drop trigger if exists samskara_media_guard on public.samskara_media;
create trigger samskara_media_guard
  before insert or update on public.samskara_media
  for each row execute function public.samskara_media_guard();

-- Tells the submitter when their submission is reviewed, where the
-- notifications table exists. Never blocks the review.
create or replace function public.samskara_media_notify()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
begin
  if new.status is distinct from old.status and new.status in ('approved','rejected') and to_regclass('public.notifications') is not null then
    begin
      execute 'insert into public.notifications (user_id, title, body) values ($1, $2, $3)'
      using new.submitted_by,
            case when new.status = 'approved' then 'Your Samskara submission is live' else 'Your Samskara submission was not approved' end,
            case when new.status = 'approved' then format('"%s" now appears in the Samskara gallery.', new.caption)
                 else format('"%s" was not approved.%s', new.caption, coalesce(' Reason: ' || new.rejection_reason, '')) end;
    exception when others then
      null;
    end;
  end if;
  return null;
end;
$fn$;

drop trigger if exists samskara_media_notify on public.samskara_media;
create trigger samskara_media_notify
  after update on public.samskara_media
  for each row execute function public.samskara_media_notify();

alter table public.samskara_media enable row level security;

drop policy if exists "Approved Samskara media is public" on public.samskara_media;
create policy "Approved Samskara media is public"
  on public.samskara_media for select to anon, authenticated
  using (status = 'approved');

drop policy if exists "Submitters see their own Samskara media" on public.samskara_media;
create policy "Submitters see their own Samskara media"
  on public.samskara_media for select to authenticated
  using ((select auth.uid()) = submitted_by);

drop policy if exists "Samskara moderators see all media" on public.samskara_media;
create policy "Samskara moderators see all media"
  on public.samskara_media for select to authenticated
  using ((select public.is_samskara_moderator()));

drop policy if exists "Signed-in users submit Samskara media" on public.samskara_media;
create policy "Signed-in users submit Samskara media"
  on public.samskara_media for insert to authenticated
  with check ((select auth.uid()) = submitted_by and status = 'pending' and reviewed_by is null);

drop policy if exists "Samskara moderators review media" on public.samskara_media;
create policy "Samskara moderators review media"
  on public.samskara_media for update to authenticated
  using ((select public.is_samskara_moderator()))
  with check ((select public.is_samskara_moderator()));

drop policy if exists "Submitters withdraw pending media" on public.samskara_media;
create policy "Submitters withdraw pending media"
  on public.samskara_media for delete to authenticated
  using (((select auth.uid()) = submitted_by and status = 'pending') or (select public.is_samskara_moderator()));

grant select on public.samskara_media to anon, authenticated;
grant insert, update, delete on public.samskara_media to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Samskara events: only Samskara moderators write them
-- ---------------------------------------------------------------------------

create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  starts_at timestamptz not null,
  ends_at timestamptz,
  venue text,
  category text default 'cultural',
  status text not null default 'draft' check (status in ('draft','published','cancelled','completed')),
  registration_url text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.events add column if not exists description text;
alter table public.events add column if not exists ends_at timestamptz;
alter table public.events add column if not exists venue text;
alter table public.events add column if not exists category text default 'cultural';
alter table public.events add column if not exists registration_url text;
alter table public.events add column if not exists created_by uuid;
alter table public.events add column if not exists image_path text;
alter table public.events add column if not exists image_alt text;
alter table public.events add column if not exists updated_at timestamptz not null default now();

-- Camp events belong to Aashraya, everything else to Samskara (matches
-- CAMP_CATEGORIES in lib/content-server.ts).
create or replace function public.is_samskara_event_category(p_category text)
returns boolean
language sql
immutable
as $fn$
  select coalesce(p_category, 'cultural') not in ('blood_donation', 'aashraya');
$fn$;

create or replace function public.events_stamp()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $fn$
begin
  if tg_op = 'INSERT' then
    new.created_by := coalesce(auth.uid(), new.created_by);
  else
    new.created_by := old.created_by;
  end if;
  new.updated_at := now();
  return new;
end;
$fn$;

drop trigger if exists events_stamp on public.events;
create trigger events_stamp
  before insert or update on public.events
  for each row execute function public.events_stamp();

alter table public.events enable row level security;

-- Earlier migrations let any signed-in user insert, update or delete events
-- they created ("Users can manage their own event drafts", 0004), which
-- would let anyone publish a Samskara event. Remove every write policy on
-- events and recreate only the moderator ones. Read policies are kept.
do $do$
declare
  p record;
begin
  for p in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'events' and cmd <> 'SELECT'
  loop
    execute format('drop policy if exists %I on public.events', p.policyname);
  end loop;
end
$do$;

drop policy if exists "Published events are public" on public.events;
create policy "Published events are public"
  on public.events for select to anon, authenticated
  using (status::text = 'published');

drop policy if exists "Samskara moderators read Samskara events" on public.events;
create policy "Samskara moderators read Samskara events"
  on public.events for select to authenticated
  using ((select public.is_samskara_moderator()) and public.is_samskara_event_category(category::text));

drop policy if exists "Samskara moderators create Samskara events" on public.events;
create policy "Samskara moderators create Samskara events"
  on public.events for insert to authenticated
  with check ((select public.is_samskara_moderator()) and public.is_samskara_event_category(category::text));

drop policy if exists "Samskara moderators edit Samskara events" on public.events;
create policy "Samskara moderators edit Samskara events"
  on public.events for update to authenticated
  using ((select public.is_samskara_moderator()) and public.is_samskara_event_category(category::text))
  with check ((select public.is_samskara_moderator()) and public.is_samskara_event_category(category::text));

drop policy if exists "Samskara moderators remove Samskara events" on public.events;
create policy "Samskara moderators remove Samskara events"
  on public.events for delete to authenticated
  using ((select public.is_samskara_moderator()) and public.is_samskara_event_category(category::text));

-- Aashraya keeps managing its own camp events where 0015's helper exists.
do $do$
begin
  if to_regprocedure('public.is_initiative_staff(text)') is not null then
    execute $p$
      create policy "Aashraya staff manage camp events"
        on public.events for all to authenticated
        using ((select public.is_initiative_staff('aashraya')) and not public.is_samskara_event_category(category::text))
        with check ((select public.is_initiative_staff('aashraya')) and not public.is_samskara_event_category(category::text))
    $p$;
  end if;
end
$do$;

grant select on public.events to anon, authenticated;
grant insert, update, delete on public.events to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Storage bucket for Samskara media and event images
-- ---------------------------------------------------------------------------
-- Private bucket. Paths:
--   <user id>/<file>          student submissions
--   events/<user id>/<file>   event images (moderators only)
-- Files are readable by everyone only once their submission is approved or
-- their event is published; the app serves them through signed URLs.

do $do$
begin
  if to_regclass('storage.buckets') is null then
    raise notice 'storage schema not found; bucket step skipped';
    return;
  end if;

  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('samskara-media', 'samskara-media', false, 52428800,
          array['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm','video/quicktime'])
  on conflict (id) do update set public = false,
                                 file_size_limit = excluded.file_size_limit,
                                 allowed_mime_types = excluded.allowed_mime_types;

  drop policy if exists "Samskara submitters upload own media" on storage.objects;
  create policy "Samskara submitters upload own media" on storage.objects for insert to authenticated
    with check (bucket_id = 'samskara-media'
                and ((storage.foldername(name))[1] = (select auth.uid())::text
                     or ((storage.foldername(name))[1] = 'events'
                         and (storage.foldername(name))[2] = (select auth.uid())::text
                         and (select public.is_samskara_moderator()))));

  drop policy if exists "Samskara submitters read own media" on storage.objects;
  create policy "Samskara submitters read own media" on storage.objects for select to authenticated
    using (bucket_id = 'samskara-media'
           and ((storage.foldername(name))[1] = (select auth.uid())::text or (select public.is_samskara_moderator())));

  drop policy if exists "Approved Samskara media files are readable" on storage.objects;
  create policy "Approved Samskara media files are readable" on storage.objects for select to anon, authenticated
    using (bucket_id = 'samskara-media'
           and (exists (select 1 from public.samskara_media m where m.storage_path = name and m.status = 'approved')
                or exists (select 1 from public.events e where e.image_path = name and e.status::text = 'published')));

  drop policy if exists "Samskara media owners and moderators delete files" on storage.objects;
  create policy "Samskara media owners and moderators delete files" on storage.objects for delete to authenticated
    using (bucket_id = 'samskara-media'
           and ((storage.foldername(name))[1] = (select auth.uid())::text or (select public.is_samskara_moderator())));
end
$do$;

-- ---------------------------------------------------------------------------
-- 6. Attendance
-- ---------------------------------------------------------------------------

create table if not exists public.attendance_courses (
  id uuid primary key default gen_random_uuid(),
  department_key text not null,
  code text,
  title text not null,
  term text,
  semester int,
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  constraint attendance_courses_key_format check (department_key ~ '^[a-z0-9][a-z0-9-]{1,79}$'),
  constraint attendance_courses_text check (
    char_length(title) between 2 and 200
    and coalesce(char_length(code), 0) <= 40
    and coalesce(char_length(term), 0) <= 80
  ),
  constraint attendance_courses_semester check (semester is null or semester between 1 and 12)
);
create index if not exists attendance_courses_department_idx on public.attendance_courses(department_key);

create table if not exists public.attendance_enrollments (
  course_id uuid not null references public.attendance_courses(id) on delete cascade,
  student_id uuid not null references auth.users(id) on delete cascade,
  student_email text,
  student_name text,
  roll_number text,
  added_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (course_id, student_id)
);
create index if not exists attendance_enrollments_student_idx on public.attendance_enrollments(student_id);

create table if not exists public.attendance_sessions (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.attendance_courses(id) on delete cascade,
  held_on date not null,
  period_label text not null default '',
  topic text,
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  constraint attendance_sessions_text check (char_length(period_label) <= 40 and coalesce(char_length(topic), 0) <= 200),
  constraint attendance_sessions_unique unique (course_id, held_on, period_label)
);
create index if not exists attendance_sessions_course_date_idx on public.attendance_sessions(course_id, held_on);

create table if not exists public.attendance_records (
  session_id uuid not null references public.attendance_sessions(id) on delete cascade,
  student_id uuid not null references auth.users(id) on delete cascade,
  status text not null,
  note text,
  marked_by uuid references auth.users(id) on delete set null default auth.uid(),
  marked_at timestamptz not null default now(),
  primary key (session_id, student_id),
  constraint attendance_records_status check (status in ('present','absent','leave')),
  constraint attendance_records_note check (coalesce(char_length(note), 0) <= 200)
);
create index if not exists attendance_records_student_idx on public.attendance_records(student_id);

create or replace function public.can_manage_attendance_course(p_course_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select auth.uid() is not null and (
    public.is_app_admin()
    or exists (select 1 from public.attendance_courses c
               join public.academic_department_coordinators dc on dc.department_key = c.department_key
               where c.id = p_course_id and dc.user_id = auth.uid())
  );
$fn$;

create or replace function public.is_enrolled_in_course(p_course_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select auth.uid() is not null and exists (
    select 1 from public.attendance_enrollments e where e.course_id = p_course_id and e.student_id = auth.uid()
  );
$fn$;

create or replace function public.attendance_session_course(p_session_id uuid)
returns uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select course_id from public.attendance_sessions where id = p_session_id;
$fn$;

revoke all on function public.can_manage_attendance_course(uuid) from public;
revoke all on function public.is_enrolled_in_course(uuid) from public;
revoke all on function public.attendance_session_course(uuid) from public;
grant execute on function public.can_manage_attendance_course(uuid) to authenticated;
grant execute on function public.is_enrolled_in_course(uuid) to authenticated;
grant execute on function public.attendance_session_course(uuid) to authenticated;

-- Only enrolled students can be marked, and marks record who set them.
create or replace function public.attendance_records_guard()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
begin
  if not exists (
    select 1 from public.attendance_sessions s
    join public.attendance_enrollments e on e.course_id = s.course_id
    where s.id = new.session_id and e.student_id = new.student_id
  ) then
    raise exception 'That student is not enrolled in this course' using errcode = '23514';
  end if;
  if tg_op = 'UPDATE' and (new.session_id is distinct from old.session_id or new.student_id is distinct from old.student_id) then
    raise exception 'Change the status instead of moving a record' using errcode = '42501';
  end if;
  new.marked_by := coalesce(auth.uid(), new.marked_by);
  new.marked_at := now();
  return new;
end;
$fn$;

drop trigger if exists attendance_records_guard on public.attendance_records;
create trigger attendance_records_guard
  before insert or update on public.attendance_records
  for each row execute function public.attendance_records_guard();

alter table public.attendance_courses enable row level security;
alter table public.attendance_enrollments enable row level security;
alter table public.attendance_sessions enable row level security;
alter table public.attendance_records enable row level security;

-- Courses
drop policy if exists "Students and staff read attendance courses" on public.attendance_courses;
create policy "Students and staff read attendance courses"
  on public.attendance_courses for select to authenticated
  using ((select public.is_app_admin()) or public.is_department_coordinator(department_key) or public.is_enrolled_in_course(id));

drop policy if exists "Department staff create attendance courses" on public.attendance_courses;
create policy "Department staff create attendance courses"
  on public.attendance_courses for insert to authenticated
  with check ((select public.is_app_admin()) or public.is_department_coordinator(department_key));

drop policy if exists "Department staff edit attendance courses" on public.attendance_courses;
create policy "Department staff edit attendance courses"
  on public.attendance_courses for update to authenticated
  using ((select public.is_app_admin()) or public.is_department_coordinator(department_key))
  with check ((select public.is_app_admin()) or public.is_department_coordinator(department_key));

drop policy if exists "Department staff delete attendance courses" on public.attendance_courses;
create policy "Department staff delete attendance courses"
  on public.attendance_courses for delete to authenticated
  using ((select public.is_app_admin()) or public.is_department_coordinator(department_key));

-- Enrolments (added through attendance_enroll_student, which looks up the account)
drop policy if exists "Students see own enrolments, staff see the roster" on public.attendance_enrollments;
create policy "Students see own enrolments, staff see the roster"
  on public.attendance_enrollments for select to authenticated
  using ((select auth.uid()) = student_id or public.can_manage_attendance_course(course_id));

drop policy if exists "Course staff remove enrolments" on public.attendance_enrollments;
create policy "Course staff remove enrolments"
  on public.attendance_enrollments for delete to authenticated
  using (public.can_manage_attendance_course(course_id));

-- Sessions
drop policy if exists "Enrolled students and staff read sessions" on public.attendance_sessions;
create policy "Enrolled students and staff read sessions"
  on public.attendance_sessions for select to authenticated
  using (public.can_manage_attendance_course(course_id) or public.is_enrolled_in_course(course_id));

drop policy if exists "Course staff create sessions" on public.attendance_sessions;
create policy "Course staff create sessions"
  on public.attendance_sessions for insert to authenticated
  with check (public.can_manage_attendance_course(course_id));

drop policy if exists "Course staff edit sessions" on public.attendance_sessions;
create policy "Course staff edit sessions"
  on public.attendance_sessions for update to authenticated
  using (public.can_manage_attendance_course(course_id))
  with check (public.can_manage_attendance_course(course_id));

drop policy if exists "Course staff delete sessions" on public.attendance_sessions;
create policy "Course staff delete sessions"
  on public.attendance_sessions for delete to authenticated
  using (public.can_manage_attendance_course(course_id));

-- Records
drop policy if exists "Students read their own attendance" on public.attendance_records;
create policy "Students read their own attendance"
  on public.attendance_records for select to authenticated
  using ((select auth.uid()) = student_id or public.can_manage_attendance_course(public.attendance_session_course(session_id)));

drop policy if exists "Course staff mark attendance" on public.attendance_records;
create policy "Course staff mark attendance"
  on public.attendance_records for insert to authenticated
  with check (public.can_manage_attendance_course(public.attendance_session_course(session_id)));

drop policy if exists "Course staff correct attendance" on public.attendance_records;
create policy "Course staff correct attendance"
  on public.attendance_records for update to authenticated
  using (public.can_manage_attendance_course(public.attendance_session_course(session_id)))
  with check (public.can_manage_attendance_course(public.attendance_session_course(session_id)));

drop policy if exists "Course staff delete attendance" on public.attendance_records;
create policy "Course staff delete attendance"
  on public.attendance_records for delete to authenticated
  using (public.can_manage_attendance_course(public.attendance_session_course(session_id)));

grant select, insert, update, delete on public.attendance_courses to authenticated;
grant select, delete on public.attendance_enrollments to authenticated;
grant select, insert, update, delete on public.attendance_sessions to authenticated;
grant select, insert, update, delete on public.attendance_records to authenticated;

-- Enrol a student by the email they signed up with, or by roll number where
-- profiles.roll_number_normalized exists (0011).
create or replace function public.attendance_enroll_student(p_course_id uuid, p_identifier text)
returns public.attendance_enrollments
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_user uuid;
  v_email text;
  v_name text;
  v_roll text;
  v_row public.attendance_enrollments;
begin
  if not public.can_manage_attendance_course(p_course_id) then
    raise exception 'Only this department''s coordinators or an admin can enrol students' using errcode = '42501';
  end if;
  if coalesce(trim(p_identifier), '') = '' then
    raise exception 'Enter the student''s email or roll number' using errcode = '22023';
  end if;

  if position('@' in p_identifier) > 0 then
    v_user := public.app_user_id_by_email(p_identifier);
  elsif exists (select 1 from information_schema.columns
                where table_schema = 'public' and table_name = 'profiles' and column_name = 'roll_number_normalized') then
    execute $q$
      select id from public.profiles
      where roll_number_normalized = upper(regexp_replace($1, '[^A-Za-z0-9]', '', 'g')) limit 1
    $q$ into v_user using p_identifier;
  end if;

  if v_user is null then
    raise exception 'No student account matches that email or roll number. Ask the student to sign up first.' using errcode = 'P0002';
  end if;

  select email into v_email from auth.users where id = v_user;
  if to_regclass('public.profiles') is not null then
    begin
      execute 'select full_name from public.profiles where id = $1' into v_name using v_user;
    exception when others then v_name := null;
    end;
    begin
      execute 'select roll_number from public.profiles where id = $1' into v_roll using v_user;
    exception when others then v_roll := null;
    end;
  end if;

  insert into public.attendance_enrollments (course_id, student_id, student_email, student_name, roll_number, added_by)
  values (p_course_id, v_user, v_email, v_name, v_roll, auth.uid())
  on conflict (course_id, student_id) do update
    set student_email = excluded.student_email, student_name = excluded.student_name, roll_number = excluded.roll_number
  returning * into v_row;
  return v_row;
end;
$fn$;
revoke all on function public.attendance_enroll_student(uuid, text) from public;
grant execute on function public.attendance_enroll_student(uuid, text) to authenticated;

-- Live updates for the student dashboard (Supabase Realtime respects RLS).
do $do$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'attendance_records') then
    execute 'alter publication supabase_realtime add table public.attendance_records';
  end if;
exception when others then
  raise notice 'Realtime publication not updated: %', sqlerrm;
end
$do$;

notify pgrst, 'reload schema';
