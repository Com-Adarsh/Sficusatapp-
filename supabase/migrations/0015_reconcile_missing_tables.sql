-- 0015: create every table the app uses that production may be missing.
--
-- Why: production was set up by hand, not from 0001-0010. It has
-- public.user_roles(user_id, role text, created_at) and no public.roles table,
-- so 0002, 0005, 0006, 0007, 0009 and 0010 cannot be run as written.
--
-- This script is safe to run on production and on a database built from
-- 0001-0014, and safe to run more than once:
--   * tables use CREATE TABLE IF NOT EXISTS
--   * columns the app reads or writes are added with ADD COLUMN IF NOT EXISTS
--     (nullable, so existing rows are never rejected)
--   * policies are dropped by name and re-created
--   * steps that could clash with hand-made objects (unique indexes, check
--     constraints) run inside guarded blocks that only raise a NOTICE
-- Nothing is dropped except this script's own policies and one constraint it
-- re-creates itself.
--
-- Covers: departments, programmes, courses, resources (missing columns),
-- donors, blood_requests, blood_request_responses, accessibility_profiles,
-- scribe_requests, scribe_volunteers, scribe_assignments, scribe_certificates,
-- scribe_certificate_public, notifications, faqs, grievances,
-- grievance_updates, issues, issue_votes, interventions.
--
-- Not covered (already applied): 0004 content tables, 0011 roll numbers,
-- 0012, 0013 helpdesk + CBT, 0014.
--
-- Note: the app's blood donor table is public.donors. "blood_donors",
-- "blood_matches" and "donor_responses" only exist in the retired backend/
-- experiment, which the app never calls.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- 1. Role helpers that work with either role model
-- ---------------------------------------------------------------------------

-- Same body as 0013. Re-created here so this script also works on its own.
create or replace function public.is_support_staff()
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $fn$
declare
  result boolean := false;
begin
  if auth.uid() is null then
    return false;
  end if;

  if to_regclass('public.roles') is not null
     and exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'user_roles' and column_name = 'role_id') then
    execute $q$
      select exists (
        select 1 from public.user_roles ur
        join public.roles r on r.id = ur.role_id
        where ur.user_id = auth.uid() and r.name in ('moderator','super_admin')
      )$q$ into result;
  elsif exists (select 1 from information_schema.columns
                where table_schema = 'public' and table_name = 'user_roles' and column_name = 'role') then
    execute $q$
      select exists (
        select 1 from public.user_roles ur
        where ur.user_id = auth.uid() and ur.role::text in ('moderator','super_admin','admin')
      )$q$ into result;
  end if;

  return coalesce(result, false);
end;
$fn$;

revoke all on function public.is_support_staff() from public;
grant execute on function public.is_support_staff() to authenticated;

-- Support staff, or a coordinator for the given initiative.
-- A coordinator row with no initiative (or no initiative column) counts for
-- every initiative, matching lib/auth/viewer.ts.
create or replace function public.is_initiative_staff(p_initiative text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $fn$
declare
  result boolean := false;
  has_initiative boolean;
begin
  if auth.uid() is null then
    return false;
  end if;

  if public.is_support_staff() then
    return true;
  end if;

  has_initiative := exists (select 1 from information_schema.columns
                            where table_schema = 'public' and table_name = 'user_roles' and column_name = 'initiative');

  if to_regclass('public.roles') is not null
     and exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'user_roles' and column_name = 'role_id') then
    execute format($q$
      select exists (
        select 1 from public.user_roles ur
        join public.roles r on r.id = ur.role_id
        where ur.user_id = auth.uid()
          and r.name in ('initiative_coordinator','coordinator')
          %s
      )$q$, case when has_initiative then 'and (ur.initiative is null or ur.initiative = $1)' else '' end)
      into result using p_initiative;
  elsif exists (select 1 from information_schema.columns
                where table_schema = 'public' and table_name = 'user_roles' and column_name = 'role') then
    execute format($q$
      select exists (
        select 1 from public.user_roles ur
        where ur.user_id = auth.uid()
          and ur.role::text in ('initiative_coordinator','coordinator')
          %s
      )$q$, case when has_initiative then 'and (ur.initiative::text is null or ur.initiative::text = $1)' else '' end)
      into result using p_initiative;
  end if;

  return coalesce(result, false);
end;
$fn$;

revoke all on function public.is_initiative_staff(text) from public;
grant execute on function public.is_initiative_staff(text) to authenticated;

-- Production's hand-made tables do not always use uuid ids (programmes.id is
-- text there). Child tables take the id type of their parent, and foreign
-- keys are added afterwards only where the types match.
create or replace function pg_temp.id_type(p_table text)
returns text
language sql
stable
as $fn$
  select coalesce(
    (select format_type(a.atttypid, a.atttypmod)
     from pg_attribute a
     where a.attrelid = to_regclass(p_table) and a.attname = 'id' and not a.attisdropped),
    'uuid')
