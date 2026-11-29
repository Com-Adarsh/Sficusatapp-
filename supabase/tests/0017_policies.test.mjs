// Policy tests for migration 0017 in an in-memory Postgres (PGlite) with
// production-shaped user_roles (plain role text) and stub auth/storage schemas.
//   npm i --no-save @electric-sql/pglite
//   node supabase/tests/0017_policies.test.mjs supabase/migrations/0017_coordinators_samskara_attendance.sql
import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";

const MIG = process.argv[2];
const db = new PGlite();
const ok = (m) => console.log("  ok  " + m);
let failures = 0;
const fail = (m) => { failures++; console.log("  FAIL " + m); };

await db.exec(`
create role anon nologin; create role authenticated nologin;
create schema auth;
create table auth.users (id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;
grant usage on schema public to anon, authenticated;
create schema storage;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
create function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name,'/'),1)-1] $$;
grant usage on schema storage to anon, authenticated;
grant select, insert, delete on storage.objects to anon, authenticated;
alter table storage.objects enable row level security;
-- production-shaped tables
create table public.user_roles (user_id uuid references auth.users(id), role text, created_at timestamptz default now());
create table public.notifications (id uuid primary key default gen_random_uuid(), user_id uuid, title text, body text, created_at timestamptz default now());
create table public.profiles (id uuid primary key, full_name text, roll_number text, roll_number_normalized text);
create table public.events (id uuid primary key default gen_random_uuid(), title text not null, description text, starts_at timestamptz not null, ends_at timestamptz, venue text, category text default 'cultural', status text not null default 'draft', registration_url text, created_by uuid, created_at timestamptz default now());
alter table public.events enable row level security;
create policy "Published events are public" on public.events for select to anon, authenticated using (status='published');
create policy "Users can manage their own event drafts" on public.events for all to authenticated using (auth.uid()=created_by) with check (auth.uid()=created_by);
`);

const U = {
  admin: "00000000-0000-0000-0000-00000000000a",
  coordCS: "00000000-0000-0000-0000-0000000000c1",
  coordEC: "00000000-0000-0000-0000-0000000000c2",
  student: "00000000-0000-0000-0000-0000000000s1".replace("s", "e"),
  student2: "00000000-0000-0000-0000-0000000000e2",
  mod: "00000000-0000-0000-0000-0000000000d1",
  genericCoord: "00000000-0000-0000-0000-0000000000f1",
};
for (const [k, id] of Object.entries(U)) await db.query("insert into auth.users values ($1,$2)", [id, `${k}@cusat.ac.in`]);
await db.query("insert into public.user_roles (user_id, role) values ($1,'admin'),($2,'coordinator'),($3,'moderator')", [U.admin, U.genericCoord, U.mod]);
await db.query("insert into public.profiles values ($1,'Stu Dent','20-CS-01','20CS01'),($2,'Two',null,null)", [U.student, U.student2]);

const sql = fs.readFileSync(MIG, "utf8").replace("create extension if not exists pgcrypto;", "");
try { await db.exec(sql); } catch (e) { console.log("MIGRATION ERROR", e.message, e.position, e.where); process.exit(1); }
await db.exec(sql); // idempotent
ok("migration applied twice");

async function as(user, q, params = []) {
  await db.exec("reset role");
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [user ?? ""]);
  await db.exec(user ? "set role authenticated" : "set role anon");
  try { return { rows: (await db.query(q, params)).rows }; }
  catch (e) { return { error: e.message, code: e.code }; }
  finally { await db.exec("reset role"); }
}
const expectOk = async (label, user, q, p) => { const r = await as(user, q, p); r.error ? fail(`${label}: ${r.error}`) : ok(label); return r; };
const expectDenied = async (label, user, q, p) => { const r = await as(user, q, p); r.error ? ok(`${label} (denied: ${r.error.slice(0, 70)})`) : (r.rows?.length === 0 ? ok(`${label} (0 rows)`) : fail(`${label}: allowed ${JSON.stringify(r.rows)}`)); return r; };

