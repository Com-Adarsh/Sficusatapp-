// Policy tests for migration 0019 (student profile setup) in PGlite.
//   npm i --no-save @electric-sql/pglite
//   node supabase/tests/0019_profile_setup.test.mjs
// Runs against both shapes of public.profiles: the repo's 0001 table and
// production's (text ids, academic columns already present, an extra policy).
import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";

const dir = new URL("../migrations/", import.meta.url).pathname;
const read = (f) => fs.readFileSync(dir + f, "utf8");
let failures = 0;
const ok = (m) => console.log("  ok  " + m);
const fail = (m) => { failures++; console.log("  FAIL " + m); };

const S1 = "00000000-0000-0000-0000-0000000000e1";
const S2 = "00000000-0000-0000-0000-0000000000e2";

const BASE = `
create role anon nologin; create role authenticated nologin;
create schema auth; create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to anon, authenticated; grant usage on schema public to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;
create schema if not exists private;`;

const REPO_TABLE = `
create table public.profiles (
 id uuid primary key references auth.users(id) on delete cascade,
 full_name text, department_id uuid, programme_id uuid, year_of_study int,
 language text not null default 'en', verified_cusat boolean not null default false,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now());
alter table public.profiles enable row level security;
create policy "users can read own profile" on public.profiles for select using (auth.uid() = id);
grant select, insert, update, delete on public.profiles to anon, authenticated;`;

const PROD_TABLE = `
create table public.profiles (
 id uuid primary key references auth.users(id) on delete cascade,
 full_name text, department_id text, programme_id text, year_of_study smallint, semester smallint,
 scheme text, campus text, student_id text,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now());
alter table public.profiles enable row level security;
create policy "anyone can read profiles" on public.profiles for select using (true);
grant select, insert, update, delete on public.profiles to anon, authenticated;`;

async function run(label, table) {
  console.log(`\n# ${label}`);
  const db = new PGlite();
  await db.exec(BASE + table);
  for (const id of [S1, S2]) await db.query("insert into auth.users (id, email) values ($1,'x')", [id]);
  try {
    await db.exec(read("0011_profile_roll_numbers.sql"));
    await db.exec(read("0019_profile_setup.sql"));
    await db.exec(read("0019_profile_setup.sql"));
    ok("migration applies twice");
  } catch (e) { fail("MIGRATION ERROR " + e.message); return; }

  async function as(user, q, p = []) {
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user ?? ""]);
    await db.exec(user ? "set role authenticated" : "set role anon");
    try { return { rows: (await db.query(q, p)).rows }; }
    catch (e) { return { error: e.message }; }
    finally { await db.exec("reset role"); }
  }

  // S2 already has a row from signup with a roll number.
  await db.query("insert into public.profiles (id, full_name, roll_number) values ($1,'Other Student','22CS2')", [S2]);

  let r = await as(S1, "insert into public.profiles (id, full_name, department_id, programme_id, semester, scheme) values ($1,'First Student','computer-science','btech-cse',3,'2019') returning id", [S1]);
  r.rows?.length === 1 ? ok("first-time student creates own profile") : fail("create own: " + JSON.stringify(r));
  r = await as(S1, "select id, department_id, semester from public.profiles");
  r.rows?.length === 1 && r.rows[0].id === S1 ? ok("student reads only own row") : fail("read own: " + JSON.stringify(r));
  r = await as(S1, "update public.profiles set semester = 4, year_of_study = 2, campus = 'Main' where id = $1 returning semester", [S1]);
  r.rows?.[0]?.semester === 4 ? ok("student updates own profile") : fail("update own: " + JSON.stringify(r));
  r = await as(S1, "update public.profiles set roll_number = '22CS1' where id = $1 returning roll_number", [S1]);
  r.rows?.[0]?.roll_number === "22CS1" ? ok("student adds missing roll number") : fail("set roll: " + JSON.stringify(r));
  r = await as(S1, "update public.profiles set roll_number = '22CS9' where id = $1", [S1]);
  r.error ? ok("roll number locked once on file") : fail("roll changed");
  r = await as(S1, "update public.profiles set roll_number = '22 cs 2' where id = $1", [S1]);
  r.error ? ok("cannot take another student's roll number") : fail("duplicate roll allowed");

  r = await as(S1, "update public.profiles set semester = 1 where id = $1 returning id", [S2]);
  r.rows?.length === 0 ? ok("cannot update another student's profile") : fail("updated other: " + JSON.stringify(r));
  r = await as(S1, "select * from public.profiles where id = $1", [S2]);
  r.rows?.length === 0 ? ok("cannot read another student's profile") : fail("read other: " + JSON.stringify(r));
  r = await as(S1, "insert into public.profiles (id, full_name) values ($1,'Spoof')", [S2]);
  r.error ? ok("cannot create a profile for someone else") : fail("insert other allowed");
  r = await as(S1, "update public.profiles set id = $2 where id = $1", [S1, S2]);
  r.error ? ok("cannot move row to another id") : fail("id change allowed");
  r = await as(S1, "update public.profiles set created_at = now() - interval '1 year' where id = $1", [S1]);
  r.error ? ok("cannot write timestamps directly") : fail("timestamp write allowed");
  r = await as(S1, "delete from public.profiles where id = $1 returning id", [S1]);
  r.error || r.rows?.length === 0 ? ok("students cannot delete profiles") : fail("delete allowed");

  r = await as(S1, "update public.profiles set semester = 11 where id = $1", [S1]);
  r.error ? ok("semester out of range rejected") : fail("semester 11 allowed");
  r = await as(S1, "update public.profiles set scheme = 'abc' where id = $1", [S1]);
  r.error ? ok("unknown scheme rejected") : fail("scheme abc allowed");
  r = await as(S1, "update public.profiles set full_name = repeat('x', 200) where id = $1", [S1]);
  r.error ? ok("over-long name rejected") : fail("long name allowed");

  r = await as(null, "select * from public.profiles");
  r.error || r.rows?.length === 0 ? ok("anon cannot read profiles") : fail("anon read " + JSON.stringify(r));
  r = await as(null, "insert into public.profiles (id) values ($1)", [S1]);
  r.error ? ok("anon cannot write profiles") : fail("anon insert");

  const pol = await db.query("select policyname from pg_policies where tablename = 'profiles' order by 1");
  const names = pol.rows.map((x) => x.policyname);
  names.length === 3 && !names.includes("anyone can read profiles") ? ok("only own-row policies remain") : fail("policies: " + names.join(", "));

  const ts = await db.query("select updated_at > created_at as bumped from public.profiles where id = $1", [S1]);
  ts.rows[0]?.bumped ? ok("updated_at bumped on update") : fail("updated_at not bumped");
  await db.close();
}

await run("repo shape (0001 table)", REPO_TABLE);
await run("production shape", PROD_TABLE);
console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
process.exit(failures ? 1 : 0);