$fn$;

create or replace function pg_temp.add_fk(p_table text, p_name text, p_column text, p_ref text, p_on_delete text)
returns void
language plpgsql
as $fn$
begin
  if exists (select 1 from pg_constraint where conname = p_name and conrelid = to_regclass(p_table)) then
    return;
  end if;
  execute format('alter table %s add constraint %I foreign key (%I) references %s(id) %s',
                 p_table, p_name, p_column, p_ref, coalesce(p_on_delete, ''));
exception when others then
  raise notice 'foreign key % skipped: %', p_name, sqlerrm;
end
$fn$;

-- ---------------------------------------------------------------------------
-- 2. Academic lookup tables (0001)
-- ---------------------------------------------------------------------------

create table if not exists public.departments (
  id uuid primary key default gen_random_uuid(),
  name text unique not null,
  code text unique,
  created_at timestamptz not null default now()
);

do $do$
begin
  execute format('
create table if not exists public.programmes (
  id uuid primary key default gen_random_uuid(),
  department_id %s,
  name text not null,
  code text,
  scheme_year text,
  created_at timestamptz not null default now()
)
  ', pg_temp.id_type('public.departments'));
end
$do$;

do $do$
begin
  execute format('
create table if not exists public.courses (
  id uuid primary key default gen_random_uuid(),
  programme_id %s,
  semester int,
  code text,
  title text not null,
  created_at timestamptz not null default now()
)
  ', pg_temp.id_type('public.programmes'));
end
$do$;

-- ---------------------------------------------------------------------------
-- 3. Aashraya blood donation (0002)
-- ---------------------------------------------------------------------------

create table if not exists public.donors (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  blood_group text not null check (blood_group in ('A+','A-','B+','B-','AB+','AB-','O+','O-')),
  last_donation_date date,
  next_eligible_date date,
  availability text not null default 'available' check (availability in ('available','temporarily_unavailable')),
  area text,
  contact_preference text not null default 'reveal_after_accept' check (contact_preference in ('reveal_after_accept','coordinator_only')),
  recognition_opt_in boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.donors
  add column if not exists user_id uuid,
  add column if not exists blood_group text,
  add column if not exists last_donation_date date,
  add column if not exists next_eligible_date date,
  add column if not exists availability text default 'available',
  add column if not exists area text,
  add column if not exists contact_preference text default 'reveal_after_accept',
  add column if not exists recognition_opt_in boolean default false,
  add column if not exists created_at timestamptz default now(),
  add column if not exists updated_at timestamptz default now();

create table if not exists public.blood_requests (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references auth.users(id) on delete cascade,
  blood_group text not null check (blood_group in ('A+','A-','B+','B-','AB+','AB-','O+','O-')),
  units int not null check (units > 0),
  hospital text not null,
  district text not null,
  urgency text not null default 'routine' check (urgency in ('routine','urgent','emergency')),
  needed_by timestamptz not null,
  additional_info text,
  status text not null default 'open' check (status in ('open','matched','fulfilled','expired')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.blood_requests
  add column if not exists requester_id uuid,
  add column if not exists blood_group text,
  add column if not exists units int,
  add column if not exists hospital text,
  add column if not exists district text,
  add column if not exists urgency text default 'routine',
  add column if not exists needed_by timestamptz,
  add column if not exists additional_info text,
  add column if not exists status text default 'open',
  add column if not exists created_at timestamptz default now(),
  add column if not exists updated_at timestamptz default now();

do $do$
begin
  execute format('
create table if not exists public.blood_request_responses (
  id uuid primary key default gen_random_uuid(),
  request_id %s not null,
  donor_id %s not null,
  response text not null check (response in (''yes'',''no'')),
  responded_at timestamptz not null default now(),
  unique(request_id, donor_id)
)
  ', pg_temp.id_type('public.blood_requests'), pg_temp.id_type('public.donors'));
end
$do$;

-- ---------------------------------------------------------------------------
-- 4. Sahayi scribe cell (0002, 0007, 0009, 0010)
-- ---------------------------------------------------------------------------

create table if not exists public.accessibility_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  private_notes text,
  supporting_document_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.scribe_requests (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references auth.users(id) on delete cascade,
  course_or_programme text not null,
  paper_or_subject text not null,
  exam_date date not null,
  exam_time time not null,
  duration text,
  venue text,
  language text,
  special_requirements text,
  status text not null default 'open' check (status in ('open','matching','assigned','completed','cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.scribe_requests
  add column if not exists requester_id uuid,
  add column if not exists course_or_programme text,
  add column if not exists paper_or_subject text,
  add column if not exists exam_date date,
  add column if not exists exam_time time,
  add column if not exists duration text,
  add column if not exists venue text,
  add column if not exists language text,
  add column if not exists special_requirements text,
  add column if not exists status text default 'open',
  add column if not exists created_at timestamptz default now(),
  add column if not exists updated_at timestamptz default now();

create table if not exists public.scribe_volunteers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  department_programme text,
  semester int,
  subjects text,
  languages text,
  availability text,
  status text not null default 'pending' check (status in ('pending','approved','paused','rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.scribe_volunteers
  add column if not exists user_id uuid,
  add column if not exists department_programme text,
  add column if not exists semester int,
  add column if not exists subjects text,
  add column if not exists languages text,
  add column if not exists availability text,
  add column if not exists status text default 'pending',
  add column if not exists created_at timestamptz default now(),
  add column if not exists updated_at timestamptz default now();

do $do$
begin
  execute format('
create table if not exists public.scribe_assignments (
  id uuid primary key default gen_random_uuid(),
  request_id %s not null,
  volunteer_id %s not null,
  coordinator_id uuid references auth.users(id),
  status text not null default ''proposed'',
  requester_confirmed_at timestamptz,
  volunteer_confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(request_id, volunteer_id)
)
  ', pg_temp.id_type('public.scribe_requests'), pg_temp.id_type('public.scribe_volunteers'));
end
$do$;

alter table public.scribe_assignments
  add column if not exists request_id uuid,
  add column if not exists volunteer_id uuid,
  add column if not exists coordinator_id uuid,
  add column if not exists status text default 'proposed',
  add column if not exists requester_confirmed_at timestamptz,
  add column if not exists volunteer_confirmed_at timestamptz,
  add column if not exists created_at timestamptz default now(),
  add column if not exists updated_at timestamptz default now();

-- 0009 status list (includes the dual-confirmation states the app writes).
do $do$
begin
  alter table public.scribe_assignments drop constraint if exists scribe_assignments_status_check;
  alter table public.scribe_assignments add constraint scribe_assignments_status_check
    check (status in ('proposed','volunteer_confirmed','requester_confirmed','confirmed','declined','completed','cancelled'));
exception when others then
  raise notice 'scribe_assignments status check skipped: %', sqlerrm;
end
$do$;

do $do$
begin
  execute format('
create table if not exists public.scribe_certificates (
  id uuid primary key default gen_random_uuid(),
  assignment_id %s not null unique,
  recipient_id uuid not null references auth.users(id) on delete cascade,
  certificate_code text not null unique,
  role_label text not null default ''Sahayi Scribe Volunteer'',
  issued_at timestamptz not null default now()
)
  ', pg_temp.id_type('public.scribe_assignments'));
end
$do$;

create table if not exists public.scribe_certificate_public (
  certificate_code text primary key,
  role_label text not null,
  issued_at timestamptz not null
);

-- 0008/0010: the old verification view exposed too much; 0010 replaced it.
drop view if exists public.scribe_certificate_verification;

-- ---------------------------------------------------------------------------
-- 5. Support: notifications, FAQs, grievances, issues, interventions (0005)
-- ---------------------------------------------------------------------------

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  body text,
  type text not null default 'general',
  read_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.notifications
  add column if not exists user_id uuid,
  add column if not exists title text,
  add column if not exists body text,
  add column if not exists type text default 'general',
  add column if not exists read_at timestamptz,
  add column if not exists created_at timestamptz default now();

create table if not exists public.faqs (
  id uuid primary key default gen_random_uuid(),
  question text not null,
  answer text not null,
  category text not null default 'general',
  status text not null default 'draft' check (status in ('draft','published','archived')),
  created_at timestamptz not null default now()
);

create table if not exists public.grievances (
  id uuid primary key default gen_random_uuid(),
  ticket_code text unique not null,
  requester_id uuid references auth.users(id) on delete set null,
  anonymous boolean not null default false,
  title text not null,
  description text not null,
  category text not null default 'general',
  status text not null default 'submitted' check (status in ('submitted','under_review','actioned','resolved','closed')),
  assigned_to uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.grievances
  add column if not exists ticket_code text,
  add column if not exists requester_id uuid,
  add column if not exists anonymous boolean default false,
  add column if not exists title text,
  add column if not exists description text,
  add column if not exists category text default 'general',
  add column if not exists status text default 'submitted',
  add column if not exists assigned_to uuid,
  add column if not exists created_at timestamptz default now(),
  add column if not exists updated_at timestamptz default now();

do $do$
begin
  execute format('
create table if not exists public.grievance_updates (
  id uuid primary key default gen_random_uuid(),
  grievance_id %s not null,
  status text not null,
  note text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
)
  ', pg_temp.id_type('public.grievances'));
end
$do$;

alter table public.grievance_updates
  add column if not exists grievance_id uuid,
  add column if not exists status text,
  add column if not exists note text,
  add column if not exists created_by uuid,
  add column if not exists created_at timestamptz default now();

create table if not exists public.issues (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null,
  category text not null default 'general',
  status text not null default 'open' check (status in ('open','acknowledged','in_progress','resolved','closed')),
  anonymous boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.issues
  add column if not exists title text,
  add column if not exists description text,
  add column if not exists category text default 'general',
  add column if not exists status text default 'open',
  add column if not exists anonymous boolean default true,
  add column if not exists created_by uuid,
  add column if not exists created_at timestamptz default now();

do $do$
begin
  execute format('
create table if not exists public.issue_votes (
  issue_id %s not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key(issue_id, user_id)
)
  ', pg_temp.id_type('public.issues'));
end
$do$;

do $do$
begin
  execute format('
create table if not exists public.interventions (
  id uuid primary key default gen_random_uuid(),
  issue_id %s,
  action text not null,
  outcome text,
  status text not null default ''planned'' check (status in (''planned'',''in_progress'',''completed'')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
)
  ', pg_temp.id_type('public.issues'));
end
$do$;

alter table public.interventions
  add column if not exists issue_id uuid,
  add column if not exists action text,
  add column if not exists outcome text,
  add column if not exists status text default 'planned',
  add column if not exists created_by uuid,
  add column if not exists created_at timestamptz default now();

-- ---------------------------------------------------------------------------
-- 6. Resources uploads: table columns, policies and a Storage bucket (0002)
-- ---------------------------------------------------------------------------

create table if not exists public.resources (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Production's hand-made table has category/course_code instead of these.
-- lib/resources-server.ts reads either set of names.
alter table public.resources
  add column if not exists resource_type text,
  add column if not exists department_id uuid,
  add column if not exists programme_id uuid,
  add column if not exists semester int,
  add column if not exists scheme_year text,
  add column if not exists file_path text,
  add column if not exists external_url text,
  add column if not exists uploader_id uuid,
  add column if not exists rights_confirmed boolean default false,
  add column if not exists status text default 'pending',
  add column if not exists download_count int default 0,
  add column if not exists category text,
  add column if not exists course_code text,
  add column if not exists subject text,
  add column if not exists department_name text,
  add column if not exists programme_name text;

-- Production's resources.status may be an enum (moderation_status) without
-- the values the app writes. Add them; nothing existing changes. Policies
-- below compare status as text so they work with either an enum or text.
do $do$
declare
  t regtype;
begin
  select a.atttypid::regtype into t
  from pg_attribute a
  where a.attrelid = 'public.resources'::regclass and a.attname = 'status' and not a.attisdropped;
  if t is not null and exists (select 1 from pg_type where oid = t and typtype = 'e') then
    execute format('alter type %s add value if not exists %L', t, 'pending');
    execute format('alter type %s add value if not exists %L', t, 'published');
    execute format('alter type %s add value if not exists %L', t, 'rejected');
  end if;
exception when others then
  raise notice 'resources.status enum values not added: %', sqlerrm;
end
$do$;

alter table public.resources enable row level security;

drop policy if exists "published resources are readable" on public.resources;
create policy "published resources are readable" on public.resources for select to anon, authenticated
  using (status::text = 'published');
drop policy if exists "users can read own resource submissions" on public.resources;
create policy "users can read own resource submissions" on public.resources for select to authenticated
  using ((select auth.uid()) = uploader_id);
drop policy if exists "users can submit resources" on public.resources;
create policy "users can submit resources" on public.resources for insert to authenticated
  with check ((select auth.uid()) = uploader_id and status::text = 'pending' and rights_confirmed = true);
drop policy if exists "users can edit own pending resources" on public.resources;
create policy "users can edit own pending resources" on public.resources for update to authenticated
  using ((select auth.uid()) = uploader_id and status::text = 'pending')
  with check ((select auth.uid()) = uploader_id and status::text = 'pending');
drop policy if exists "Support staff moderate resources" on public.resources;
create policy "Support staff moderate resources" on public.resources for all to authenticated
  using ((select public.is_support_staff())) with check ((select public.is_support_staff()));

grant select on public.resources to anon;
grant select, insert, update on public.resources to authenticated;

-- Private Storage bucket "resources". Files go under <user id>/<file name>.
-- Uploaders and staff can read pending files; everyone can read a file once
-- its resources row is published. 25 MB limit, documents and images only.
-- The bucket stays private even if it already existed.
do $do$
begin
  if to_regclass('storage.buckets') is null then
    raise notice 'storage schema not found; bucket step skipped';
    return;
  end if;

  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('resources', 'resources', false, 26214400,
          array['application/pdf','image/png','image/jpeg','image/webp',
                'application/msword',
                'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
                'application/vnd.ms-powerpoint',
                'application/vnd.openxmlformats-officedocument.presentationml.presentation',
                'application/vnd.ms-excel',
                'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                'text/plain'])
  on conflict (id) do update set allowed_mime_types = excluded.allowed_mime_types,
                                 file_size_limit = excluded.file_size_limit;

  drop policy if exists "Resource uploaders add own files" on storage.objects;
  create policy "Resource uploaders add own files" on storage.objects for insert to authenticated
    with check (bucket_id = 'resources' and (storage.foldername(name))[1] = (select auth.uid())::text);

  drop policy if exists "Resource uploaders read own files" on storage.objects;
  create policy "Resource uploaders read own files" on storage.objects for select to authenticated
    using (bucket_id = 'resources'
           and ((storage.foldername(name))[1] = (select auth.uid())::text or (select public.is_support_staff())));

  drop policy if exists "Published resource files are readable" on storage.objects;
  create policy "Published resource files are readable" on storage.objects for select to anon, authenticated
    using (bucket_id = 'resources'
           and exists (select 1 from public.resources r where r.file_path = name and r.status::text = 'published'));

  drop policy if exists "Resource uploaders delete own files" on storage.objects;
  create policy "Resource uploaders delete own files" on storage.objects for delete to authenticated
    using (bucket_id = 'resources' and (storage.foldername(name))[1] = (select auth.uid())::text);
end
$do$;


-- Foreign keys between app tables (skipped with a NOTICE where types differ).
select pg_temp.add_fk('public.programmes', 'programmes_department_id_fkey', 'department_id', 'public.departments', '');
select pg_temp.add_fk('public.courses', 'courses_programme_id_fkey', 'programme_id', 'public.programmes', '');
select pg_temp.add_fk('public.blood_request_responses', 'blood_request_responses_request_id_fkey', 'request_id', 'public.blood_requests', 'on delete cascade');
select pg_temp.add_fk('public.blood_request_responses', 'blood_request_responses_donor_id_fkey', 'donor_id', 'public.donors', 'on delete cascade');
select pg_temp.add_fk('public.scribe_assignments', 'scribe_assignments_request_id_fkey', 'request_id', 'public.scribe_requests', 'on delete cascade');
select pg_temp.add_fk('public.scribe_assignments', 'scribe_assignments_volunteer_id_fkey', 'volunteer_id', 'public.scribe_volunteers', 'on delete cascade');
select pg_temp.add_fk('public.scribe_certificates', 'scribe_certificates_assignment_id_fkey', 'assignment_id', 'public.scribe_assignments', 'on delete cascade');
select pg_temp.add_fk('public.grievance_updates', 'grievance_updates_grievance_id_fkey', 'grievance_id', 'public.grievances', 'on delete cascade');
select pg_temp.add_fk('public.issue_votes', 'issue_votes_issue_id_fkey', 'issue_id', 'public.issues', 'on delete cascade');
select pg_temp.add_fk('public.interventions', 'interventions_issue_id_fkey', 'issue_id', 'public.issues', 'on delete set null');

-- ---------------------------------------------------------------------------
-- 7. Indexes
-- ---------------------------------------------------------------------------

create index if not exists blood_requests_open_idx on public.blood_requests(status, blood_group, district);
create index if not exists blood_requests_requester_idx on public.blood_requests(requester_id, created_at desc);
create index if not exists scribe_requests_open_idx on public.scribe_requests(status, exam_date);
create index if not exists scribe_volunteers_status_idx on public.scribe_volunteers(status);
create index if not exists scribe_assignments_status_idx on public.scribe_assignments(status, created_at desc);
create index if not exists scribe_certificates_code_idx on public.scribe_certificates(certificate_code);
create index if not exists notifications_user_created_idx on public.notifications(user_id, created_at desc);
create index if not exists grievances_status_idx on public.grievances(status, created_at desc);
create index if not exists grievance_updates_grievance_created_idx on public.grievance_updates(grievance_id, created_at asc);
create index if not exists issues_status_created_idx on public.issues(status, created_at desc);
create index if not exists resources_status_created_idx on public.resources(status, created_at desc);

-- One donor row per user: the donor page updates by user_id. Guarded in case a
-- hand-made table already holds duplicates.
do $do$
begin
  create unique index if not exists donors_user_id_key on public.donors(user_id);
  create unique index if not exists scribe_volunteers_user_id_key on public.scribe_volunteers(user_id);
exception when others then
  raise notice 'unique user_id index skipped: %', sqlerrm;
end
$do$;

-- ---------------------------------------------------------------------------
-- 8. Row level security
-- ---------------------------------------------------------------------------

alter table public.departments enable row level security;
alter table public.programmes enable row level security;
alter table public.courses enable row level security;
alter table public.donors enable row level security;
alter table public.blood_requests enable row level security;
alter table public.blood_request_responses enable row level security;
alter table public.accessibility_profiles enable row level security;
alter table public.scribe_requests enable row level security;
alter table public.scribe_volunteers enable row level security;
alter table public.scribe_assignments enable row level security;
alter table public.scribe_certificates enable row level security;
alter table public.scribe_certificate_public enable row level security;
alter table public.notifications enable row level security;
alter table public.faqs enable row level security;
alter table public.grievances enable row level security;
alter table public.grievance_updates enable row level security;
alter table public.issues enable row level security;
alter table public.issue_votes enable row level security;
alter table public.interventions enable row level security;

-- Academic lookups are public reference data.
drop policy if exists "Departments are public" on public.departments;
create policy "Departments are public" on public.departments for select to anon, authenticated using (true);
drop policy if exists "Programmes are public" on public.programmes;
create policy "Programmes are public" on public.programmes for select to anon, authenticated using (true);
drop policy if exists "Courses are public" on public.courses;
create policy "Courses are public" on public.courses for select to anon, authenticated using (true);

-- Donors
drop policy if exists "donors can manage own record" on public.donors;
create policy "donors can manage own record" on public.donors for select to authenticated
  using ((select auth.uid()) = user_id);
drop policy if exists "donors can register own record" on public.donors;
create policy "donors can register own record" on public.donors for insert to authenticated
  with check ((select auth.uid()) = user_id);
drop policy if exists "donors can update own record" on public.donors;
create policy "donors can update own record" on public.donors for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "Aashraya staff read donors" on public.donors;
create policy "Aashraya staff read donors" on public.donors for select to authenticated
  using ((select public.is_initiative_staff('aashraya')));

-- Blood requests
drop policy if exists "requesters can manage own blood requests" on public.blood_requests;
create policy "requesters can manage own blood requests" on public.blood_requests for select to authenticated
  using ((select auth.uid()) = requester_id);
drop policy if exists "requesters can create blood requests" on public.blood_requests;
create policy "requesters can create blood requests" on public.blood_requests for insert to authenticated
  with check ((select auth.uid()) = requester_id);
drop policy if exists "requesters can update own open requests" on public.blood_requests;
create policy "requesters can update own open requests" on public.blood_requests for update to authenticated
  using ((select auth.uid()) = requester_id and status::text in ('open','matched'))
  with check ((select auth.uid()) = requester_id);
drop policy if exists "Aashraya staff manage blood requests" on public.blood_requests;
create policy "Aashraya staff manage blood requests" on public.blood_requests for all to authenticated
  using ((select public.is_initiative_staff('aashraya')))
  with check ((select public.is_initiative_staff('aashraya')));

-- Donor responses
drop policy if exists "donors can see own responses" on public.blood_request_responses;
create policy "donors can see own responses" on public.blood_request_responses for select to authenticated
  using (exists (select 1 from public.donors d where d.id::text = donor_id::text and d.user_id = (select auth.uid())));
drop policy if exists "donors can respond as themselves" on public.blood_request_responses;
create policy "donors can respond as themselves" on public.blood_request_responses for insert to authenticated
  with check (exists (select 1 from public.donors d where d.id::text = donor_id::text and d.user_id = (select auth.uid())));
drop policy if exists "Aashraya staff read responses" on public.blood_request_responses;
create policy "Aashraya staff read responses" on public.blood_request_responses for select to authenticated
  using ((select public.is_initiative_staff('aashraya')));

-- Accessibility profiles (owner only; never public)
drop policy if exists "users can manage own accessibility profile" on public.accessibility_profiles;
create policy "users can manage own accessibility profile" on public.accessibility_profiles for select to authenticated
  using ((select auth.uid()) = user_id);
drop policy if exists "users can create own accessibility profile" on public.accessibility_profiles;
create policy "users can create own accessibility profile" on public.accessibility_profiles for insert to authenticated
  with check ((select auth.uid()) = user_id);
drop policy if exists "users can update own accessibility profile" on public.accessibility_profiles;
create policy "users can update own accessibility profile" on public.accessibility_profiles for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Scribe requests
drop policy if exists "requesters can manage own scribe requests" on public.scribe_requests;
create policy "requesters can manage own scribe requests" on public.scribe_requests for select to authenticated
  using ((select auth.uid()) = requester_id);
drop policy if exists "requesters can create scribe requests" on public.scribe_requests;
create policy "requesters can create scribe requests" on public.scribe_requests for insert to authenticated
  with check ((select auth.uid()) = requester_id);
drop policy if exists "requesters can update own open scribe requests" on public.scribe_requests;
create policy "requesters can update own open scribe requests" on public.scribe_requests for update to authenticated
  using ((select auth.uid()) = requester_id and status::text in ('open','matching'))
  with check ((select auth.uid()) = requester_id);
drop policy if exists "Sahayi coordinators read scribe requests" on public.scribe_requests;
create policy "Sahayi coordinators read scribe requests" on public.scribe_requests for select to authenticated
  using ((select public.is_initiative_staff('sahayi')));
drop policy if exists "Sahayi coordinators update scribe requests" on public.scribe_requests;
create policy "Sahayi coordinators update scribe requests" on public.scribe_requests for update to authenticated
  using ((select public.is_initiative_staff('sahayi')))
  with check ((select public.is_initiative_staff('sahayi')));

-- Scribe volunteers
drop policy if exists "volunteers can manage own profile" on public.scribe_volunteers;
create policy "volunteers can manage own profile" on public.scribe_volunteers for select to authenticated
  using ((select auth.uid()) = user_id);
drop policy if exists "volunteers can register themselves" on public.scribe_volunteers;
create policy "volunteers can register themselves" on public.scribe_volunteers for insert to authenticated
  with check ((select auth.uid()) = user_id);
drop policy if exists "volunteers can update own pending profile" on public.scribe_volunteers;
create policy "volunteers can update own pending profile" on public.scribe_volunteers for update to authenticated
  using ((select auth.uid()) = user_id and status::text in ('pending','approved','paused'))
  with check ((select auth.uid()) = user_id);
drop policy if exists "Sahayi coordinators read volunteers" on public.scribe_volunteers;
create policy "Sahayi coordinators read volunteers" on public.scribe_volunteers for select to authenticated
  using ((select auth.uid()) = user_id or (select public.is_initiative_staff('sahayi')));
drop policy if exists "Sahayi coordinators update volunteers" on public.scribe_volunteers;
create policy "Sahayi coordinators update volunteers" on public.scribe_volunteers for update to authenticated
  using ((select public.is_initiative_staff('sahayi')))
  with check ((select public.is_initiative_staff('sahayi')));

-- Scribe assignments
drop policy if exists "assigned parties can read assignment" on public.scribe_assignments;
create policy "assigned parties can read assignment" on public.scribe_assignments for select to authenticated using (
  (select auth.uid()) = coordinator_id
  or exists (select 1 from public.scribe_requests r where r.id::text = request_id::text and r.requester_id = (select auth.uid()))
  or exists (select 1 from public.scribe_volunteers v where v.id::text = volunteer_id::text and v.user_id = (select auth.uid()))
  or (select public.is_initiative_staff('sahayi'))
);
drop policy if exists "Sahayi coordinators create assignments" on public.scribe_assignments;
create policy "Sahayi coordinators create assignments" on public.scribe_assignments for insert to authenticated
  with check ((select public.is_initiative_staff('sahayi')));
drop policy if exists "Sahayi assignment parties update" on public.scribe_assignments;
create policy "Sahayi assignment parties update" on public.scribe_assignments for update to authenticated
  using (
    (select auth.uid()) = coordinator_id
    or exists (select 1 from public.scribe_volunteers v where v.id::text = volunteer_id::text and v.user_id = (select auth.uid()))
    or exists (select 1 from public.scribe_requests r where r.id::text = request_id::text and r.requester_id = (select auth.uid()))
    or (select public.is_initiative_staff('sahayi'))
  )
  with check (
    (select auth.uid()) = coordinator_id
    or exists (select 1 from public.scribe_volunteers v where v.id::text = volunteer_id::text and v.user_id = (select auth.uid()))
    or exists (select 1 from public.scribe_requests r where r.id::text = request_id::text and r.requester_id = (select auth.uid()))
    or (select public.is_initiative_staff('sahayi'))
  );

-- Scribe certificates (recipient IDs stay private, per 0008)
drop policy if exists "Public certificate verification" on public.scribe_certificates;
drop policy if exists "Users read own scribe certificates" on public.scribe_certificates;
create policy "Users read own scribe certificates" on public.scribe_certificates for select to authenticated
  using ((select auth.uid()) = recipient_id or (select public.is_initiative_staff('sahayi')));
drop policy if exists "Sahayi coordinators issue certificates" on public.scribe_certificates;
create policy "Sahayi coordinators issue certificates" on public.scribe_certificates for insert to authenticated
  with check ((select public.is_initiative_staff('sahayi')));

drop policy if exists "Public certificate codes are verifiable" on public.scribe_certificate_public;
create policy "Public certificate codes are verifiable" on public.scribe_certificate_public for select to anon, authenticated
  using (true);
drop policy if exists "Sahayi coordinators publish certificate verification" on public.scribe_certificate_public;
create policy "Sahayi coordinators publish certificate verification" on public.scribe_certificate_public for insert to authenticated
  with check ((select public.is_initiative_staff('sahayi')));

-- Notifications
drop policy if exists "Users read own notifications" on public.notifications;
create policy "Users read own notifications" on public.notifications for select to authenticated
  using ((select auth.uid()) = user_id);
drop policy if exists "Users mark own notifications read" on public.notifications;
create policy "Users mark own notifications read" on public.notifications for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- FAQs
drop policy if exists "Published FAQs are public" on public.faqs;
create policy "Published FAQs are public" on public.faqs for select to anon, authenticated
  using (status::text = 'published');
drop policy if exists "Support staff manage FAQs" on public.faqs;
create policy "Support staff manage FAQs" on public.faqs for all to authenticated
  using ((select public.is_support_staff())) with check ((select public.is_support_staff()));

-- Grievances (0006 version: the requester can always track their own ticket)
drop policy if exists "Users read own grievances" on public.grievances;
create policy "Users read own grievances" on public.grievances for select to authenticated
  using ((select auth.uid()) = requester_id);
drop policy if exists "Users create grievances" on public.grievances;
create policy "Users create grievances" on public.grievances for insert to authenticated
  with check ((select auth.uid()) = requester_id);
drop policy if exists "Support staff read grievances" on public.grievances;
create policy "Support staff read grievances" on public.grievances for select to authenticated
  using ((select public.is_support_staff()));
drop policy if exists "Support staff update grievances" on public.grievances;
create policy "Support staff update grievances" on public.grievances for update to authenticated
  using ((select public.is_support_staff())) with check ((select public.is_support_staff()));

drop policy if exists "Users read updates on own grievances" on public.grievance_updates;
create policy "Users read updates on own grievances" on public.grievance_updates for select to authenticated
  using (exists (select 1 from public.grievances g where g.id::text = grievance_id::text and g.requester_id = (select auth.uid())));
drop policy if exists "Support staff read grievance updates" on public.grievance_updates;
create policy "Support staff read grievance updates" on public.grievance_updates for select to authenticated
  using ((select public.is_support_staff()));
drop policy if exists "Support staff create grievance updates" on public.grievance_updates;
create policy "Support staff create grievance updates" on public.grievance_updates for insert to authenticated
  with check ((select public.is_support_staff()));

-- Issues
drop policy if exists "Public issues are visible when moderated" on public.issues;
create policy "Public issues are visible when moderated" on public.issues for select to anon, authenticated
  using (status::text in ('acknowledged','in_progress','resolved','closed'));
drop policy if exists "Authenticated users can submit issues" on public.issues;
create policy "Authenticated users can submit issues" on public.issues for insert to authenticated
  with check ((select auth.uid()) = created_by);
drop policy if exists "Support staff moderate issues" on public.issues;
create policy "Support staff moderate issues" on public.issues for update to authenticated
  using ((select public.is_support_staff())) with check ((select public.is_support_staff()));

drop policy if exists "Users manage own issue votes" on public.issue_votes;
create policy "Users manage own issue votes" on public.issue_votes for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Interventions
drop policy if exists "Completed interventions are public" on public.interventions;
create policy "Completed interventions are public" on public.interventions for select to anon, authenticated
  using (status::text = 'completed');
drop policy if exists "Support staff manage interventions" on public.interventions;
create policy "Support staff manage interventions" on public.interventions for all to authenticated
  using ((select public.is_support_staff())) with check ((select public.is_support_staff()));

-- ---------------------------------------------------------------------------
-- 9. Table privileges. RLS above decides which rows.
-- ---------------------------------------------------------------------------

grant select on public.departments, public.programmes, public.courses to anon, authenticated;
grant select on public.faqs, public.issues, public.interventions, public.scribe_certificate_public to anon;

-- Sensitive tables: nothing for anon.
revoke all on public.donors, public.blood_requests, public.blood_request_responses,
  public.accessibility_profiles, public.scribe_requests, public.scribe_volunteers,
  public.scribe_assignments, public.scribe_certificates, public.notifications,
  public.grievances, public.grievance_updates, public.issue_votes from anon;

grant select, insert, update on public.donors, public.blood_requests, public.blood_request_responses,
  public.accessibility_profiles, public.scribe_requests, public.scribe_volunteers,
  public.scribe_assignments, public.scribe_certificates, public.scribe_certificate_public,
  public.notifications, public.grievances, public.grievance_updates, public.issues,
  public.interventions, public.faqs to authenticated;
grant select, insert, delete on public.issue_votes to authenticated;
grant delete on public.faqs, public.interventions to authenticated;

comment on table public.accessibility_profiles is 'Private accessibility information. Never expose in public URLs, analytics, or public issue boards.';
comment on table public.donors is 'Sensitive donor information. Public views must expose aggregate counts only.';
comment on table public.blood_requests is 'Sensitive support request data. Public views must not expose requester contact information.';