console.log("Feature 1: departments");
await expectDenied("non-admin cannot assign coordinator", U.genericCoord, "select public.academic_assign_coordinator('computer-science','genericCoord@cusat.ac.in')");
await expectOk("admin assigns CS coordinator", U.admin, "select public.academic_assign_coordinator('computer-science','coordCS@cusat.ac.in')");
await expectOk("admin assigns EC coordinator", U.admin, "select public.academic_assign_coordinator('electronics','coordEC@cusat.ac.in')");
await expectOk("CS coordinator creates CS info", U.coordCS, "insert into public.academic_department_info (department_key, department_name, guidance) values ('computer-science','Dept of CS','hello') returning *");
await expectDenied("EC coordinator cannot edit CS info", U.coordEC, "update public.academic_department_info set guidance='hack' where department_key='computer-science' returning *");
await expectDenied("EC coordinator cannot create CS info", U.coordEC, "insert into public.academic_department_info (department_key, department_name) values ('applied-chemistry','X') returning *");
await expectDenied("generic coordinator role cannot create", U.genericCoord, "insert into public.academic_department_info (department_key, department_name) values ('electronics','X') returning *");
await expectDenied("student cannot edit", U.student, "update public.academic_department_info set guidance='x' returning *");
await expectDenied("anon cannot edit", null, "update public.academic_department_info set guidance='x' returning *");
await expectDenied("CS coordinator cannot move key to EC", U.coordCS, "update public.academic_department_info set department_key='electronics' where department_key='computer-science' returning *");
await expectOk("CS coordinator updates CS", U.coordCS, "update public.academic_department_info set guidance='updated' where department_key='computer-science' returning *");
let r = await as(null, "select guidance, updated_by from public.academic_department_info");
r.rows?.[0]?.guidance === "updated" && r.rows[0].updated_by === U.coordCS ? ok("anon can read; updated_by stamped") : fail("read " + JSON.stringify(r));
await expectOk("admin edits any department", U.admin, "insert into public.academic_department_info (department_key, department_name) values ('hindi','Hindi') returning *");
await expectDenied("coordinator cannot delete", U.coordCS, "delete from public.academic_department_info where department_key='computer-science' returning *");
r = await as(U.coordCS, "select * from public.academic_department_coordinators");
r.rows?.length === 1 ? ok("coordinator sees only own assignment") : fail("assignments " + JSON.stringify(r));
await expectDenied("coordinator cannot self-assign via insert", U.coordEC, "insert into public.academic_department_coordinators (department_key,user_id) values ('computer-science',$1) returning *", [U.coordEC]);

