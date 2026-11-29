-- 0020: superadmin and area-based moderator assignments.
--
-- What this adds
--   * A superadmin role: user_roles role 'super_admin'. Only superadmins can
--     assign, change or remove moderators. Nobody can grant themselves the
--     role: user_roles can no longer be written through the API at all, so the
--     first superadmin is set from the Supabase SQL editor (see the end of
--     this file).
--   * public.moderation_areas: the stable list of app areas that need
--     moderators. Ids never change; the app and policies refer to them.
--   * public.moderator_assignments: one row per (area, user[, department]).
--     Multiple moderators per area are allowed, duplicates are not. Removing
--     a row revokes that area only; the account and other roles stay.
--   * public.moderation_audit_log: who assigned or removed whom, plus the
--     significant moderation actions in each area (approve/reject media,
--     publish/remove events, resources, opportunities, department pages and
--     CBT papers). Superadmins read it; nobody can edit it through the API.
--
-- Areas (from what the app already has):
--   samskara             review student photos/videos; create, edit, publish
--                        and remove Samskara events (0017)
--   academic_coordinator department coordinators: edit their own department's
--                        Academic Helpdesk page (0017), per department
--   academic_helpdesk    Academic Helpdesk moderators: edit and remove the
--                        department pages of their assigned departments
--   cbt                  CBT examiners: papers, questions, answer keys and
--                        question reports (0016)
--   resources            approve or reject uploaded study resources (0015)
--   opportunities        publish or remove student-submitted opportunities
--                        (0012 kept them as drafts with no moderator path)
--   sahayi               Sahayi coordinator workspace (scribe requests,
--                        volunteers, assignments) (0015)
--   aashraya             Aashraya coordinator workspace (blood requests,
--                        donors, camp events) (0015/0017)
--
-- Legacy assignment tables from 0016/0017 (samskara_moderators,
-- academic_department_coordinators, cbt_examiners) and the user_roles role
-- 'samskara_moderator' are moved into moderator_assignments, so there is one
-- source of truth and removing an assignment really revokes access.
--
-- Unchanged on purpose: the admin role keeps the powers 0017 gave it (it is
-- still a Samskara moderator and can edit every department page), and the
-- older generic roles keep working ('moderator' via is_support_staff(),
-- 'coordinator' via is_initiative_staff()). Only superadmins manage
-- assignments now; admins no longer can.
--
-- Requires 0017. Uses 0015 and 0016 objects where they exist and skips them
-- otherwise. Safe to run more than once.

create extension if not exists pgcrypto;

do $do$
begin
  if to_regprocedure('public.has_app_role(text[])') is null then
    raise exception 'Run 0017_coordinators_samskara_attendance.sql before this migration';
  end if;
end
$do$;

-- ---------------------------------------------------------------------------
-- 1. Superadmin helpers
-- ---------------------------------------------------------------------------

create or replace function public.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select public.has_app_role(array['super_admin']);
$fn$;
revoke all on function public.is_super_admin() from public;
grant execute on function public.is_super_admin() to anon, authenticated;

-- Every role name a user holds, for either role model. Internal helper.
create or replace function public.app_roles_of(p_user uuid)
returns text[]
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
  result text[] := '{}';
  more text[];
begin
  if to_regclass('public.user_roles') is null then
    return result;
  end if;
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'user_roles' and column_name = 'role') then
    execute $q$ select coalesce(array_agg(distinct ur.role::text), '{}') from public.user_roles ur
                where ur.user_id = $1 and ur.role is not null $q$ into more using p_user;
    result := result || coalesce(more, '{}');
  end if;
  if to_regclass('public.roles') is not null
     and exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'user_roles' and column_name = 'role_id') then
    execute $q$ select coalesce(array_agg(distinct r.name::text), '{}') from public.user_roles ur
                join public.roles r on r.id = ur.role_id where ur.user_id = $1 $q$ into more using p_user;
    result := result || coalesce(more, '{}');
  end if;
  return result;
