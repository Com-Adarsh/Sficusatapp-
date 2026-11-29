-- Student attendance becomes a personal tracker.
--
-- Each student adds their own courses and logs their own classes
-- (present / absent / leave). Nobody else can read or change them: there is
-- no coordinator or admin access to these rows. A course can also carry the
-- classes attended / held before the student started logging, so the
-- percentage is right from day one.
--
-- 0017's staff-managed attendance tables (attendance_courses, _enrollments,
-- _sessions, _records) are no longer used by the app. They are dropped here
-- only when they hold no rows, so nothing recorded is lost.
--
-- Safe to run more than once. Does not depend on 0017.

create table if not exists public.student_courses (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  code text,
  title text not null,
  term text,
  semester int,
  prior_attended int not null default 0,
  prior_total int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint student_courses_text check (
    char_length(title) between 2 and 200
    and coalesce(char_length(code), 0) <= 40
    and coalesce(char_length(term), 0) <= 80
  ),
  constraint student_courses_semester check (semester is null or semester between 1 and 12),
  constraint student_courses_prior check (prior_attended >= 0 and prior_total >= 0 and prior_attended <= prior_total and prior_total <= 2000)
);
create index if not exists student_courses_student_idx on public.student_courses(student_id);

create table if not exists public.student_attendance (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.student_courses(id) on delete cascade,
  student_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  held_on date not null,
  period_label text not null default '',
  status text not null,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint student_attendance_status check (status in ('present','absent','leave')),
  constraint student_attendance_text check (char_length(period_label) <= 40 and coalesce(char_length(note), 0) <= 200),
  constraint student_attendance_unique unique (course_id, held_on, period_label)
);
create index if not exists student_attendance_student_idx on public.student_attendance(student_id, held_on desc);

-- A class can only be logged against the student's own course, and rows
-- never change owner.
create or replace function public.student_attendance_guard()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
begin
  if not exists (select 1 from public.student_courses c where c.id = new.course_id and c.student_id = new.student_id) then
    raise exception 'That course is not yours' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and new.student_id is distinct from old.student_id then
    raise exception 'Attendance cannot change owner' using errcode = '42501';
  end if;
  new.updated_at := now();
  return new;
end;
$fn$;

drop trigger if exists student_attendance_guard on public.student_attendance;
create trigger student_attendance_guard
  before insert or update on public.student_attendance
  for each row execute function public.student_attendance_guard();

create or replace function public.student_courses_stamp()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $fn$
begin
  if tg_op = 'UPDATE' and new.student_id is distinct from old.student_id then
    raise exception 'A course cannot change owner' using errcode = '42501';
  end if;
  new.updated_at := now();
  return new;
end;
$fn$;

drop trigger if exists student_courses_stamp on public.student_courses;
create trigger student_courses_stamp
  before insert or update on public.student_courses
  for each row execute function public.student_courses_stamp();

alter table public.student_courses enable row level security;
alter table public.student_attendance enable row level security;

drop policy if exists "Students manage their own courses" on public.student_courses;
create policy "Students manage their own courses"
  on public.student_courses for all to authenticated
  using ((select auth.uid()) = student_id)
  with check ((select auth.uid()) = student_id);

drop policy if exists "Students manage their own attendance" on public.student_attendance;
create policy "Students manage their own attendance"
  on public.student_attendance for all to authenticated
  using ((select auth.uid()) = student_id)
  with check ((select auth.uid()) = student_id);

grant select, insert, update, delete on public.student_courses to authenticated;
grant select, insert, update, delete on public.student_attendance to authenticated;

-- Retire 0017's staff-managed attendance, but only if nothing was recorded.
do $do$
declare
  used boolean := false;
  t text;
begin
  foreach t in array array['attendance_records','attendance_sessions','attendance_enrollments','attendance_courses'] loop
    if to_regclass('public.' || t) is not null then
      execute format('select exists (select 1 from public.%I)', t) into used;
      exit when used;
    end if;
  end loop;

  if used then
    raise notice '0017 attendance tables hold data; left in place';
    return;
  end if;

  if exists (select 1 from pg_publication_tables
             where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'attendance_records') then
    execute 'alter publication supabase_realtime drop table public.attendance_records';
  end if;
  -- The enrol function returns an attendance_enrollments row, so it goes first.
  drop function if exists public.attendance_enroll_student(uuid, text);
  drop table if exists public.attendance_records;
  drop table if exists public.attendance_sessions;
  drop table if exists public.attendance_enrollments;
  drop table if exists public.attendance_courses;
  drop function if exists public.attendance_records_guard();
  drop function if exists public.attendance_session_course(uuid);
  drop function if exists public.is_enrolled_in_course(uuid);
  drop function if exists public.can_manage_attendance_course(uuid);
exception when others then
  raise notice '0017 attendance tables not removed: %', sqlerrm;
end
$do$;

notify pgrst, 'reload schema';
