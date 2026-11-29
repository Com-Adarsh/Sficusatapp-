// Policy tests for migration 0020 (superadmin + area moderators) in PGlite,
// with production-shaped user_roles (plain role text) and stub auth/storage.
//   npm i --no-save @electric-sql/pglite
//   node supabase/tests/0020_moderator_areas.test.mjs
// Applies 0015, 0013 CBT, 0016, 0017 and 0018 first, seeds the legacy
// assignment tables, then applies 0020 twice.
import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";

const dir = new URL("../migrations/", import.meta.url).pathname;
const read = (f) => fs.readFileSync(dir + f, "utf8").replace(/create extension if not exists pgcrypto;/g, "");
const db = new PGlite();
let failures = 0;
const ok = (m) => console.log("  ok  " + m);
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
alter table public.user_roles enable row level security;
create policy "users can read own roles" on public.user_roles for select to authenticated using (auth.uid() = user_id);
-- a dangerous hand-made policy that 0020 must remove
create policy "users insert own roles" on public.user_roles for insert to authenticated with check (auth.uid() = user_id);
grant select, insert, update, delete on public.user_roles to authenticated;
create table public.notifications (id uuid primary key default gen_random_uuid(), user_id uuid, title text, body text, created_at timestamptz default now());
create table public.profiles (id uuid primary key, full_name text, roll_number text, roll_number_normalized text);
create table public.opportunities (id uuid primary key default gen_random_uuid(), title text not null, category text not null default 'scholarship', organisation text not null default 'Org', status text not null default 'draft', verified boolean not null default false, created_by uuid, created_at timestamptz default now(), updated_at timestamptz default now());
alter table public.opportunities enable row level security;
create policy "Published opportunities are public" on public.opportunities for select to anon, authenticated using (status='published');
create policy "Users can read their own opportunity submissions" on public.opportunities for select to authenticated using ((select auth.uid()) = created_by);
create policy "Users can submit opportunity drafts" on public.opportunities for insert to authenticated with check ((select auth.uid()) = created_by and status = 'draft' and verified = false);
grant select on public.opportunities to anon; grant select, insert, update, delete on public.opportunities to authenticated;
`);

const U = {
  superadmin: "00000000-0000-0000-0000-0000000000aa",
  admin: "00000000-0000-0000-0000-00000000000a",
  samMod: "00000000-0000-0000-0000-0000000000d1",
  legacyRoleMod: "00000000-0000-0000-0000-0000000000d2",
  coordCS: "00000000-0000-0000-0000-0000000000c1",
  coordEC: "00000000-0000-0000-0000-0000000000c2",
  examiner: "00000000-0000-0000-0000-0000000000b1",
  resMod: "00000000-0000-0000-0000-0000000000b2",
  helpMod: "00000000-0000-0000-0000-0000000000b3",
  student: "00000000-0000-0000-0000-0000000000e1",
  student2: "00000000-0000-0000-0000-0000000000e2",
};
for (const [k, id] of Object.entries(U)) await db.query("insert into auth.users values ($1,$2)", [id, `${k.toLowerCase()}@cusat.ac.in`]);
await db.query("insert into public.user_roles (user_id, role) values ($1,'super_admin'),($2,'admin'),($3,'samskara_moderator')", [U.superadmin, U.admin, U.legacyRoleMod]);
await db.query("insert into public.profiles (id, full_name) values ($1,'Stu Dent'),($2,'Res Mod')", [U.student, U.resMod]);

for (const f of ["0015_reconcile_missing_tables.sql", "0013_cbt_pyq.sql", "0016_cbt_examiner.sql", "0017_coordinators_samskara_attendance.sql", "0018_student_attendance_tracker.sql"]) {
  try { await db.exec(read(f)); } catch (e) { console.log("SETUP ERROR", f, e.message); process.exit(1); }
}
// Legacy assignments made the 0016/0017 way.
await db.query("insert into public.samskara_moderators (user_id, email, added_by) values ($1,'sammod@cusat.ac.in',$2)", [U.samMod, U.admin]);
await db.query("insert into public.academic_department_coordinators (department_key, user_id, email, assigned_by) values ('computer-science',$1,'coordcs@cusat.ac.in',$3),('electronics',$2,'coordec@cusat.ac.in',$3)", [U.coordCS, U.coordEC, U.admin]);
await db.query("insert into public.cbt_examiners (user_id, email) values ($1,'examiner@cusat.ac.in')", [U.examiner]);

const mig = read("0020_superadmin_moderator_areas.sql");
try { await db.exec(mig); await db.exec(mig); ok("0020 applied twice"); }
catch (e) { console.log("MIGRATION ERROR", e.message, e.where); process.exit(1); }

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
const expectTrue = async (label, user, q, p) => { const r = await as(user, q, p); r.rows?.[0]?.v === true ? ok(label) : fail(`${label}: ${JSON.stringify(r)}`); };
const expectFalse = async (label, user, q, p) => { const r = await as(user, q, p); r.rows?.[0]?.v === false ? ok(label) : fail(`${label}: ${JSON.stringify(r)}`); };

console.log("Legacy assignments moved");
let r = await db.query("select area_id, user_id, department_key from public.moderator_assignments order by area_id, department_key");
const has = (a, u, d = null) => r.rows.some((x) => x.area_id === a && x.user_id === u && x.department_key === d);
has("samskara", U.samMod) && has("samskara", U.legacyRoleMod) && has("academic_coordinator", U.coordCS, "computer-science") && has("academic_coordinator", U.coordEC, "electronics") && has("cbt", U.examiner)
  ? ok(`all ${r.rows.length} legacy assignments present`) : fail(JSON.stringify(r.rows));
r = await db.query("select (select count(*) from public.samskara_moderators)::int + (select count(*) from public.academic_department_coordinators)::int + (select count(*) from public.cbt_examiners)::int + (select count(*) from public.user_roles where role='samskara_moderator')::int n");
r.rows[0].n === 0 ? ok("legacy tables emptied (no stale grants)") : fail("legacy rows left " + r.rows[0].n);
await expectTrue("legacy samskara_moderator role holder is still a moderator", U.legacyRoleMod, "select public.is_samskara_moderator() v");

console.log("Superadmin cannot be self-granted");
await expectDenied("student cannot insert super_admin role", U.student, "insert into public.user_roles (user_id, role) values ($1,'super_admin') returning *", [U.student]);
await expectDenied("admin cannot insert super_admin role", U.admin, "insert into public.user_roles (user_id, role) values ($1,'super_admin') returning *", [U.admin]);
await expectDenied("admin cannot update own role", U.admin, "update public.user_roles set role='super_admin' where user_id=$1 returning *", [U.admin]);
await expectDenied("superadmin cannot write user_roles via API either", U.superadmin, "insert into public.user_roles (user_id, role) values ($1,'super_admin') returning *", [U.student]);
r = await db.query("select count(*)::int n from pg_policies where tablename='user_roles' and cmd <> 'SELECT'");
r.rows[0].n === 0 ? ok("no write policies left on user_roles") : fail("write policies " + r.rows[0].n);
await expectDenied("student cannot write assignments directly", U.student, "insert into public.moderator_assignments (area_id, user_id) values ('samskara',$1) returning *", [U.student]);
await expectDenied("student cannot write the audit log", U.student, "insert into public.moderation_audit_log (action) values ('x') returning *");

console.log("1. Superadmin assigns and removes moderators");
await expectDenied("admin cannot assign (superadmin only)", U.admin, "select public.admin_assign_moderator('resources',$1)", [U.resMod]);
await expectDenied("student cannot assign", U.student, "select public.admin_assign_moderator('samskara',$1)", [U.student]);
await expectDenied("student cannot search users", U.student, "select * from public.admin_search_users('cusat')");
await expectDenied("student cannot list assignments", U.student, "select * from public.admin_list_assignments()");
await expectDenied("legacy RPC refuses admin", U.admin, "select public.samskara_add_moderator('student@cusat.ac.in')");
r = await expectOk("superadmin searches users", U.superadmin, "select user_id, email, full_name, roles, assignments from public.admin_search_users('res')");
r.rows?.length === 1 && r.rows[0].full_name === "Res Mod" ? ok("search returns name, roles and assignments") : fail(JSON.stringify(r.rows));
r = await as(U.superadmin, "select roles from public.admin_search_users('admin@')"); r.rows?.some((x) => x.roles.includes("super_admin")) ? ok("search shows existing roles") : fail(JSON.stringify(r));
const resA = await expectOk("superadmin assigns resources moderator", U.superadmin, "select (public.admin_assign_moderator('resources',$1)).id", [U.resMod]);
await expectOk("superadmin assigns a second resources moderator", U.superadmin, "select public.admin_assign_moderator('resources',$1)", [U.helpMod]);
await expectDenied("duplicate assignment refused", U.superadmin, "select public.admin_assign_moderator('resources',$1)", [U.resMod]);
await expectDenied("department area needs a department", U.superadmin, "select public.admin_assign_moderator('academic_helpdesk',$1)", [U.helpMod]);
const helpA = await expectOk("superadmin assigns CS academic helpdesk moderator", U.superadmin, "select (public.admin_assign_moderator('academic_helpdesk',$1,'computer-science')).id", [U.helpMod]);
await expectDenied("unknown area refused", U.superadmin, "select public.admin_assign_moderator('made_up',$1)", [U.helpMod]);
await expectOk("superadmin assigns opportunities moderator", U.superadmin, "select public.admin_assign_moderator('opportunities',$1)", [U.resMod]);
r = await as(U.superadmin, "select area_id, user_email, assigned_by_email, assigned_at from public.admin_list_assignments() where user_id=$1 and area_id='resources'", [U.resMod]);
r.rows?.[0]?.assigned_by_email === "superadmin@cusat.ac.in" && r.rows[0].assigned_at ? ok("list shows who assigned and when") : fail(JSON.stringify(r));
r = await as(U.resMod, "select area_id from public.moderator_assignments order by 1"); r.rows?.map((x) => x.area_id).join() === "opportunities,resources" ? ok("moderator sees only own assignments") : fail(JSON.stringify(r));
r = await as(U.resMod, "select public.my_moderation_access() a"); r.rows?.[0]?.a?.assignments?.length === 2 && r.rows[0].a.is_super_admin === false ? ok("my_moderation_access reports own areas") : fail(JSON.stringify(r));

console.log("2. Area moderators stay in their area");
await expectTrue("Samskara moderator moderates Samskara", U.samMod, "select public.is_samskara_moderator() v");
await expectFalse("Samskara moderator cannot moderate resources", U.samMod, "select public.can_moderate('resources') v");
await expectFalse("Samskara moderator is not a CBT examiner", U.samMod, "select public.cbt_is_examiner() v");
await expectFalse("Samskara moderator cannot edit departments", U.samMod, "select public.can_edit_department('computer-science') v");
await expectFalse("resources moderator is not a Samskara moderator", U.resMod, "select public.is_samskara_moderator() v");
await expectTrue("superadmin moderates everything", U.superadmin, "select public.can_moderate('sahayi') and public.is_samskara_moderator() and public.cbt_is_examiner() v");
await expectTrue("CBT examiner still an examiner", U.examiner, "select public.cbt_is_examiner() v");
await expectTrue("Sahayi assignment makes initiative staff", U.superadmin, "select public.is_initiative_staff('sahayi') v");

const path = `${U.student}/a.jpg`;
await expectOk("student submits Samskara media", U.student, "insert into public.samskara_media (media_type,storage_path,mime_type,size_bytes,caption,alt_text,consent_confirmed) values ('image',$1,'image/jpeg',1000,'Onam fest','Students dancing',true) returning id", [path]);
await expectDenied("resources moderator cannot approve Samskara media", U.resMod, "update public.samskara_media set status='approved' returning *");
await expectOk("Samskara moderator approves media", U.samMod, "update public.samskara_media set status='approved' returning status");
await expectOk("Samskara moderator creates event", U.samMod, "insert into public.events (title, starts_at, status) values ('Onam', now(), 'draft') returning id");
await expectOk("Samskara moderator publishes event", U.samMod, "update public.events set status='published' returning id");
await expectDenied("resources moderator cannot edit events", U.resMod, "update public.events set title='x' returning *");

await db.query("insert into public.resources (title, uploader_id, status, rights_confirmed, file_path) values ('Notes', $1, 'pending', true, $2)", [U.student, `${U.student}/n.pdf`]);
await db.query("insert into storage.objects (bucket_id, name) values ('resources', $1)", [`${U.student}/n.pdf`]);
await expectDenied("Samskara moderator cannot see pending resources", U.samMod, "select * from public.resources where status='pending'");
await expectDenied("Samskara moderator cannot approve resources", U.samMod, "update public.resources set status='published' returning *");
await expectOk("resources moderator sees pending resource", U.resMod, "select id from public.resources where status='pending'");
await expectOk("resources moderator reads the pending file", U.resMod, "select name from storage.objects where bucket_id='resources'");
await expectOk("resources moderator approves", U.resMod, "update public.resources set status='published' returning id");

await db.query("insert into public.opportunities (title, created_by) values ('Scholarship X', $1)", [U.student]);
await expectDenied("student cannot publish own opportunity", U.student, "update public.opportunities set status='published' returning *");
await expectDenied("Samskara moderator cannot publish opportunities", U.samMod, "update public.opportunities set status='published' returning *");
await expectOk("opportunities moderator publishes", U.resMod, "update public.opportunities set status='published', verified=true returning id");

console.log("3. Department coordinators and Academic Helpdesk moderators");
await expectOk("CS coordinator still edits CS", U.coordCS, "insert into public.academic_department_info (department_key, department_name, guidance) values ('computer-science','CS','hi') returning *");
await expectDenied("CS coordinator cannot edit EC", U.coordCS, "insert into public.academic_department_info (department_key, department_name) values ('electronics','EC') returning *");
await expectOk("EC coordinator edits EC", U.coordEC, "insert into public.academic_department_info (department_key, department_name) values ('electronics','EC') returning *");
await expectDenied("EC coordinator cannot edit CS", U.coordEC, "update public.academic_department_info set guidance='x' where department_key='computer-science' returning *");
await expectDenied("coordinator cannot delete their page", U.coordCS, "delete from public.academic_department_info where department_key='computer-science' returning *");
await expectOk("CS helpdesk moderator edits CS", U.helpMod, "update public.academic_department_info set guidance='moderated' where department_key='computer-science' returning *");
await expectDenied("CS helpdesk moderator cannot edit EC", U.helpMod, "update public.academic_department_info set guidance='x' where department_key='electronics' returning *");
await expectDenied("CS helpdesk moderator cannot delete EC", U.helpMod, "delete from public.academic_department_info where department_key='electronics' returning *");
await expectOk("superadmin moves helpdesk moderator to EC", U.superadmin, "select public.admin_change_assignment($1,'electronics')", [helpA.rows[0].id]);
await expectDenied("after the move, CS is no longer editable", U.helpMod, "update public.academic_department_info set guidance='x' where department_key='computer-science' returning *");
await expectOk("after the move, EC helpdesk moderator removes EC page", U.helpMod, "delete from public.academic_department_info where department_key='electronics' returning department_key");

console.log("4. Students");
await expectFalse("student is not a moderator anywhere", U.student, "select public.can_moderate('samskara') or public.can_moderate('resources') or public.is_samskara_moderator() or public.cbt_is_examiner() or public.is_super_admin() v");
await expectDenied("student cannot read the audit log", U.student, "select * from public.moderation_audit_log");
await expectDenied("student cannot remove an assignment", U.student, "select public.admin_remove_assignment($1)", [resA.rows[0].id]);
r = await as(null, "select caption from public.samskara_media"); r.rows?.length === 1 ? ok("anon still sees approved media") : fail(JSON.stringify(r));
r = await as(null, "select title from public.resources"); r.rows?.length === 1 ? ok("anon still sees published resource") : fail(JSON.stringify(r));
r = await as(null, "select title from public.events"); r.rows?.length === 1 ? ok("anon still sees published event") : fail(JSON.stringify(r));
r = await as(U.student2, "select title from public.opportunities"); r.rows?.length === 1 ? ok("students still see published opportunities") : fail(JSON.stringify(r));

console.log("5. Removing an assignment revokes access, including direct requests");
await expectOk("superadmin removes resources moderator", U.superadmin, "select public.admin_remove_assignment($1)", [resA.rows[0].id]);
await db.query("insert into public.resources (title, uploader_id, status, rights_confirmed) values ('More notes', $1, 'pending', true)", [U.student]);
await expectDenied("removed moderator can no longer read pending resources", U.resMod, "select * from public.resources where status='pending'");
await expectDenied("removed moderator can no longer approve (direct update)", U.resMod, "update public.resources set status='published' where status='pending' returning *");
await expectTrue("other area (opportunities) kept", U.resMod, "select public.can_moderate('opportunities') v");
r = await db.query("select count(*)::int n from auth.users where id=$1", [U.resMod]); r.rows[0].n === 1 ? ok("account not deleted") : fail("account gone");
await expectDenied("removing twice reports already removed", U.superadmin, "select public.admin_remove_assignment($1)", [resA.rows[0].id]);
await expectOk("legacy samskara_remove_moderator works for superadmin", U.superadmin, "select public.samskara_remove_moderator($1)", [U.samMod]);
await expectDenied("removed Samskara moderator cannot approve", U.samMod, "update public.samskara_media set status='removed' returning *");
await expectDenied("removed Samskara moderator cannot edit events", U.samMod, "update public.events set title='x' returning *");
await expectTrue("admin keeps Samskara powers (unchanged from 0017)", U.admin, "select public.is_samskara_moderator() v");

console.log("Audit log");
r = await as(U.superadmin, "select action, area_id, actor_email, target_table, target_user_email from public.moderation_audit_log order by id");
const actions = (r.rows ?? []).map((x) => x.action);
for (const a of ["assignment.migrated", "assignment.added", "assignment.changed", "assignment.removed", "media.approved", "event.created", "event.published", "resource.published", "opportunity.published", "department_page.updated", "department_page.removed"]) {
  actions.includes(a) ? ok(`logged ${a}`) : fail(`missing ${a} in ${actions.join(",")}`);
}
r.rows?.find((x) => x.action === "media.approved")?.actor_email === "sammod@cusat.ac.in" ? ok("actor recorded") : fail("actor");
r.rows?.find((x) => x.action === "assignment.removed")?.target_user_email ? ok("affected user recorded") : fail("target user");
r = await db.query("select count(*)::int n from public.moderation_audit_log where action like 'media.created%'"); r.rows[0].n === 0 ? ok("student submission itself not logged as moderation") : fail("submission logged");

await db.exec("reset role");
console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
process.exit(failures ? 1 : 0);
