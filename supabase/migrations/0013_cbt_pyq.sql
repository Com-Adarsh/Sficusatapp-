-- CBT: CUSAT CAT previous-year-question mock tests.
--
-- Papers and questions are public once published. Answer keys live in the
-- private schema, which PostgREST does not expose, so a student can never
-- download the key before an attempt. Two security-definer functions are the
-- only way to reach it:
--   * cbt_score_attempt  - scores a whole attempt (mock exam) and, for a
--                          signed-in student, stores it in cbt_attempts.
--   * cbt_reveal_answer  - returns the key and solution for one question
--                          (practice mode, instant feedback).
-- Content is added by the SFI unit through the service role / SQL editor,
-- which bypasses RLS. See supabase/seed/README.md for the import format.

create schema if not exists private;

create table if not exists public.cbt_papers (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  exam text not null default 'CUSAT CAT',
  title text not null check (length(title) between 3 and 160),
  kind text not null default 'pyq' check (kind in ('pyq', 'model')),
  year integer check (year between 2000 and 2100),
  session integer check (session between 1 and 12),
  description text,
  source_note text,
  duration_minutes integer not null default 180 check (duration_minutes between 5 and 600),
  marks_correct numeric(5,2) not null default 4 check (marks_correct > 0),
  marks_wrong numeric(5,2) not null default 1 check (marks_wrong >= 0),
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on column public.cbt_papers.marks_wrong is 'Marks deducted for a wrong answer (CUSAT CAT: 1). Unattempted questions score 0.';
comment on column public.cbt_papers.kind is 'pyq = an actual CUSAT previous year paper; model = a practice paper written in the CUSAT CAT format.';

create table if not exists public.cbt_questions (
  id uuid primary key default gen_random_uuid(),
  paper_id uuid not null references public.cbt_papers(id) on delete cascade,
  subject text not null check (subject in ('physics', 'chemistry', 'maths')),
  position integer not null check (position > 0),
  question_text text not null check (length(question_text) between 1 and 4000),
  options jsonb not null check (jsonb_typeof(options) = 'array' and jsonb_array_length(options) between 2 and 5),
  image_url text check (image_url is null or image_url ~ '^https://'),
  topic text,
  created_at timestamptz not null default now(),
  unique (paper_id, position)
);

comment on column public.cbt_questions.question_text is 'Plain text; inline maths between $...$ is rendered with KaTeX.';
comment on column public.cbt_questions.options is 'JSON array of option strings. Index 0 is option A, 1 is B, and so on.';

create index if not exists cbt_questions_paper_subject_idx on public.cbt_questions (paper_id, subject, position);

create table if not exists private.cbt_answer_keys (
  question_id uuid primary key references public.cbt_questions(id) on delete cascade,
  correct_option text not null check (correct_option in ('A', 'B', 'C', 'D', 'E')),
  solution text
);

create table if not exists public.cbt_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  paper_id uuid not null references public.cbt_papers(id) on delete cascade,
  mode text not null check (mode in ('exam', 'practice')),
  subjects text[] not null,
  answers jsonb not null default '{}'::jsonb,
  score numeric(7,2) not null,
  max_score numeric(7,2) not null,
  correct_count integer not null,
  wrong_count integer not null,
  skipped_count integer not null,
  subject_breakdown jsonb not null default '{}'::jsonb,
  time_taken_seconds integer not null default 0,
  submitted_at timestamptz not null default now()
);

create index if not exists cbt_attempts_user_idx on public.cbt_attempts (user_id, submitted_at desc);

