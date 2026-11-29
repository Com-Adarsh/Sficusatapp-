# Adding CBT papers (CUSAT CAT mock tests)

**Easiest way:** use the examiner workspace in the app at
`/support/helpdesk/academic/cbt/examiner` (migration `0016_cbt_examiner.sql`).
Support staff can use it straight away and can add other examiners by email.
There you create a paper, add questions one by one or paste a whole paper in
the bulk importer, set the correct option and solution for each, and publish.

The rest of this file is the SQL route, for bulk loads by the SFI unit.

Mock-test content lives in four tables created by `migrations/0013_cbt_pyq.sql`:

| Table | What goes in it | Who can read it |
| --- | --- | --- |
| `public.cbt_papers` | One row per paper: `slug`, `title`, `kind` (`pyq` for an actual CUSAT paper, `model` for a practice paper), `year`, `session`, `duration_minutes` (CUSAT CAT: 180), `marks_correct` (4), `marks_wrong` (1), `status` | Everyone, once `status = 'published'` |
| `public.cbt_questions` | `paper_id`, `subject` (`physics`, `chemistry`, `maths`), `position` (1, 2, 3… across the whole paper), `question_text`, `options` (JSON array of strings: index 0 is A), optional `image_url` (https) and `topic` | Everyone, for published papers |
| `private.cbt_answer_keys` | `question_id`, `correct_option` (`A`–`E`), `solution` | Nobody directly. Only `cbt_score_attempt` and `cbt_reveal_answer` read it |
| `public.cbt_question_reports` | Students' "report a problem" flags | The reporting student; the team reads them with the service role |

Write maths between `$...$` (inline) or `$$...$$` (display); it is rendered with KaTeX. In SQL string literals a single backslash is fine in `question_text` and `solution`, but inside the `options` JSON every backslash must be doubled (`"$\\frac{1}{2}$"`).

## Adding a real previous year paper

Copy `migrations/0014_cbt_seed_model_paper.sql`, then:

1. Change the slug (for example `cusat-cat-2025-s1`), set `kind = 'pyq'`, `year`, `session`, `duration_minutes = 180`, and a `source_note` naming where the paper came from.
2. Replace the `src` rows with the paper's questions in order. The full CUSAT CAT has Physics 1–75, Chemistry 76–135 and Mathematics 136–225.
3. Keep `status = 'draft'` while you check it, then `update public.cbt_papers set status = 'published' where slug = '...'`.

Run it in the Supabase SQL editor (or as a new migration). It does nothing if the slug already exists.

Only add papers you have the right to publish, such as papers CUSAT released publicly or questions the team wrote.

## Reviewing reports

```sql
select r.created_at, p.slug, q.position, r.reason, r.status
from public.cbt_question_reports r
join public.cbt_questions q on q.id = r.question_id
join public.cbt_papers p on p.id = q.paper_id
where r.status = 'open'
order by r.created_at desc;
```
