-- CBT examiner workspace.
--
-- Lets named examiners create papers, write questions and set answer keys
-- from the app (/support/helpdesk/academic/cbt/examiner) instead of the SQL
-- editor.
--
-- Who is an examiner:
--   * anyone listed in public.cbt_examiners, or
--   * support staff (moderator / super_admin / admin), via
--     public.is_support_staff() when that helper exists (0013 helpdesk / 0015).
-- Examiners are added and removed by support staff from the workspace, so no
-- new value is needed in user_roles (production's role column is not the
-- repo's roles table, see 0015).
--
-- Answer keys stay in private.cbt_answer_keys. Examiners read and write them
-- only through the cbt_examiner_* functions below, which check the role.
-- A trigger refuses to publish a paper that has a question without a valid
-- answer key.
--
-- Safe to run more than once.

-- ---------------------------------------------------------------------------
-- 1. Examiner list and role checks
-- ---------------------------------------------------------------------------

create table if not exists public.cbt_examiners (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text,
  added_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.cbt_examiners enable row level security;

create or replace function public.cbt_is_staff()
returns boolean
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
  result boolean := false;
begin
  if auth.uid() is null then
    return false;
  end if;
  if to_regprocedure('public.is_support_staff()') is not null then
    execute 'select public.is_support_staff()' into result;
  end if;
  return coalesce(result, false);
end;
$fn$;

create or replace function public.cbt_is_examiner()
returns boolean
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
begin
  if auth.uid() is null then
    return false;
  end if;
  return exists (select 1 from public.cbt_examiners e where e.user_id = auth.uid())
      or public.cbt_is_staff();
end;
$fn$;

revoke all on function public.cbt_is_staff() from public;
revoke all on function public.cbt_is_examiner() from public;
grant execute on function public.cbt_is_staff() to authenticated;
grant execute on function public.cbt_is_examiner() to authenticated;

drop policy if exists "Examiners read the examiner list" on public.cbt_examiners;
create policy "Examiners read the examiner list"
  on public.cbt_examiners for select to authenticated
  using ((select auth.uid()) = user_id or (select public.cbt_is_staff()));

grant select on public.cbt_examiners to authenticated;

-- Staff add an examiner by the email they signed up with.
create or replace function public.cbt_add_examiner(p_email text)
returns public.cbt_examiners
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $fn$
declare
  v_user uuid;
  v_row public.cbt_examiners;
begin
  if not public.cbt_is_staff() then
    raise exception 'Only support staff can add examiners' using errcode = '42501';
  end if;
  select id into v_user from auth.users where lower(email) = lower(trim(p_email)) limit 1;
  if v_user is null then
    raise exception 'No account uses that email. Ask the examiner to sign up first.' using errcode = 'P0002';
  end if;
  insert into public.cbt_examiners (user_id, email, added_by)
  values (v_user, lower(trim(p_email)), auth.uid())
  on conflict (user_id) do update set email = excluded.email
  returning * into v_row;
  return v_row;
end;
$fn$;

create or replace function public.cbt_remove_examiner(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
begin
  if not public.cbt_is_staff() then
    raise exception 'Only support staff can remove examiners' using errcode = '42501';
  end if;
  delete from public.cbt_examiners where user_id = p_user_id;
end;
$fn$;

revoke all on function public.cbt_add_examiner(text) from public;
revoke all on function public.cbt_remove_examiner(uuid) from public;
grant execute on function public.cbt_add_examiner(text) to authenticated;
grant execute on function public.cbt_remove_examiner(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Examiners manage papers, questions and reports
-- ---------------------------------------------------------------------------

drop policy if exists "Examiners read all CBT papers" on public.cbt_papers;
create policy "Examiners read all CBT papers"
  on public.cbt_papers for select to authenticated
  using ((select public.cbt_is_examiner()));

drop policy if exists "Examiners create CBT papers" on public.cbt_papers;
create policy "Examiners create CBT papers"
  on public.cbt_papers for insert to authenticated
  with check ((select public.cbt_is_examiner()) and status = 'draft');

drop policy if exists "Examiners edit CBT papers" on public.cbt_papers;
create policy "Examiners edit CBT papers"
  on public.cbt_papers for update to authenticated
  using ((select public.cbt_is_examiner()))
  with check ((select public.cbt_is_examiner()));

drop policy if exists "Examiners delete draft CBT papers" on public.cbt_papers;
create policy "Examiners delete draft CBT papers"
  on public.cbt_papers for delete to authenticated
  using ((select public.cbt_is_examiner()) and status <> 'published');

drop policy if exists "Examiners read all CBT questions" on public.cbt_questions;
create policy "Examiners read all CBT questions"
  on public.cbt_questions for select to authenticated
  using ((select public.cbt_is_examiner()));

drop policy if exists "Examiners delete CBT questions" on public.cbt_questions;
create policy "Examiners delete CBT questions"
  on public.cbt_questions for delete to authenticated
  using ((select public.cbt_is_examiner()));
-- Questions are inserted and edited through cbt_examiner_save_question /
-- cbt_examiner_import_questions so the answer key is always written with them.

drop policy if exists "Examiners read CBT question reports" on public.cbt_question_reports;
create policy "Examiners read CBT question reports"
  on public.cbt_question_reports for select to authenticated
  using ((select public.cbt_is_examiner()));

drop policy if exists "Examiners resolve CBT question reports" on public.cbt_question_reports;
create policy "Examiners resolve CBT question reports"
  on public.cbt_question_reports for update to authenticated
  using ((select public.cbt_is_examiner()))
  with check ((select public.cbt_is_examiner()));

grant insert, update, delete on public.cbt_papers to authenticated;
grant delete on public.cbt_questions to authenticated;
grant update (status) on public.cbt_question_reports to authenticated;

-- Keep updated_at current, and refuse to publish an incomplete paper.
create or replace function private.cbt_papers_guard()
returns trigger
language plpgsql
security definer
set search_path = public, private, pg_temp
as $fn$
declare
  v_total int;
  v_bad int;
begin
  new.updated_at := now();
  if new.status = 'published' and (tg_op = 'INSERT' or old.status is distinct from 'published') then
    select count(*),
           count(*) filter (where k.question_id is null
                              or ascii(k.correct_option) - 64 > jsonb_array_length(q.options))
      into v_total, v_bad
    from public.cbt_questions q
    left join private.cbt_answer_keys k on k.question_id = q.id
    where q.paper_id = new.id;
    if v_total = 0 then
      raise exception 'Add at least one question before publishing' using errcode = '23514';
    end if;
    if v_bad > 0 then
      raise exception '% question(s) have no valid answer key. Set the correct option for every question before publishing.', v_bad
        using errcode = '23514';
    end if;
  end if;
  return new;
end;
$fn$;

drop trigger if exists cbt_papers_guard on public.cbt_papers;
create trigger cbt_papers_guard
  before insert or update on public.cbt_papers
  for each row execute function private.cbt_papers_guard();

-- ---------------------------------------------------------------------------
-- 3. Question and answer-key functions for examiners
-- ---------------------------------------------------------------------------

create or replace function private.cbt_check_question(
  p_subject text, p_question_text text, p_options jsonb, p_correct_option text, p_image_url text
)
returns void
language plpgsql
immutable
as $fn$
begin
  if p_subject not in ('physics', 'chemistry', 'maths') then
    raise exception 'Subject must be physics, chemistry or maths' using errcode = '22023';
  end if;
  if coalesce(length(trim(p_question_text)), 0) = 0 then
    raise exception 'Question text is empty' using errcode = '22023';
  end if;
  if jsonb_typeof(p_options) <> 'array' or jsonb_array_length(p_options) not between 2 and 5 then
    raise exception 'A question needs 2 to 5 options' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(p_options) o where jsonb_typeof(o) <> 'string' or length(trim(o #>> '{}')) = 0) then
    raise exception 'Options must be non-empty text' using errcode = '22023';
  end if;
  if p_correct_option is null or p_correct_option !~ '^[A-E]$'
     or ascii(p_correct_option) - 64 > jsonb_array_length(p_options) then
    raise exception 'The correct option must be one of the options given' using errcode = '22023';
  end if;
  if p_image_url is not null and p_image_url <> '' and p_image_url !~ '^https://' then
    raise exception 'Image links must start with https://' using errcode = '22023';
  end if;
end;
$fn$;

-- Everything an examiner needs to edit a paper: questions with their keys.
create or replace function public.cbt_examiner_paper_questions(p_paper_id uuid)
returns table (
  id uuid, subject text, "position" integer, question_text text, options jsonb,
  image_url text, topic text, correct_option text, solution text
)
language plpgsql
stable
security definer
set search_path = public, private, pg_temp
as $fn$
begin
  if not public.cbt_is_examiner() then
    raise exception 'Examiner access required' using errcode = '42501';
  end if;
  return query
    select q.id, q.subject, q.position, q.question_text, q.options, q.image_url, q.topic, k.correct_option, k.solution
    from public.cbt_questions q
    left join private.cbt_answer_keys k on k.question_id = q.id
    where q.paper_id = p_paper_id
    order by q.position;
end;
$fn$;

-- Insert (p_id null) or update one question and its answer key.
create or replace function public.cbt_examiner_save_question(
  p_paper_id uuid,
  p_id uuid,
  p_subject text,
  p_position integer,
  p_question_text text,
  p_options jsonb,
  p_correct_option text,
  p_solution text default null,
  p_topic text default null,
  p_image_url text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, private, pg_temp
as $fn$
declare
  v_id uuid;
  v_pos int;
begin
  if not public.cbt_is_examiner() then
    raise exception 'Examiner access required' using errcode = '42501';
  end if;
  perform private.cbt_check_question(p_subject, p_question_text, p_options, upper(p_correct_option), nullif(trim(p_image_url), ''));
  if not exists (select 1 from public.cbt_papers where id = p_paper_id) then
    raise exception 'Paper not found' using errcode = 'P0002';
  end if;

  v_pos := coalesce(p_position, (select coalesce(max(position), 0) + 1 from public.cbt_questions where paper_id = p_paper_id));

  if p_id is null then
    insert into public.cbt_questions (paper_id, subject, position, question_text, options, image_url, topic)
    values (p_paper_id, p_subject, v_pos, trim(p_question_text), p_options, nullif(trim(p_image_url), ''), nullif(trim(p_topic), ''))
    returning id into v_id;
  else
    update public.cbt_questions
       set subject = p_subject, position = v_pos, question_text = trim(p_question_text), options = p_options,
           image_url = nullif(trim(p_image_url), ''), topic = nullif(trim(p_topic), '')
     where id = p_id and paper_id = p_paper_id
    returning id into v_id;
    if v_id is null then
      raise exception 'Question not found in this paper' using errcode = 'P0002';
    end if;
  end if;

  insert into private.cbt_answer_keys (question_id, correct_option, solution)
  values (v_id, upper(p_correct_option), nullif(trim(p_solution), ''))
  on conflict (question_id) do update set correct_option = excluded.correct_option, solution = excluded.solution;

  update public.cbt_papers set updated_at = now() where id = p_paper_id;
  return v_id;
end;
$fn$;

-- Bulk import. p_questions is a JSON array of
--   {subject, question_text, options: [..], correct_option, solution?, topic?, image_url?}
-- Questions are numbered after the paper's last question, or from 1 when
-- p_replace is true (which first deletes the paper's questions). All or nothing.
create or replace function public.cbt_examiner_import_questions(p_paper_id uuid, p_questions jsonb, p_replace boolean default false)
returns integer
language plpgsql
security definer
set search_path = public, private, pg_temp
as $fn$
declare
  v_status text;
  v_next int;
  v_item jsonb;
  v_count int := 0;
begin
  if not public.cbt_is_examiner() then
    raise exception 'Examiner access required' using errcode = '42501';
  end if;
  select status into v_status from public.cbt_papers where id = p_paper_id;
  if v_status is null then
    raise exception 'Paper not found' using errcode = 'P0002';
  end if;
  if jsonb_typeof(p_questions) <> 'array' or jsonb_array_length(p_questions) = 0 then
    raise exception 'Nothing to import' using errcode = '22023';
  end if;
  if jsonb_array_length(p_questions) > 400 then
    raise exception 'Import at most 400 questions at a time' using errcode = '22023';
  end if;
  if p_replace then
    if v_status = 'published' then
      raise exception 'Unpublish the paper before replacing all its questions' using errcode = '23514';
    end if;
    delete from public.cbt_questions where paper_id = p_paper_id;
  end if;

  select coalesce(max(position), 0) + 1 into v_next from public.cbt_questions where paper_id = p_paper_id;

  for v_item in select value from jsonb_array_elements(p_questions) loop
    perform public.cbt_examiner_save_question(
      p_paper_id, null, v_item ->> 'subject', v_next, v_item ->> 'question_text', v_item -> 'options',
      v_item ->> 'correct_option', v_item ->> 'solution', v_item ->> 'topic', v_item ->> 'image_url');
    v_next := v_next + 1;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$fn$;

-- Attempt numbers for a paper (all students, no personal data).
create or replace function public.cbt_examiner_paper_stats(p_paper_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
begin
  if not public.cbt_is_examiner() then
    raise exception 'Examiner access required' using errcode = '42501';
  end if;
  return (
    select jsonb_build_object(
      'exam_attempts', count(*) filter (where mode = 'exam'),
      'practice_sessions', count(*) filter (where mode = 'practice'),
      'students', count(distinct user_id),
      'average_percent', round(avg(case when mode = 'exam' and max_score > 0 then score / max_score * 100 end), 1),
      'best_percent', round(max(case when mode = 'exam' and max_score > 0 then score / max_score * 100 end), 1))
    from public.cbt_attempts where paper_id = p_paper_id);
end;
$fn$;

revoke all on function public.cbt_examiner_paper_questions(uuid) from public;
revoke all on function public.cbt_examiner_save_question(uuid, uuid, text, integer, text, jsonb, text, text, text, text) from public;
revoke all on function public.cbt_examiner_import_questions(uuid, jsonb, boolean) from public;
revoke all on function public.cbt_examiner_paper_stats(uuid) from public;
grant execute on function public.cbt_examiner_paper_questions(uuid) to authenticated;
grant execute on function public.cbt_examiner_save_question(uuid, uuid, text, integer, text, jsonb, text, text, text, text) to authenticated;
grant execute on function public.cbt_examiner_import_questions(uuid, jsonb, boolean) to authenticated;
grant execute on function public.cbt_examiner_paper_stats(uuid) to authenticated;
