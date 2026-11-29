// Policy tests for migration 0018 (student attendance tracker) in PGlite.
//   npm i --no-save @electric-sql/pglite
//   node supabase/tests/0018_student_attendance.test.mjs
import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
const db = new PGlite(); db.onNotice?.((n) => console.log("NOTICE", n.message));
let failures = 0; const ok = (m) => console.log("  ok  " + m); const fail = (m) => { failures++; console.log("  FAIL " + m); };
await db.exec(`
create role anon nologin; create role authenticated nologin;
create schema auth; create table auth.users (id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to anon, authenticated; grant usage on schema public to anon, authenticated;
create table public.user_roles (user_id uuid, role text);`);
const S1 = "00000000-0000-0000-0000-0000000000e1", S2 = "00000000-0000-0000-0000-0000000000e2", AD = "00000000-0000-0000-0000-00000000000a";
for (const id of [S1, S2, AD]) await db.query("insert into auth.users values ($1,'x')", [id]);
await db.query("insert into public.user_roles values ($1,'admin')", [AD]);
const read = (f) => fs.readFileSync(f, "utf8").replace("create extension if not exists pgcrypto;", "");
const dir = new URL("../migrations/", import.meta.url).pathname;
try {
  await db.exec(read(dir + "0017_coordinators_samskara_attendance.sql").replace(/do \$do\$\nbegin\n  if to_regclass\('storage.buckets'\)[\s\S]*?end\n\$do\$;/, ""));
  await db.exec(read(dir + "0018_student_attendance_tracker.sql")); await db.exec(read(dir + "0018_student_attendance_tracker.sql"));
} catch (e) { console.log("MIGRATION ERROR", e.message); process.exit(1); }
const r0 = await db.query("select to_regclass('public.attendance_courses') t"); r0.rows[0].t === null ? ok("empty 0017 attendance tables dropped") : fail("0017 tables still there");
async function as(user, q, p = []) {
  await db.exec("reset role"); await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user ?? ""]);
  await db.exec(user ? "set role authenticated" : "set role anon");
  try { return { rows: (await db.query(q, p)).rows }; } catch (e) { return { error: e.message }; } finally { await db.exec("reset role"); }
}
let r = await as(S1, "insert into public.student_courses (code,title,term,prior_attended,prior_total) values ('CS1','Algo','T1',8,10) returning id");
const c1 = r.rows?.[0]?.id; c1 ? ok("student adds own course") : fail(JSON.stringify(r));
r = await as(S1, "insert into public.student_attendance (course_id, held_on, status) values ($1,'2026-11-01','present'),($1,'2026-11-02','absent'),($1,'2026-11-03','leave') returning id", [c1]); r.rows?.length === 3 ? ok("student logs classes") : fail(JSON.stringify(r));
r = await as(S1, "insert into public.student_attendance (course_id, held_on, status) values ($1,'2026-11-01','present')", [c1]); r.error ? ok("duplicate date+period rejected") : fail("dup allowed");
r = await as(S2, "select * from public.student_courses"); r.rows?.length === 0 ? ok("other student cannot see course") : fail(JSON.stringify(r));
r = await as(S2, "select * from public.student_attendance"); r.rows?.length === 0 ? ok("other student cannot see attendance") : fail(JSON.stringify(r));
r = await as(AD, "select * from public.student_attendance"); r.rows?.length === 0 ? ok("admin cannot see student attendance") : fail(JSON.stringify(r));
r = await as(S2, "insert into public.student_attendance (course_id, student_id, held_on, status) values ($1,$2,'2026-11-05','present') returning id", [c1, S2]); r.error ? ok("cannot log into another student's course: " + r.error.slice(0, 40)) : fail("allowed");
r = await as(S2, "insert into public.student_attendance (course_id, student_id, held_on, status) values ($1,$2,'2026-11-05','present') returning id", [c1, S1]); r.error ? ok("cannot write as another student") : fail("allowed");
r = await as(S2, "update public.student_attendance set status='present' returning *"); r.rows?.length === 0 ? ok("other student cannot edit") : fail(JSON.stringify(r));
r = await as(S1, "update public.student_courses set prior_attended=11 returning *"); r.error ? ok("prior attended > prior total rejected") : fail("allowed");
r = await as(null, "select * from public.student_courses"); r.error || r.rows?.length === 0 ? ok("anon blocked") : fail("anon read");
r = await as(S1, "delete from public.student_courses where id=$1 returning id", [c1]); r.rows?.length === 1 ? ok("student deletes course") : fail(JSON.stringify(r));
r = await db.query("select count(*)::int n from public.student_attendance"); r.rows[0].n === 0 ? ok("classes cascade-deleted") : fail("cascade");
console.log(failures ? failures + " FAILED" : "ALL PASSED"); process.exit(failures ? 1 : 0);
