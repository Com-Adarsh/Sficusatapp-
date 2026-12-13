-- Explore (Student Spots) RLS and moderation tests.
-- Plain SQL: every failed assertion is a RAISE EXCEPTION, so psql with
-- ON_ERROR_STOP=1 exits non-zero. Everything runs in one transaction and is
-- rolled back. Requires migration 20261213100000_explore_spots.sql.
--
-- Users:
--   A = student (owner of most spots)       10000000-0000-0000-0000-0000000000a1
--   B = another student                     10000000-0000-0000-0000-0000000000b1
--   M = Explore staff (admin role)          10000000-0000-0000-0000-0000000000c1
--   N = second Explore staff (admin role)   10000000-0000-0000-0000-0000000000d1

\set ON_ERROR_STOP 1

begin;

-- ---------------------------------------------------------------------------
-- Fixtures (as postgres)
-- ---------------------------------------------------------------------------
insert into auth.users (id, email) values
  ('10000000-0000-0000-0000-0000000000a1', 'explore-a@test.local'),
  ('10000000-0000-0000-0000-0000000000b1', 'explore-b@test.local'),
  ('10000000-0000-0000-0000-0000000000c1', 'explore-m@test.local'),
  ('10000000-0000-0000-0000-0000000000d1', 'explore-n@test.local')
on conflict (id) do nothing;

insert into public.user_roles (user_id, role) values
  ('10000000-0000-0000-0000-0000000000c1', 'admin'),
  ('10000000-0000-0000-0000-0000000000d1', 'admin')
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- T01 Grants: no API role can read owner/reviewer/reporter columns
-- ---------------------------------------------------------------------------
do $t$
declare
  r record;
begin
  for r in
    select * from (values
      ('public.spots', 'owner_id'), ('public.spots', 'reviewed_by'),
      ('public.spot_revisions', 'owner_id'), ('public.spot_revisions', 'reviewed_by'),
      ('public.spot_reviews', 'owner_id'), ('public.spot_reviews', 'reviewed_by'),
      ('public.spot_reports', 'reporter_id'), ('public.spot_reports', 'handled_by'),
      ('public.spot_favorites', 'user_id')
    ) v(tbl, col)
  loop
    if has_column_privilege('anon', r.tbl, r.col, 'SELECT')
       or has_column_privilege('authenticated', r.tbl, r.col, 'SELECT') then
      raise exception 'FAIL T01: % can be read on %', r.col, r.tbl;
    end if;
  end loop;

  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name in ('public_spots', 'public_spot_reviews')
      and column_name in ('owner_id', 'reviewed_by', 'user_id', 'reporter_id')
  ) then
    raise exception 'FAIL T01: a public view exposes an owner/reviewer column';
  end if;

  if has_function_privilege('anon', 'public.explore_moderate_spot(uuid, public.moderation_status, text, boolean, text)', 'EXECUTE')
     or has_function_privilege('anon', 'public.my_spot_submissions()', 'EXECUTE')
     or has_function_privilege('anon', 'public.explore_import_spots(jsonb)', 'EXECUTE')
     or has_function_privilege('authenticated', 'private.explore_rate_hit(text, integer, integer)', 'EXECUTE')
     or has_function_privilege('anon', 'private.explore_is_staff()', 'EXECUTE') then
    raise exception 'FAIL T01: a function is executable by a role that should not have it';
  end if;
  raise notice 'PASS T01 grants hide owner columns and restrict functions';
end
$t$;

-- ---------------------------------------------------------------------------
-- T02 Student submission is pending, owned by the student, slug generated
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"10000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;

insert into public.spots (name, category, description, maps_url)
values ('Chettan Tea Stall', 'tea_snacks', 'Cheap tea and pazhampori near the back gate.',
        'https://maps.app.goo.gl/AbCdEf123');

do $t$
begin
  -- Student cannot submit an approved spot (status is not an insertable column).
  begin
    insert into public.spots (name, category, description, maps_url, status)
    values ('Sneaky', 'hangout', 'Trying to publish without review.', 'https://maps.app.goo.gl/Sneaky1', 'approved');
    raise exception 'FAIL T02: student inserted a spot with status=approved';
  exception when insufficient_privilege then null;
  end;

  -- Student cannot set someone else as owner.
  begin
    insert into public.spots (name, category, description, maps_url, owner_id)
    values ('Spoof', 'hangout', 'Trying to set another owner.', 'https://maps.app.goo.gl/Spoof1',
            '10000000-0000-0000-0000-0000000000b1');
    raise exception 'FAIL T02: student set owner_id on insert';
  exception when insufficient_privilege then null;
  end;

  -- Student cannot mark verified.
  begin
    insert into public.spots (name, category, description, maps_url, verified)
    values ('Verify', 'hangout', 'Trying to self-verify on insert.', 'https://maps.app.goo.gl/Verify1', true);
    raise exception 'FAIL T02: student set verified on insert';
  exception when insufficient_privilege then null;
  end;
  raise notice 'PASS T02a student cannot insert approved/verified/foreign-owned spots';