console.log("Feature 2: Samskara");
await expectDenied("non-admin cannot add moderator", U.mod, "select public.samskara_add_moderator('student@cusat.ac.in')");
await expectOk("admin adds Samskara moderator", U.admin, "select public.samskara_add_moderator('mod@cusat.ac.in')");
r = await as(U.genericCoord, "select public.is_samskara_moderator() v"); r.rows?.[0]?.v === false ? ok("generic coordinator is not a Samskara moderator") : fail("generic coordinator moderator? " + JSON.stringify(r));
const path = `${U.student}/a.jpg`;
await expectOk("student submits image (forced pending)", U.student, "insert into public.samskara_media (media_type,storage_path,mime_type,size_bytes,caption,alt_text,consent_confirmed,status) values ('image',$1,'image/jpeg',1000,'Onam fest','Students dancing',true,'approved') returning status", [path]);
r = await as(U.student, "select status from public.samskara_media"); r.rows?.[0]?.status === "pending" ? ok("status forced to pending") : fail(JSON.stringify(r));
await expectDenied("student cannot upload into another user's path", U.student, "insert into public.samskara_media (media_type,storage_path,mime_type,size_bytes,caption,alt_text,consent_confirmed) values ('image',$1,'image/jpeg',1000,'xxx','yyy',true) returning *", [`${U.student2}/b.jpg`]);
await expectDenied("oversized video rejected", U.student, "insert into public.samskara_media (media_type,storage_path,mime_type,size_bytes,caption,consent_confirmed) values ('video',$1,'video/mp4',60000000,'big video',true) returning *", [`${U.student}/v.mp4`]);
await expectDenied("wrong mime rejected", U.student, "insert into public.samskara_media (media_type,storage_path,mime_type,size_bytes,caption,alt_text,consent_confirmed) values ('image',$1,'application/pdf',100,'pdf!','alt',true) returning *", [`${U.student}/x.pdf`]);
await expectDenied("image without alt text rejected", U.student, "insert into public.samskara_media (media_type,storage_path,mime_type,size_bytes,caption,consent_confirmed) values ('image',$1,'image/png',100,'no alt',true) returning *", [`${U.student}/y.png`]);
await expectDenied("pending hidden from anon", null, "select * from public.samskara_media");
await expectDenied("pending hidden from other student", U.student2, "select * from public.samskara_media");
await expectDenied("student cannot approve own", U.student, "update public.samskara_media set status='approved' returning *");
await expectDenied("generic coordinator cannot approve", U.mod.replace("d1", "f1"), "update public.samskara_media set status='approved' returning *");
await db.query("insert into storage.objects (bucket_id,name) values ('samskara-media',$1)", [path]);
await expectDenied("anon cannot read pending file", null, "select name from storage.objects where bucket_id='samskara-media'");
await expectOk("owner reads own pending file", U.student, "select name from storage.objects where bucket_id='samskara-media'");
await expectOk("moderator rejects with reason", U.mod, "update public.samskara_media set status='rejected', rejection_reason='Blurry' returning status");
r = await as(U.student, "select status, rejection_reason, reviewed_by from public.samskara_media");
r.rows?.[0]?.rejection_reason === "Blurry" && r.rows[0].reviewed_by === U.mod ? ok("submitter sees rejection reason, reviewer stamped") : fail(JSON.stringify(r));
await expectOk("moderator approves", U.mod, "update public.samskara_media set status='approved' returning status");
r = await as(null, "select caption, rejection_reason from public.samskara_media"); r.rows?.length === 1 && r.rows[0].rejection_reason === null ? ok("approved visible to anon, reason cleared") : fail(JSON.stringify(r));
r = await as(null, "select name from storage.objects where bucket_id='samskara-media'"); r.rows?.length === 1 ? ok("anon can read approved file") : fail(JSON.stringify(r));
r = await db.query("select count(*)::int n from public.notifications where user_id=$1", [U.student]); r.rows[0].n === 2 ? ok("submitter notified twice") : fail("notifications " + r.rows[0].n);
await expectDenied("moderator cannot swap the file", U.mod, "update public.samskara_media set storage_path=$1 returning *", [`${U.student}/z.jpg`]);
await expectDenied("storage: student cannot upload into events folder", U.student, "insert into storage.objects (bucket_id,name) values ('samskara-media',$1) returning *", [`events/${U.student}/e.jpg`]);
await expectOk("storage: moderator uploads event image", U.mod, "insert into storage.objects (bucket_id,name) values ('samskara-media',$1) returning name", [`events/${U.mod}/e.jpg`]);
await expectOk("storage: student uploads own folder", U.student, "insert into storage.objects (bucket_id,name) values ('samskara-media',$1) returning name", [`${U.student}/c.jpg`]);

console.log("Events");
await expectDenied("student cannot create event", U.student, "insert into public.events (title, starts_at, status, created_by) values ('Fake', now(), 'published', $1) returning *", [U.student]);
await expectDenied("generic coordinator cannot create event", U.genericCoord, "insert into public.events (title, starts_at, status, created_by) values ('Fake', now(), 'published', $1) returning *", [U.genericCoord]);
await expectOk("moderator creates draft event", U.mod, "insert into public.events (title, starts_at, status, venue, image_path) values ('Onam', now() + interval '2 days', 'draft', 'Seminar complex', $1) returning id", [`events/${U.mod}/e.jpg`]);
await expectDenied("anon cannot see draft", null, "select * from public.events");
r = await as(null, "select name from storage.objects where name like 'events/%'"); r.rows?.length === 0 ? ok("draft event image hidden") : fail(JSON.stringify(r));
await expectOk("moderator publishes", U.mod, "update public.events set status='published' returning status");
r = await as(null, "select title from public.events"); r.rows?.length === 1 ? ok("published event public") : fail(JSON.stringify(r));
r = await as(null, "select name from storage.objects where name like 'events/%'"); r.rows?.length === 1 ? ok("published event image readable") : fail(JSON.stringify(r));
await expectDenied("student cannot edit published event", U.student, "update public.events set title='x' returning *");
await expectDenied("student cannot delete event", U.student, "delete from public.events returning *");
await expectDenied("moderator cannot create camp event", U.mod, "insert into public.events (title, starts_at, category) values ('Camp', now(), 'blood_donation') returning *");
await expectOk("admin can delete event", U.admin, "delete from public.events returning id");
r = await db.query("select policyname from pg_policies where tablename='events' order by 1"); console.log("     events policies:", r.rows.map((x) => x.policyname).join(" | "));