end;
$fn$;
revoke all on function public.app_roles_of(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Nobody grants roles through the API (so nobody self-grants superadmin)
-- ---------------------------------------------------------------------------
-- Roles are read through RLS ("users can read own roles") but written only
-- from the SQL editor or the service role. Any insert/update/delete policy on
-- user_roles is removed, and a trigger refuses writes from API roles even if
-- such a policy is added again later.

do $do$
declare
  p record;
begin
  if to_regclass('public.user_roles') is null then
    return;
  end if;
  execute 'alter table public.user_roles enable row level security';
  for p in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'user_roles' and cmd <> 'SELECT'
  loop
    execute format('drop policy if exists %I on public.user_roles', p.policyname);
  end loop;
  execute 'revoke insert, update, delete, truncate on public.user_roles from anon, authenticated';
end
$do$;

create or replace function public.user_roles_api_guard()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $fn$
begin
  if current_user in ('anon', 'authenticated') then
    raise exception 'Roles can only be changed by the project owner in the database' using errcode = '42501';
  end if;
  return coalesce(new, old);
end;
$fn$;

do $do$
begin
  if to_regclass('public.user_roles') is not null then
    execute 'drop trigger if exists user_roles_api_guard on public.user_roles';
    execute 'create trigger user_roles_api_guard before insert or update or delete on public.user_roles
             for each row execute function public.user_roles_api_guard()';
  end if;
end
$do$;

-- ---------------------------------------------------------------------------
-- 3. Areas, assignments and the audit log
-- ---------------------------------------------------------------------------

create table if not exists public.moderation_areas (
  id text primary key,
  name text not null,
  description text not null default '',
  scope text not null default 'area',
  workspace_path text,
  sort_order int not null default 100,
  created_at timestamptz not null default now(),
  constraint moderation_areas_id_format check (id ~ '^[a-z][a-z0-9_]{1,39}$'),
  constraint moderation_areas_scope check (scope in ('area', 'department'))
);
alter table public.moderation_areas add column if not exists workspace_path text;
alter table public.moderation_areas add column if not exists sort_order int not null default 100;

insert into public.moderation_areas (id, name, description, scope, workspace_path, sort_order) values
  ('samskara', 'Samskara', 'Approve or reject student photos and videos. Create, edit, publish and remove Samskara events.', 'area', '/samskara/moderate', 10),
  ('academic_coordinator', 'Academic Helpdesk: department coordinators', 'Edit the Academic Helpdesk page of their own department.', 'department', '/support/helpdesk/academic', 20),
  ('academic_helpdesk', 'Academic Helpdesk: moderators', 'Review, edit and remove the department pages of the departments they are assigned to.', 'department', '/support/helpdesk/academic', 30),
  ('cbt', 'CBT mock tests', 'Examiners: create papers, questions and answer keys, publish papers and resolve question reports.', 'area', '/support/helpdesk/academic/cbt/examiner', 40),
  ('resources', 'Study resources', 'Approve or reject uploaded notes, question papers and syllabi.', 'area', '/resources/moderate', 50),
  ('opportunities', 'Opportunities', 'Publish or remove scholarships, internships and jobs that students submit.', 'area', '/opportunities/moderate', 60),
  ('sahayi', 'Sahayi', 'Coordinate scribe requests, review volunteers and confirm assignments.', 'area', '/sahayi/coordinator', 70),
  ('aashraya', 'Aashraya', 'Coordinate blood requests, donors and camp events.', 'area', '/aashraya/coordinator', 80)
on conflict (id) do update set name = excluded.name, description = excluded.description, scope = excluded.scope,
                               workspace_path = excluded.workspace_path, sort_order = excluded.sort_order;

alter table public.moderation_areas enable row level security;
drop policy if exists "Signed-in users read moderation areas" on public.moderation_areas;
create policy "Signed-in users read moderation areas"
  on public.moderation_areas for select to authenticated using (true);
grant select on public.moderation_areas to authenticated;

create table if not exists public.moderator_assignments (
  id uuid primary key default gen_random_uuid(),
  area_id text not null references public.moderation_areas(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete cascade,
  department_key text,
  assigned_by uuid references auth.users(id) on delete set null,
  assigned_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  constraint moderator_assignments_dept_format check (department_key is null or department_key ~ '^[a-z0-9][a-z0-9-]{1,79}$')
);
create unique index if not exists moderator_assignments_unique
  on public.moderator_assignments (area_id, user_id, coalesce(department_key, ''));
create index if not exists moderator_assignments_user_idx on public.moderator_assignments (user_id);

-- Department-scoped areas need a department; the others must not have one.
create or replace function public.moderator_assignments_check()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $fn$
declare
  v_scope text;
begin
  select scope into v_scope from public.moderation_areas where id = new.area_id;
  if v_scope = 'department' and new.department_key is null then
    raise exception 'Choose a department for this area' using errcode = '22023';
  elsif v_scope = 'area' and new.department_key is not null then
    new.department_key := null;
  end if;
  return new;
end;
$fn$;
drop trigger if exists moderator_assignments_check on public.moderator_assignments;
create trigger moderator_assignments_check
  before insert or update on public.moderator_assignments
  for each row execute function public.moderator_assignments_check();

alter table public.moderator_assignments enable row level security;
drop policy if exists "Moderators see their own assignments" on public.moderator_assignments;
create policy "Moderators see their own assignments"
  on public.moderator_assignments for select to authenticated
  using ((select auth.uid()) = user_id or (select public.is_super_admin()));
-- No write policies: superadmins change assignments through the functions below.
revoke insert, update, delete, truncate on public.moderator_assignments from anon, authenticated;
grant select on public.moderator_assignments to authenticated;

create table if not exists public.moderation_audit_log (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  actor_id uuid,
  actor_email text,
  action text not null,
  area_id text,
  target_table text,
  target_id text,
  target_user_id uuid,
  target_user_email text,
  department_key text,
  details jsonb not null default '{}'::jsonb
);
create index if not exists moderation_audit_log_created_idx on public.moderation_audit_log (created_at desc);
create index if not exists moderation_audit_log_area_idx on public.moderation_audit_log (area_id, created_at desc);

alter table public.moderation_audit_log enable row level security;
drop policy if exists "Superadmins read the audit log" on public.moderation_audit_log;
create policy "Superadmins read the audit log"
  on public.moderation_audit_log for select to authenticated
  using ((select public.is_super_admin()));
revoke insert, update, delete, truncate on public.moderation_audit_log from anon, authenticated;
grant select on public.moderation_audit_log to authenticated;

-- Writes one audit row. Internal: only security definer code calls it.
create or replace function public.log_moderation(
  p_action text, p_area text, p_target_table text, p_target_id text,
  p_target_user uuid default null, p_department_key text default null, p_details jsonb default '{}'::jsonb)
returns void
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $fn$
begin
  insert into public.moderation_audit_log
    (actor_id, actor_email, action, area_id, target_table, target_id, target_user_id, target_user_email, department_key, details)
  values (auth.uid(),
          (select email from auth.users where id = auth.uid()),
          p_action, p_area, p_target_table, p_target_id, p_target_user,
          (select email from auth.users where id = p_target_user),
          p_department_key, coalesce(p_details, '{}'::jsonb));
end;
$fn$;
revoke all on function public.log_moderation(text, text, text, text, uuid, text, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Access checks
-- ---------------------------------------------------------------------------

-- True when the viewer holds an assignment for the area (and, for
-- department-scoped areas, for that department; with no department given,
-- any department counts).
create or replace function public.has_moderator_area(p_area text, p_department_key text default null)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select auth.uid() is not null and exists (
    select 1 from public.moderator_assignments a
    where a.user_id = auth.uid() and a.area_id = p_area
      and (p_department_key is null or a.department_key is null or a.department_key = p_department_key)
  );
$fn$;

-- Superadmins can moderate every area; everyone else needs an assignment.
create or replace function public.can_moderate(p_area text, p_department_key text default null)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select public.is_super_admin() or public.has_moderator_area(p_area, p_department_key);
$fn$;

revoke all on function public.has_moderator_area(text, text) from public;
revoke all on function public.can_moderate(text, text) from public;
grant execute on function public.has_moderator_area(text, text) to anon, authenticated;
grant execute on function public.can_moderate(text, text) to anon, authenticated;

-- What the signed-in user can do, for the app's menus. The database still
-- checks every read and write on its own.
create or replace function public.my_moderation_access()
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select jsonb_build_object(
    'user_id', auth.uid(),
    'is_super_admin', public.is_super_admin(),
    'is_admin', public.is_app_admin(),
    'roles', to_jsonb(public.app_roles_of(auth.uid())),
    'assignments', coalesce((
      select jsonb_agg(jsonb_build_object('area_id', a.area_id, 'department_key', a.department_key) order by a.area_id, a.department_key)
      from public.moderator_assignments a where a.user_id = auth.uid()), '[]'::jsonb)
  )
  where auth.uid() is not null;
$fn$;
revoke all on function public.my_moderation_access() from public;
grant execute on function public.my_moderation_access() to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Move legacy assignments into moderator_assignments
-- ---------------------------------------------------------------------------

do $do$
declare
  n int;
begin
  if to_regclass('public.samskara_moderators') is not null then
    insert into public.moderator_assignments (area_id, user_id, assigned_by, assigned_at)
    select 'samskara', m.user_id, m.added_by, m.created_at from public.samskara_moderators m
    on conflict do nothing;
    get diagnostics n = row_count;
    if n > 0 then
      insert into public.moderation_audit_log (action, area_id, target_table, details)
      values ('assignment.migrated', 'samskara', 'samskara_moderators', jsonb_build_object('rows', n));
    end if;
    delete from public.samskara_moderators;
  end if;

  if to_regclass('public.academic_department_coordinators') is not null then
    insert into public.moderator_assignments (area_id, user_id, department_key, assigned_by, assigned_at)
    select 'academic_coordinator', c.user_id, c.department_key, c.assigned_by, c.created_at
    from public.academic_department_coordinators c
    on conflict do nothing;
    get diagnostics n = row_count;
    if n > 0 then
      insert into public.moderation_audit_log (action, area_id, target_table, details)
      values ('assignment.migrated', 'academic_coordinator', 'academic_department_coordinators', jsonb_build_object('rows', n));
    end if;
    delete from public.academic_department_coordinators;
  end if;

  if to_regclass('public.cbt_examiners') is not null then
    insert into public.moderator_assignments (area_id, user_id, assigned_by, assigned_at)
    select 'cbt', e.user_id, e.added_by, e.created_at from public.cbt_examiners e
    on conflict do nothing;
    get diagnostics n = row_count;
    if n > 0 then
      insert into public.moderation_audit_log (action, area_id, target_table, details)
      values ('assignment.migrated', 'cbt', 'cbt_examiners', jsonb_build_object('rows', n));
    end if;
    delete from public.cbt_examiners;
  end if;

  -- The 'samskara_moderator' role only ever meant "Samskara moderator".
  if to_regclass('public.user_roles') is not null
     and exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'user_roles' and column_name = 'role') then
    execute $q$
      insert into public.moderator_assignments (area_id, user_id)
      select distinct 'samskara', ur.user_id from public.user_roles ur
      where ur.role::text = 'samskara_moderator' and ur.user_id is not null
      on conflict do nothing
    $q$;
    get diagnostics n = row_count;
    if n > 0 then
      insert into public.moderation_audit_log (action, area_id, target_table, details)
      values ('assignment.migrated', 'samskara', 'user_roles', jsonb_build_object('rows', n, 'role', 'samskara_moderator'));
    end if;
    execute $q$ delete from public.user_roles where role::text = 'samskara_moderator' $q$;
  end if;
end
$do$;

-- ---------------------------------------------------------------------------
-- 6. Area checks now read moderator_assignments
-- ---------------------------------------------------------------------------

-- Samskara: assigned moderators, superadmins, and admins (as in 0017).
create or replace function public.is_samskara_moderator()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select auth.uid() is not null and (public.can_moderate('samskara') or public.is_app_admin());
$fn$;

-- Academic Helpdesk: coordinators of exactly this department.
create or replace function public.is_department_coordinator(p_department_key text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select auth.uid() is not null and exists (
    select 1 from public.moderator_assignments a
    where a.user_id = auth.uid() and a.area_id = 'academic_coordinator' and a.department_key = p_department_key
  );
$fn$;

create or replace function public.is_department_moderator(p_department_key text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select auth.uid() is not null and exists (
    select 1 from public.moderator_assignments a
    where a.user_id = auth.uid() and a.area_id = 'academic_helpdesk' and a.department_key = p_department_key
  );
$fn$;
revoke all on function public.is_department_moderator(text) from public;
grant execute on function public.is_department_moderator(text) to anon, authenticated;

create or replace function public.can_edit_department(p_department_key text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select public.is_app_admin()
      or public.is_department_coordinator(p_department_key)
      or public.is_department_moderator(p_department_key);
$fn$;

-- Removing a department page is a moderation action: admins and that
-- department's Academic Helpdesk moderators, not coordinators.
create or replace function public.can_remove_department(p_department_key text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select public.is_app_admin() or public.is_department_moderator(p_department_key);
$fn$;
revoke all on function public.can_remove_department(text) from public;
grant execute on function public.can_remove_department(text) to anon, authenticated;

do $do$
begin
  if to_regclass('public.academic_department_info') is not null then
    execute 'drop policy if exists "Admins delete department information" on public.academic_department_info';
    execute 'drop policy if exists "Admins and moderators delete department information" on public.academic_department_info';
    execute $p$
      create policy "Admins and moderators delete department information"
        on public.academic_department_info for delete to authenticated
        using ((select public.can_remove_department(department_key)))
    $p$;
  end if;
end
$do$;

-- CBT: assigned examiners, plus support staff as before (0016).
do $do$
begin
  if to_regclass('public.cbt_examiners') is not null then
    execute $f$
      create or replace function public.cbt_is_examiner()
      returns boolean
      language plpgsql
      stable
      security definer
      set search_path = public, pg_temp
      as $body$
      begin
        if auth.uid() is null then
          return false;
        end if;
        return public.can_moderate('cbt') or public.cbt_is_staff();
      end;
      $body$
    $f$;
  end if;
end
$do$;

-- Sahayi and Aashraya: same rules as 0015's is_initiative_staff(), plus an
-- assignment for that area. Recreated only where 0015's helper exists.
do $do$
begin
  if to_regprocedure('public.is_support_staff()') is null then
    return;
  end if;
  execute $f$
    create or replace function public.is_initiative_staff(p_initiative text)
    returns boolean
    language plpgsql
    stable
    security definer
    set search_path = public
    as $body$
    declare
      result boolean := false;
      has_initiative boolean;
    begin
      if auth.uid() is null then
        return false;
      end if;

      if public.is_support_staff() or public.can_moderate(p_initiative) then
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
    $body$
  $f$;
end
$do$;

-- ---------------------------------------------------------------------------
-- 7. Resources and opportunities: area moderators
-- ---------------------------------------------------------------------------

do $do$
begin
  if to_regclass('public.resources') is not null then
    execute 'drop policy if exists "Resource moderators read all resources" on public.resources';
    execute $p$ create policy "Resource moderators read all resources" on public.resources for select to authenticated
                using ((select public.can_moderate('resources'))) $p$;
    execute 'drop policy if exists "Resource moderators review resources" on public.resources';
    execute $p$ create policy "Resource moderators review resources" on public.resources for update to authenticated
                using ((select public.can_moderate('resources'))) with check ((select public.can_moderate('resources'))) $p$;
    execute 'drop policy if exists "Resource moderators remove resources" on public.resources';
    execute $p$ create policy "Resource moderators remove resources" on public.resources for delete to authenticated
                using ((select public.can_moderate('resources'))) $p$;
    execute 'grant select, insert, update, delete on public.resources to authenticated';
  end if;

  if to_regclass('storage.objects') is not null then
    execute 'drop policy if exists "Resource moderators read resource files" on storage.objects';
    execute $p$ create policy "Resource moderators read resource files" on storage.objects for select to authenticated
                using (bucket_id = 'resources' and (select public.can_moderate('resources'))) $p$;
  end if;

  if to_regclass('public.opportunities') is not null then
    execute 'drop policy if exists "Opportunity moderators read all opportunities" on public.opportunities';
    execute $p$ create policy "Opportunity moderators read all opportunities" on public.opportunities for select to authenticated
                using ((select public.can_moderate('opportunities'))) $p$;
    execute 'drop policy if exists "Opportunity moderators review opportunities" on public.opportunities';
    execute $p$ create policy "Opportunity moderators review opportunities" on public.opportunities for update to authenticated
                using ((select public.can_moderate('opportunities'))) with check ((select public.can_moderate('opportunities'))) $p$;
    execute 'drop policy if exists "Opportunity moderators remove opportunities" on public.opportunities';
    execute $p$ create policy "Opportunity moderators remove opportunities" on public.opportunities for delete to authenticated
                using ((select public.can_moderate('opportunities'))) $p$;
    execute 'grant select, insert, update, delete on public.opportunities to authenticated';
  end if;
end
$do$;

-- ---------------------------------------------------------------------------
-- 8. Audit significant moderation actions
-- ---------------------------------------------------------------------------
-- Trigger args: area id, then (optionally) the column holding the owner of a
-- student submission. A submitter's own insert or withdrawal is not a
-- moderation action and is not logged. Changes made outside the API (SQL
-- editor, service role) have no auth.uid() and are not logged.

create or replace function public.audit_moderation_change()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_area text := tg_argv[0];
  v_owner_col text := nullif(coalesce(tg_argv[1], ''), '');
  v_new jsonb := case when tg_op = 'DELETE' then null else to_jsonb(new) end;
  v_old jsonb := case when tg_op = 'INSERT' then null else to_jsonb(old) end;
  v_row jsonb := coalesce(v_new, v_old);
  v_owner uuid;
  v_action text;
  v_entity text := case tg_table_name
                     when 'samskara_media' then 'media'
                     when 'events' then 'event'
                     when 'resources' then 'resource'
                     when 'opportunities' then 'opportunity'
                     when 'academic_department_info' then 'department_page'
                     when 'cbt_papers' then 'cbt_paper'
                     else tg_table_name end;
begin
  if auth.uid() is null then
    return null;
  end if;

  if tg_table_name = 'events' then
    v_area := case when public.is_samskara_event_category(v_row->>'category') then 'samskara' else 'aashraya' end;
  end if;

  if v_owner_col is not null then
    v_owner := nullif(v_row->>v_owner_col, '')::uuid;
  end if;

  if tg_op = 'INSERT' then
    if v_owner is not null and v_owner = auth.uid() and v_owner_col <> 'created_by' then
      return null;
    end if;
    if tg_table_name in ('opportunities') then
      return null; -- student drafts
    end if;
    v_action := v_entity || '.created';
  elsif tg_op = 'DELETE' then
    if v_owner is not null and v_owner = auth.uid() and tg_table_name in ('samskara_media', 'resources', 'opportunities') then
      return null;
    end if;
    v_action := v_entity || '.removed';
  else
    if (v_new->>'status') is distinct from (v_old->>'status') then
      v_action := v_entity || '.' || coalesce(v_new->>'status', 'updated');
    elsif tg_table_name in ('samskara_media', 'resources', 'opportunities', 'cbt_papers') then
      return null; -- only status changes matter for submissions and papers
    else
      v_action := v_entity || '.updated';
    end if;
  end if;

  perform public.log_moderation(
    v_action, v_area, tg_table_name,
    coalesce(v_row->>'id', v_row->>'department_key'),
    v_owner,
    case when tg_table_name = 'academic_department_info' then v_row->>'department_key' end,
    jsonb_strip_nulls(jsonb_build_object(
      'title', coalesce(v_row->>'title', v_row->>'caption', v_row->>'department_name'),
      'from_status', v_old->>'status',
      'to_status', v_new->>'status',
      'reason', v_new->>'rejection_reason')));
  return null;
end;
$fn$;
revoke all on function public.audit_moderation_change() from public, anon, authenticated;

do $do$
declare
  t record;
begin
  for t in select * from (values
      ('samskara_media', 'samskara', 'submitted_by'),
      ('events', 'samskara', 'created_by'),
      ('resources', 'resources', 'uploader_id'),
      ('opportunities', 'opportunities', 'created_by'),
      ('academic_department_info', 'academic_helpdesk', ''),
      ('cbt_papers', 'cbt', '')) as v(tbl, area, owner_col)
  loop
    if to_regclass('public.' || t.tbl) is not null then
      execute format('drop trigger if exists audit_moderation on public.%I', t.tbl);
      execute format('create trigger audit_moderation after insert or update or delete on public.%I
                      for each row execute function public.audit_moderation_change(%L, %L)', t.tbl, t.area, t.owner_col);
    end if;
  end loop;
end
$do$;

-- ---------------------------------------------------------------------------
-- 9. Superadmin functions for the moderator management page
-- ---------------------------------------------------------------------------

create or replace function public.require_super_admin()
returns void
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
begin
  if not public.is_super_admin() then
    raise exception 'Only superadmins can manage moderators' using errcode = '42501';
  end if;
end;
$fn$;
revoke all on function public.require_super_admin() from public, anon, authenticated;

-- Search accounts by email or name, with their roles and assignments.
create or replace function public.admin_search_users(p_query text)
returns table (user_id uuid, email text, full_name text, roles text[], assignments jsonb)
language plpgsql
stable
security definer
set search_path = public, auth, pg_temp
as $fn$
declare
  q text := trim(coalesce(p_query, ''));
begin
  perform public.require_super_admin();
  if char_length(q) < 2 then
    return;
  end if;
  return query
    select u.id, u.email::text,
           (to_jsonb(p) ->> 'full_name')::text,
           public.app_roles_of(u.id),
           coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'area_id', a.area_id, 'department_key', a.department_key) order by a.area_id)
                     from public.moderator_assignments a where a.user_id = u.id), '[]'::jsonb)
    from auth.users u
    left join public.profiles p on p.id = u.id
    where u.email ilike '%' || replace(replace(q, '%', '\%'), '_', '\_') || '%'
       or (to_jsonb(p) ->> 'full_name') ilike '%' || replace(replace(q, '%', '\%'), '_', '\_') || '%'
    order by u.email
    limit 20;
end;
$fn$;

-- Every assignment with names and who assigned it.
create or replace function public.admin_list_assignments()
returns table (id uuid, area_id text, department_key text, user_id uuid, user_email text, user_name text,
               assigned_by uuid, assigned_by_email text, assigned_at timestamptz, updated_by_email text, updated_at timestamptz)
language plpgsql
stable
security definer
set search_path = public, auth, pg_temp
as $fn$
begin
  perform public.require_super_admin();
  return query
    select a.id, a.area_id, a.department_key, a.user_id, u.email::text, (to_jsonb(p) ->> 'full_name')::text,
           a.assigned_by, ab.email::text, a.assigned_at, ub.email::text, a.updated_at
    from public.moderator_assignments a
    join auth.users u on u.id = a.user_id
    left join public.profiles p on p.id = a.user_id
    left join auth.users ab on ab.id = a.assigned_by
    left join auth.users ub on ub.id = a.updated_by
    order by a.area_id, a.department_key nulls first, u.email;
end;
$fn$;

create or replace function public.admin_assign_moderator(p_area text, p_user_id uuid, p_department_key text default null)
returns public.moderator_assignments
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_scope text;
  v_dept text := nullif(trim(coalesce(p_department_key, '')), '');
  v_row public.moderator_assignments;
begin
  perform public.require_super_admin();
  select scope into v_scope from public.moderation_areas where id = p_area;
  if v_scope is null then
    raise exception 'Choose an area' using errcode = '22023';
  end if;
  if not exists (select 1 from auth.users where id = p_user_id) then
    raise exception 'That account no longer exists' using errcode = 'P0002';
  end if;
  if v_scope = 'department' and (v_dept is null or v_dept !~ '^[a-z0-9][a-z0-9-]{1,79}$') then
    raise exception 'Choose a department for this area' using errcode = '22023';
  end if;
  if v_scope = 'area' then
    v_dept := null;
  end if;
  if exists (select 1 from public.moderator_assignments a
             where a.area_id = p_area and a.user_id = p_user_id and coalesce(a.department_key, '') = coalesce(v_dept, '')) then
    raise exception 'This person already has that assignment' using errcode = '23505';
  end if;

  insert into public.moderator_assignments (area_id, user_id, department_key, assigned_by, updated_by)
  values (p_area, p_user_id, v_dept, auth.uid(), auth.uid())
  returning * into v_row;

  perform public.log_moderation('assignment.added', p_area, 'moderator_assignments', v_row.id::text, p_user_id, v_dept);
  return v_row;
end;
$fn$;

-- Moves a department-scoped assignment to another department.
create or replace function public.admin_change_assignment(p_assignment_id uuid, p_department_key text)
returns public.moderator_assignments
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_old public.moderator_assignments;
  v_row public.moderator_assignments;
  v_dept text := nullif(trim(coalesce(p_department_key, '')), '');
begin
  perform public.require_super_admin();
  select * into v_old from public.moderator_assignments where id = p_assignment_id;
  if v_old.id is null then
    raise exception 'That assignment was already removed' using errcode = 'P0002';
  end if;
  if (select scope from public.moderation_areas where id = v_old.area_id) <> 'department' then
    raise exception 'Only department assignments can be moved. Remove it and assign the new person instead.' using errcode = '22023';
  end if;
  if v_dept is null or v_dept !~ '^[a-z0-9][a-z0-9-]{1,79}$' then
    raise exception 'Choose a department' using errcode = '22023';
  end if;
  if v_dept = v_old.department_key then
    return v_old;
  end if;
  if exists (select 1 from public.moderator_assignments a
             where a.area_id = v_old.area_id and a.user_id = v_old.user_id and a.department_key = v_dept) then
    raise exception 'This person already has that department' using errcode = '23505';
  end if;

  update public.moderator_assignments
  set department_key = v_dept, updated_by = auth.uid(), updated_at = now()
  where id = p_assignment_id
  returning * into v_row;

  perform public.log_moderation('assignment.changed', v_row.area_id, 'moderator_assignments', v_row.id::text, v_row.user_id, v_dept,
                                jsonb_build_object('from_department', v_old.department_key, 'to_department', v_dept));
  return v_row;
end;
$fn$;

create or replace function public.admin_remove_assignment(p_assignment_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_old public.moderator_assignments;
begin
  perform public.require_super_admin();
  delete from public.moderator_assignments where id = p_assignment_id returning * into v_old;
  if v_old.id is null then
    raise exception 'That assignment was already removed' using errcode = 'P0002';
  end if;
  perform public.log_moderation('assignment.removed', v_old.area_id, 'moderator_assignments', v_old.id::text, v_old.user_id, v_old.department_key,
                                jsonb_build_object('assigned_by', v_old.assigned_by, 'assigned_at', v_old.assigned_at));
end;
$fn$;

revoke all on function public.admin_search_users(text) from public;
revoke all on function public.admin_list_assignments() from public;
revoke all on function public.admin_assign_moderator(text, uuid, text) from public;
revoke all on function public.admin_change_assignment(uuid, text) from public;
revoke all on function public.admin_remove_assignment(uuid) from public;
grant execute on function public.admin_search_users(text) to authenticated;
grant execute on function public.admin_list_assignments() to authenticated;
grant execute on function public.admin_assign_moderator(text, uuid, text) to authenticated;
grant execute on function public.admin_change_assignment(uuid, text) to authenticated;
grant execute on function public.admin_remove_assignment(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 10. Older assignment functions now need a superadmin
-- ---------------------------------------------------------------------------
-- Kept so older clients get a clear answer. They write moderator_assignments.

drop function if exists public.academic_assign_coordinator(text, text);
create function public.academic_assign_coordinator(p_department_key text, p_email text)
returns public.moderator_assignments
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_user uuid;
begin
  perform public.require_super_admin();
  v_user := public.app_user_id_by_email(p_email);
  if v_user is null then
    raise exception 'No account uses that email. Ask them to sign up first.' using errcode = 'P0002';
  end if;
  return public.admin_assign_moderator('academic_coordinator', v_user, p_department_key);
end;
$fn$;

drop function if exists public.academic_remove_coordinator(text, uuid);
create function public.academic_remove_coordinator(p_department_key text, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_id uuid;
begin
  perform public.require_super_admin();
  select id into v_id from public.moderator_assignments
  where area_id = 'academic_coordinator' and user_id = p_user_id and department_key = p_department_key;
  if v_id is not null then
    perform public.admin_remove_assignment(v_id);
  end if;
end;
$fn$;

drop function if exists public.samskara_add_moderator(text);
create function public.samskara_add_moderator(p_email text)
returns public.moderator_assignments
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_user uuid;
begin
  perform public.require_super_admin();
  v_user := public.app_user_id_by_email(p_email);
  if v_user is null then
    raise exception 'No account uses that email. Ask them to sign up first.' using errcode = 'P0002';
  end if;
  return public.admin_assign_moderator('samskara', v_user, null);
end;
$fn$;

drop function if exists public.samskara_remove_moderator(uuid);
create function public.samskara_remove_moderator(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_id uuid;
begin
  perform public.require_super_admin();
  select id into v_id from public.moderator_assignments where area_id = 'samskara' and user_id = p_user_id;
  if v_id is not null then
    perform public.admin_remove_assignment(v_id);
  end if;
end;
$fn$;

drop function if exists public.cbt_add_examiner(text);
create function public.cbt_add_examiner(p_email text)
returns public.moderator_assignments
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_user uuid;
begin
  perform public.require_super_admin();
  v_user := public.app_user_id_by_email(p_email);
  if v_user is null then
    raise exception 'No account uses that email. Ask them to sign up first.' using errcode = 'P0002';
  end if;
  return public.admin_assign_moderator('cbt', v_user, null);
end;
$fn$;

drop function if exists public.cbt_remove_examiner(uuid);
create function public.cbt_remove_examiner(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_id uuid;
begin
  perform public.require_super_admin();
  select id into v_id from public.moderator_assignments where area_id = 'cbt' and user_id = p_user_id;
  if v_id is not null then
    perform public.admin_remove_assignment(v_id);
  end if;
end;
$fn$;

revoke all on function public.academic_assign_coordinator(text, text) from public;
revoke all on function public.academic_remove_coordinator(text, uuid) from public;
revoke all on function public.samskara_add_moderator(text) from public;
revoke all on function public.samskara_remove_moderator(uuid) from public;
revoke all on function public.cbt_add_examiner(text) from public;
revoke all on function public.cbt_remove_examiner(uuid) from public;
grant execute on function public.academic_assign_coordinator(text, text) to authenticated;
grant execute on function public.academic_remove_coordinator(text, uuid) to authenticated;
grant execute on function public.samskara_add_moderator(text) to authenticated;
grant execute on function public.samskara_remove_moderator(uuid) to authenticated;
grant execute on function public.cbt_add_examiner(text) to authenticated;
grant execute on function public.cbt_remove_examiner(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 11. First superadmin (run by hand in the Supabase SQL editor)
-- ---------------------------------------------------------------------------
-- Superadmins cannot be created from the app. Replace the email with the
-- account that should manage moderators (it must have signed up already),
-- then run ONE of these, matching your user_roles shape:
--
--   -- production shape: user_roles(user_id, role) where role is the enum
--   -- public.user_role. Add the value first, in a run of its own (a new
--   -- enum value can't be used in the same transaction that adds it):
--   alter type public.user_role add value if not exists 'super_admin';
--   -- then, in a second run:
--   insert into public.user_roles (user_id, role)
--   select id, 'super_admin' from auth.users where lower(email) = lower('you@example.com')
--   and not exists (select 1 from public.user_roles ur
--                   where ur.user_id = auth.users.id and ur.role::text = 'super_admin');
--   (If role is plain text instead of an enum, skip the alter type line.)
--
--   -- repo shape (0001): user_roles(user_id, role_id -> public.roles)
--   insert into public.user_roles (user_id, role_id)
--   select u.id, r.id from auth.users u, public.roles r
--   where lower(u.email) = lower('you@example.com') and r.name = 'super_admin'
--   on conflict do nothing;
--
-- Check it:  select email from auth.users u join public.user_roles ur on ur.user_id = u.id
--            where ur.role::text = 'super_admin';
-- To remove a superadmin later: delete from public.user_roles where role = 'super_admin' and user_id = '<uuid>';