end
$t$;

reset role;
do $t$
declare
  s record;
begin
  select * into s from public.spots where name = 'Chettan Tea Stall';
  if s.status <> 'pending' then raise exception 'FAIL T02: status is %', s.status; end if;
  if s.owner_id <> '10000000-0000-0000-0000-0000000000a1' then raise exception 'FAIL T02: owner is %', s.owner_id; end if;
  if s.source <> 'student' or s.verified or s.published_at is not null then
    raise exception 'FAIL T02: protected defaults not applied';
  end if;
  if s.slug !~ '^chettan-tea-stall-[0-9a-f]{8}$' then raise exception 'FAIL T02: slug %', s.slug; end if;
  raise notice 'PASS T02b submission is pending and owned by the student';
end
$t$;

-- ---------------------------------------------------------------------------
-- T03 Google Maps link validation
-- ---------------------------------------------------------------------------
do $t$
declare
  bad text;
  good text;
begin
  foreach good in array array[
    'https://maps.app.goo.gl/AbCdEf123',
    'https://maps.app.goo.gl/AbCdEf123?g_st=ic',
    'https://goo.gl/maps/xyz987',
    'https://www.google.com/maps/place/Some+Cafe/@10.04,76.32,17z',
    'https://www.google.com/maps/search/?api=1&query=10.04,76.32',
    'https://google.com/maps?q=cafe',
    'https://www.google.co.in/maps/place/X',
    'https://maps.google.com/?q=10.04,76.32'
  ] loop
    perform good::public.google_maps_url;
  end loop;

  foreach bad in array array[
    'http://maps.app.goo.gl/AbCdEf123',
    'https://evil.example/maps.app.goo.gl/x',
    'https://maps.app.goo.gl.evil.example/x',
    'https://www.google.com/search?q=cafe',
    'https://www.google.com.evil.example/maps/x',
    'javascript:alert(1)//https://maps.app.goo.gl/x',
    'https://maps.app.goo.gl/x y',
    'https://maps.app.goo.gl/"><script>'
  ] loop
    begin
      perform bad::public.google_maps_url;
      raise exception 'FAIL T03: accepted %', bad;
    exception when check_violation then null;
    end;
  end loop;
  raise notice 'PASS T03 only Google Maps links are accepted';
end
$t$;

-- ---------------------------------------------------------------------------
-- T04 Student cannot self-approve or change owner
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"10000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;
do $t$
declare
  sid uuid;
begin
  select id into sid from public.spots where name = 'Chettan Tea Stall';

  begin
    update public.spots set status = 'approved' where id = sid;
    raise exception 'FAIL T04: student changed status';
  exception when insufficient_privilege then null;
  end;

  begin
    update public.spots set owner_id = '10000000-0000-0000-0000-0000000000b1' where id = sid;
    raise exception 'FAIL T04: student changed owner_id';
  exception when insufficient_privilege then null;
  end;

  begin
    perform public.explore_moderate_spot(sid, 'approved');
    raise exception 'FAIL T04: student approved through the RPC';
  exception when insufficient_privilege then null;
  end;

  begin
    perform * from public.explore_moderation_queue();
    raise exception 'FAIL T04: student read the moderation queue';
  exception when insufficient_privilege then null;
  end;
  raise notice 'PASS T04 student cannot self-approve or change owner';
end
$t$;
reset role;

-- ---------------------------------------------------------------------------
-- T05 Four-eyes: staff cannot approve their own submission
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"10000000-0000-0000-0000-0000000000c1","role":"authenticated"}', true);
set local role authenticated;
insert into public.spots (name, category, description, maps_url)
values ('Staff Own Cafe', 'cafe_restaurant', 'Submitted by a moderator for testing.', 'https://maps.app.goo.gl/StaffOwn1');
do $t$
declare
  sid uuid;