console.log("Feature 3: attendance");
await expectDenied("student cannot create course", U.student, "insert into public.attendance_courses (department_key,title) values ('computer-science','Algo') returning *");
await expectDenied("EC coordinator cannot create CS course", U.coordEC, "insert into public.attendance_courses (department_key,title) values ('computer-science','Algo') returning *");
const c = await expectOk("CS coordinator creates CS course", U.coordCS, "insert into public.attendance_courses (department_key,code,title,term) values ('computer-science','CS101','Algorithms','2026 Odd') returning id");
const courseId = c.rows?.[0]?.id;
await expectOk("enrol student by email", U.coordCS, "select public.attendance_enroll_student($1,'student@cusat.ac.in')", [courseId]);
await expectOk("enrol student by roll number", U.coordCS, "select (public.attendance_enroll_student($1,'20 cs 01')).roll_number r", [courseId]);
await expectOk("enrol student2", U.coordCS, "select public.attendance_enroll_student($1,'student2@cusat.ac.in')", [courseId]);
await expectDenied("EC coordinator cannot enrol into CS course", U.coordEC, "select public.attendance_enroll_student($1,'student@cusat.ac.in')", [courseId]);
const s1 = await expectOk("coordinator creates session", U.coordCS, "insert into public.attendance_sessions (course_id, held_on, period_label) values ($1, '2026-11-01', 'P1') returning id", [courseId]);
const s2 = await as(U.coordCS, "insert into public.attendance_sessions (course_id, held_on, period_label) values ($1, '2026-11-02', 'P1') returning id", [courseId]);
const sid1 = s1.rows[0].id, sid2 = s2.rows[0].id;
await expectOk("coordinator marks attendance", U.coordCS, "insert into public.attendance_records (session_id, student_id, status) values ($1,$3,'present'),($2,$3,'absent'),($1,$4,'leave')", [sid1, sid2, U.student, U.student2]);
await expectDenied("cannot mark non-enrolled student", U.coordCS, "insert into public.attendance_records (session_id, student_id, status) values ($1,$2,'present') returning *", [sid1, U.mod]);
await expectDenied("student cannot mark own attendance", U.student, "update public.attendance_records set status='present' returning *");
await expectDenied("student cannot insert attendance", U.student, "insert into public.attendance_records (session_id, student_id, status) values ($1,$2,'present') returning *", [sid2, U.student]);
r = await as(U.student, "select r.status, s.held_on, c.title from public.attendance_records r join public.attendance_sessions s on s.id=r.session_id join public.attendance_courses c on c.id=s.course_id");
r.rows?.length === 2 ? ok("student sees only own 2 records with session+course") : fail(JSON.stringify(r));
r = await as(U.student2, "select status from public.attendance_records"); r.rows?.length === 1 ? ok("student2 sees only own record") : fail(JSON.stringify(r));
await expectDenied("EC coordinator cannot read CS records", U.coordEC, "select * from public.attendance_records");
await expectDenied("non-enrolled user cannot see course", U.mod, "select * from public.attendance_courses");
r = await as(U.coordCS, "select student_id from public.attendance_enrollments"); r.rows?.length === 2 ? ok("coordinator sees roster") : fail(JSON.stringify(r));
r = await as(U.student, "select student_id from public.attendance_enrollments"); r.rows?.length === 1 ? ok("student sees own enrolment only") : fail(JSON.stringify(r));
await expectOk("coordinator corrects a mark (upsert)", U.coordCS, "insert into public.attendance_records (session_id, student_id, status) values ($1,$2,'present') on conflict (session_id, student_id) do update set status=excluded.status", [sid2, U.student]);
await expectOk("admin manages any course", U.admin, "update public.attendance_courses set term='2026 Odd Semester' returning id");

await db.exec("reset role");
console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
process.exit(failures ? 1 : 0);