create table if not exists public.cbt_question_reports (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.cbt_questions(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  reason text not null check (length(reason) between 3 and 500),
  status text not null default 'open' check (status in ('open', 'fixed', 'rejected')),
  created_at timestamptz not null default now()
);

-- Row level security -------------------------------------------------------

alter table public.cbt_papers enable row level security;
alter table public.cbt_questions enable row level security;
alter table private.cbt_answer_keys enable row level security;
alter table public.cbt_attempts enable row level security;
alter table public.cbt_question_reports enable row level security;

drop policy if exists "Anyone can read published CBT papers" on public.cbt_papers;
create policy "Anyone can read published CBT papers"
  on public.cbt_papers for select to anon, authenticated
  using (status = 'published');

drop policy if exists "Anyone can read questions of published CBT papers" on public.cbt_questions;
create policy "Anyone can read questions of published CBT papers"
  on public.cbt_questions for select to anon, authenticated
  using (exists (select 1 from public.cbt_papers p where p.id = paper_id and p.status = 'published'));

-- No policies on private.cbt_answer_keys: clients have no direct access.
revoke all on private.cbt_answer_keys from anon, authenticated;

drop policy if exists "Students can read their own CBT attempts" on public.cbt_attempts;
create policy "Students can read their own CBT attempts"
  on public.cbt_attempts for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Students can delete their own CBT attempts" on public.cbt_attempts;
create policy "Students can delete their own CBT attempts"
  on public.cbt_attempts for delete to authenticated
  using ((select auth.uid()) = user_id);
-- Attempts are inserted only by cbt_score_attempt, so scores cannot be forged.

drop policy if exists "Students can report CBT questions" on public.cbt_question_reports;
create policy "Students can report CBT questions"
  on public.cbt_question_reports for insert to authenticated
  with check ((select auth.uid()) = user_id and status = 'open');

drop policy if exists "Students can read their own CBT question reports" on public.cbt_question_reports;
create policy "Students can read their own CBT question reports"
  on public.cbt_question_reports for select to authenticated
  using ((select auth.uid()) = user_id);

grant select on public.cbt_papers, public.cbt_questions to anon, authenticated;
grant select, delete on public.cbt_attempts to authenticated;
grant select, insert on public.cbt_question_reports to authenticated;

-- Paper catalogue with per-subject question counts --------------------------

create or replace view public.cbt_paper_overview
with (security_invoker = true) as
select
  p.id, p.slug, p.exam, p.title, p.kind, p.year, p.session, p.description, p.source_note,
  p.duration_minutes, p.marks_correct, p.marks_wrong, p.created_at,
  count(q.id)::int as question_count,
  count(q.id) filter (where q.subject = 'physics')::int as physics_count,
  count(q.id) filter (where q.subject = 'chemistry')::int as chemistry_count,
  count(q.id) filter (where q.subject = 'maths')::int as maths_count
from public.cbt_papers p
left join public.cbt_questions q on q.paper_id = p.id
where p.status = 'published'
group by p.id;

grant select on public.cbt_paper_overview to anon, authenticated;

-- Scoring ---------------------------------------------------------------------

create or replace function public.cbt_score_attempt(
  p_paper_id uuid,
  p_answers jsonb,
  p_time_taken_seconds integer default 0,
  p_mode text default 'exam',
  p_subjects text[] default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $fn$
declare
  v_paper public.cbt_papers%rowtype;
  v_subjects text[];
  v_answers jsonb := coalesce(p_answers, '{}'::jsonb);
  v_clean jsonb := '{}'::jsonb;
  v_breakdown jsonb := '{}'::jsonb;
  v_review jsonb := '[]'::jsonb;
  v_correct int := 0;
  v_wrong int := 0;
  v_skipped int := 0;
  v_time int;
  v_attempt_id uuid;
  r record;
  v_choice text;
  v_result text;
  s text;
begin
  if p_mode not in ('exam', 'practice') then
    raise exception 'Invalid mode' using errcode = '22023';
  end if;
  if jsonb_typeof(v_answers) <> 'object' then
    raise exception 'Answers must be a JSON object' using errcode = '22023';
  end if;

  select * into v_paper from public.cbt_papers where id = p_paper_id and status = 'published';
  if not found then
    raise exception 'Paper not found' using errcode = 'P0002';
  end if;

  v_subjects := coalesce(p_subjects, array['physics', 'chemistry', 'maths']);
  if not v_subjects <@ array['physics', 'chemistry', 'maths'] or cardinality(v_subjects) = 0 then
    raise exception 'Invalid subjects' using errcode = '22023';
  end if;

  v_time := greatest(0, least(coalesce(p_time_taken_seconds, 0), v_paper.duration_minutes * 60 + 300));

  foreach s in array array['physics', 'chemistry', 'maths'] loop
    if s = any(v_subjects) then
      v_breakdown := v_breakdown || jsonb_build_object(s, jsonb_build_object('correct', 0, 'wrong', 0, 'skipped', 0, 'total', 0, 'score', 0));
    end if;
  end loop;

  for r in
    select q.id, q.subject, q.position, k.correct_option, k.solution
    from public.cbt_questions q
    join private.cbt_answer_keys k on k.question_id = q.id
    where q.paper_id = p_paper_id and q.subject = any(v_subjects)
    order by q.position
  loop
    v_choice := upper(nullif(v_answers ->> r.id::text, ''));
    if v_choice is not null and v_choice not in ('A', 'B', 'C', 'D', 'E') then
      v_choice := null;
    end if;

    if v_choice is null then
      v_result := 'skipped';
      v_skipped := v_skipped + 1;
    elsif v_choice = r.correct_option then
      v_result := 'correct';
      v_correct := v_correct + 1;
      v_clean := v_clean || jsonb_build_object(r.id::text, v_choice);
    else
      v_result := 'wrong';
      v_wrong := v_wrong + 1;
      v_clean := v_clean || jsonb_build_object(r.id::text, v_choice);
    end if;

    v_breakdown := jsonb_set(v_breakdown, array[r.subject, v_result],
      to_jsonb((v_breakdown -> r.subject ->> v_result)::int + 1));
    v_breakdown := jsonb_set(v_breakdown, array[r.subject, 'total'],
      to_jsonb((v_breakdown -> r.subject ->> 'total')::int + 1));

    v_review := v_review || jsonb_build_array(jsonb_build_object(
      'question_id', r.id, 'chosen', v_choice, 'correct_option', r.correct_option,
      'result', v_result, 'solution', r.solution));
  end loop;

  foreach s in array v_subjects loop
    v_breakdown := jsonb_set(v_breakdown, array[s, 'score'], to_jsonb(
      (v_breakdown -> s ->> 'correct')::numeric * v_paper.marks_correct
      - (v_breakdown -> s ->> 'wrong')::numeric * v_paper.marks_wrong));
  end loop;

  if auth.uid() is not null then
    insert into public.cbt_attempts (
      user_id, paper_id, mode, subjects, answers, score, max_score,
      correct_count, wrong_count, skipped_count, subject_breakdown, time_taken_seconds)
    values (
      auth.uid(), p_paper_id, p_mode, v_subjects, v_clean,
      v_correct * v_paper.marks_correct - v_wrong * v_paper.marks_wrong,
      (v_correct + v_wrong + v_skipped) * v_paper.marks_correct,
      v_correct, v_wrong, v_skipped, v_breakdown, v_time)
    returning id into v_attempt_id;
  end if;

  return jsonb_build_object(
    'attempt_id', v_attempt_id,
    'saved', v_attempt_id is not null,
    'score', v_correct * v_paper.marks_correct - v_wrong * v_paper.marks_wrong,
    'max_score', (v_correct + v_wrong + v_skipped) * v_paper.marks_correct,
    'correct', v_correct,
    'wrong', v_wrong,
    'skipped', v_skipped,
    'time_taken_seconds', v_time,
    'subjects', v_breakdown,
    'review', v_review);
end;
$fn$;

revoke all on function public.cbt_score_attempt(uuid, jsonb, integer, text, text[]) from public;
grant execute on function public.cbt_score_attempt(uuid, jsonb, integer, text, text[]) to anon, authenticated;

comment on function public.cbt_score_attempt(uuid, jsonb, integer, text, text[]) is
  'Scores an attempt against the private answer key (+marks_correct / -marks_wrong / 0). Saves it for signed-in students. Returns the score, subject breakdown and per-question review.';

create or replace function public.cbt_reveal_answer(p_question_id uuid)
returns table (correct_option text, solution text)
language sql
stable
security definer
set search_path = public, private, pg_temp
as $fn$
  select k.correct_option, k.solution
  from private.cbt_answer_keys k
  join public.cbt_questions q on q.id = k.question_id
  join public.cbt_papers p on p.id = q.paper_id
  where k.question_id = p_question_id and p.status = 'published';
$fn$;

revoke all on function public.cbt_reveal_answer(uuid) from public;
grant execute on function public.cbt_reveal_answer(uuid) to anon, authenticated;

comment on function public.cbt_reveal_answer(uuid) is 'Practice mode: returns the answer and solution for one question of a published paper.';