begin
  select id into sid from public.spots where name = 'Staff Own Cafe';
  if (select status from public.spots where id = sid) <> 'pending' then
    raise exception 'FAIL T05: staff insert was not forced to pending';
  end if;
  begin
    perform public.explore_moderate_spot(sid, 'approved');
    raise exception 'FAIL T05: staff approved own submission';
  exception when insufficient_privilege then null;
  end;
  raise notice 'PASS T05 staff cannot approve own submission';
end
$t$;

-- M approves A's spot (allowed: different person).
do $t$
begin
  perform public.explore_moderate_spot(
    (select id from public.spots where name = 'Chettan Tea Stall'), 'approved', null, true, 'Back gate, South Kalamassery');
end
$t$;
reset role;

do $t$
declare
  s record;
begin
  select * into s from public.spots where name = 'Chettan Tea Stall';
  if s.status <> 'approved' or s.published_at is null or s.reviewed_by <> '10000000-0000-0000-0000-0000000000c1'
     or not s.verified or s.last_verified_at is null or s.address is null then
    raise exception 'FAIL T05b: approval did not set moderation fields';
  end if;
  raise notice 'PASS T05b approval by another moderator sets moderation fields';
end
$t$;

-- ---------------------------------------------------------------------------
-- T06 Anon sees approved spots only, through table and views, without owner
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
do $t$
declare
  n integer;
begin
  select count(*) into n from public.spots;
  if n <> 1 then raise exception 'FAIL T06: anon sees % spots, expected 1', n; end if;

  select count(*) into n from public.public_spots;
  if n <> 1 then raise exception 'FAIL T06: public_spots has % rows, expected 1', n; end if;

  if (select name from public.public_spots) <> 'Chettan Tea Stall' then
    raise exception 'FAIL T06: wrong spot in public_spots';
  end if;

  begin
    perform owner_id from public.spots;
    raise exception 'FAIL T06: anon read owner_id';
  exception when insufficient_privilege then null;
  end;

  begin
    insert into public.spots (name, category, description, maps_url)
    values ('Anon', 'hangout', 'Anonymous insert attempt.', 'https://maps.app.goo.gl/Anon1');
    raise exception 'FAIL T06: anon inserted a spot';
  exception when insufficient_privilege then null;
  end;

  select count(*) into n from public.site_settings where key = 'explore_enabled';
  if n <> 1 then raise exception 'FAIL T06: anon cannot read explore_enabled'; end if;
  raise notice 'PASS T06 anon sees approved spots only and no owner column';
end
$t$;
reset role;

-- Student B sees approved + own only, never A's pending rows.
select set_config('request.jwt.claims', '{"sub":"10000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
set local role authenticated;
do $t$
declare
  n integer;
begin
  select count(*) into n from public.spots where status <> 'approved';
  if n <> 0 then raise exception 'FAIL T06b: student B sees % non-approved spots', n; end if;
  begin
    perform owner_id from public.spots;
    raise exception 'FAIL T06b: authenticated read owner_id';
  exception when insufficient_privilege then null;
  end;
  raise notice 'PASS T06b other students see approved spots only';
end
$t$;
reset role;

-- ---------------------------------------------------------------------------
-- T07 Edits to an approved spot stay off the live row until re-approved
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"10000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;
do $t$
declare
  sid uuid;
  n integer;
begin
  select id into sid from public.spots where name = 'Chettan Tea Stall';

  -- Direct edit of the approved row changes nothing (RLS filters it out).
  update public.spots set description = 'Edited in place after approval.' where id = sid;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL T07: owner edited an approved spot in place'; end if;

  -- The owner proposes a revision instead.
  insert into public.spot_revisions (spot_id, name, category, description, maps_url)
  values (sid, 'Chettan Tea Stall', 'tea_snacks', 'Now also sells sukhiyan and cutlets.',
          'https://maps.app.goo.gl/AbCdEf123');

  -- A second pending revision for the same spot is refused.
  begin
    insert into public.spot_revisions (spot_id, name, category, description, maps_url)
    values (sid, 'Chettan Tea Stall', 'tea_snacks', 'Second pending revision attempt.',
            'https://maps.app.goo.gl/AbCdEf123');
    raise exception 'FAIL T07: two pending revisions for one spot';
  exception when unique_violation then null;
  end;
  raise notice 'PASS T07a approved spot is not edited in place; revision queued';
end
$t$;
reset role;

-- Student B cannot propose a revision to A's spot.
select set_config('request.jwt.claims', '{"sub":"10000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
set local role authenticated;
do $t$
begin
  begin
    insert into public.spot_revisions (spot_id, name, category, description, maps_url)
    values ((select id from public.spots where name = 'Chettan Tea Stall'),
            'Hijack', 'hangout', 'Someone else editing this spot.', 'https://maps.app.goo.gl/Hijack1');
    raise exception 'FAIL T07: non-owner proposed a revision';
  exception when insufficient_privilege then null;
  end;
  raise notice 'PASS T07b non-owner cannot propose a revision';
end
$t$;
reset role;

-- While the revision is pending, the public still sees the approved text.
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
do $t$
begin
  if (select description from public.public_spots where name = 'Chettan Tea Stall')
     <> 'Cheap tea and pazhampori near the back gate.' then
    raise exception 'FAIL T07c: live text changed before the revision was approved';
  end if;
  raise notice 'PASS T07c approved version stays live while the edit is pending';
end
$t$;
reset role;

-- N approves the revision; the live row updates and stays approved.
select set_config('request.jwt.claims', '{"sub":"10000000-0000-0000-0000-0000000000d1","role":"authenticated"}', true);
set local role authenticated;
do $t$
begin
  perform public.explore_moderate_revision(
    (select id from public.spot_revisions where status = 'pending' limit 1), 'approved');
end
$t$;
reset role;

do $t$
declare
  s record;
begin
  select * into s from public.spots where name = 'Chettan Tea Stall';
  if s.description <> 'Now also sells sukhiyan and cutlets.' or s.status <> 'approved' then
    raise exception 'FAIL T07d: revision approval did not update the live spot';
  end if;
  raise notice 'PASS T07d approved revision replaces the live text';
end
$t$;

-- ---------------------------------------------------------------------------
-- T08 Rejected submission edited by its owner goes back to pending
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"10000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;
insert into public.spots (name, category, description, maps_url)
values ('Reject Me', 'hidden_gem', 'Description that will be rejected.', 'https://maps.app.goo.gl/Reject1');
reset role;

select set_config('request.jwt.claims', '{"sub":"10000000-0000-0000-0000-0000000000c1","role":"authenticated"}', true);
set local role authenticated;
do $t$
begin
  begin
    perform public.explore_moderate_spot((select id from public.spots where name = 'Reject Me'), 'rejected');
    raise exception 'FAIL T08: rejected without a reason';
  exception when invalid_parameter_value then null;
  end;
  perform public.explore_moderate_spot((select id from public.spots where name = 'Reject Me'), 'rejected', 'Needs the exact location');
end
$t$;
reset role;

select set_config('request.jwt.claims', '{"sub":"10000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;
do $t$
declare
  r record;
begin
  update public.spots set maps_url = 'https://maps.app.goo.gl/Reject2' where name = 'Reject Me';
  select * into r from public.my_spot_submissions() where name = 'Reject Me';
  if r.status <> 'pending' or r.rejection_reason is not null then
    raise exception 'FAIL T08: edited rejected spot is %', r.status;
  end if;
  raise notice 'PASS T08 editing a rejected spot re-queues it';
end
$t$;
reset role;

-- ---------------------------------------------------------------------------
-- T09 Reviews: one per user per spot, only on approved spots, moderated
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"10000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
set local role authenticated;
do $t$
declare
  approved_id uuid;
  pending_id uuid;
begin
  select id into approved_id from public.spots where name = 'Chettan Tea Stall';

  insert into public.spot_reviews (spot_id, rating, body) values (approved_id, 4, 'Good tea, quick service.');

  begin
    insert into public.spot_reviews (spot_id, rating, body) values (approved_id, 1, 'Second review attempt.');
    raise exception 'FAIL T09: second review by the same user';
  exception when unique_violation then null;
  end;

  begin
    insert into public.spot_reviews (spot_id, rating, body) values (approved_id, 6, 'Out of range.');
    raise exception 'FAIL T09: rating 6 accepted';
  exception when check_violation then null;
  end;
  raise notice 'PASS T09a one review per user per spot, rating 1-5';
end
$t$;

reset role;

-- Reviews on spots that are not approved are refused. The pending spot id is
-- looked up as postgres because student B cannot see pending spots.
select set_config('test.pending_spot', (select id::text from public.spots where name = 'Staff Own Cafe'), true);
select set_config('request.jwt.claims', '{"sub":"10000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
set local role authenticated;
do $t$
begin
  begin
    insert into public.spot_reviews (spot_id, rating, body)
    values (current_setting('test.pending_spot')::uuid, 5, 'Reviewing a pending spot.');
    raise exception 'FAIL T09b: reviewed a spot that is not approved';
  exception when insufficient_privilege then null;
  end;
  raise notice 'PASS T09b reviews only on approved spots';
end
$t$;
reset role;

select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
do $t$
begin
  if exists (select 1 from public.public_spot_reviews) then
    raise exception 'FAIL T09c: pending review is public';
  end if;
  raise notice 'PASS T09c pending reviews are not public';
end
$t$;
reset role;

-- ---------------------------------------------------------------------------
-- T10 Favorites are self-only; reports are insert-only for students
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"10000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;
insert into public.spot_favorites (spot_id) select id from public.spots where name = 'Chettan Tea Stall';
insert into public.spot_reports (spot_id, reason, details)
select id, 'wrong_info', 'Closes at 7 pm now.' from public.spots where name = 'Chettan Tea Stall';
do $t$
begin
  if (select count(*) from public.spot_reports) <> 0 then
    raise exception 'FAIL T10: student can read reports';
  end if;
  raise notice 'PASS T10a student can report but not read reports';
end
$t$;
reset role;

select set_config('request.jwt.claims', '{"sub":"10000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
set local role authenticated;
do $t$
begin
  if (select count(*) from public.spot_favorites) <> 0 then
    raise exception 'FAIL T10: student B sees A''s favourites';
  end if;
  begin
    insert into public.spot_favorites (user_id, spot_id)
    select '10000000-0000-0000-0000-0000000000a1', id from public.spots where name = 'Chettan Tea Stall';
    raise exception 'FAIL T10: favourite created for another user';
  exception when insufficient_privilege then null;
  end;
  raise notice 'PASS T10b favourites are self-only';
end
$t$;
reset role;

select set_config('request.jwt.claims', '{"sub":"10000000-0000-0000-0000-0000000000c1","role":"authenticated"}', true);
set local role authenticated;
do $t$
begin
  if (select count(*) from public.spot_reports) <> 1 then
    raise exception 'FAIL T10c: staff cannot read reports';
  end if;
  raise notice 'PASS T10c staff can read reports';
end
$t$;
reset role;

-- ---------------------------------------------------------------------------
-- T11 Volunteer import: pending, flagged, importer cannot approve
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"10000000-0000-0000-0000-0000000000c1","role":"authenticated"}', true);
set local role authenticated;
do $t$
declare
  n integer;
begin
  n := public.explore_import_spots(jsonb_build_array(
    jsonb_build_object('name', 'Imported Juice Shop', 'category', 'tea_snacks',
                       'description', 'Fresh juice, volunteer reported.',
                       'maps_url', 'https://maps.app.goo.gl/Juice1', 'address', 'Pathadipalam'),
    jsonb_build_object('name', 'Imported Salon', 'category', 'salon_parlour',
                       'description', 'Haircut for students at a fair price.',
                       'maps_url', 'https://www.google.com/maps/place/Salon')
  ));
  if n <> 2 then raise exception 'FAIL T11: imported % rows', n; end if;

  begin
    perform public.explore_moderate_spot((select id from public.spots where name = 'Imported Juice Shop'), 'approved');
    raise exception 'FAIL T11: importer approved own import';
  exception when insufficient_privilege then null;
  end;
end
$t$;
reset role;

do $t$
begin
  if exists (select 1 from public.spots where name like 'Imported %'
             and (status <> 'pending' or source <> 'volunteer_import')) then
    raise exception 'FAIL T11: imported rows are not pending volunteer imports';
  end if;
  raise notice 'PASS T11 imports are pending and need a second moderator';
end
$t$;

-- ---------------------------------------------------------------------------
-- T12 Per-user pending quota (5)
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"10000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
set local role authenticated;
do $t$
declare
  i integer;
begin
  for i in 1..5 loop
    insert into public.spots (name, category, description, maps_url)
    values ('Quota ' || i, 'hangout', 'Quota test spot number ' || i, 'https://maps.app.goo.gl/Quota' || i);
  end loop;
  begin
    insert into public.spots (name, category, description, maps_url)
    values ('Quota 6', 'hangout', 'Quota test spot number 6', 'https://maps.app.goo.gl/Quota6');
    raise exception 'FAIL T12: sixth pending spot accepted';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;
  raise notice 'PASS T12 at most 5 pending spots per student';
end
$t$;
reset role;

rollback;
