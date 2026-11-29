do $preflight$
declare
  spec record;
  missing text[];
  n bigint;
  blockers text := '';
begin
  for spec in select * from (values
    ('opportunity_bookmarks', array['opportunity_id', 'user_id', 'created_at']),
    ('competition_registrations', array['id', 'competition_id', 'user_id', 'team_name', 'status', 'created_at']),
    ('gallery_items', array['id', 'album_id', 'media_url', 'caption', 'consent_confirmed', 'status', 'created_at']),
    ('volunteer_signups', array['id', 'user_id', 'area', 'availability', 'status', 'created_at']),
    ('competitions', array['id', 'event_id', 'title', 'rules', 'registration_deadline', 'mode', 'status', 'created_by', 'created_at']),
    ('gallery_albums', array['id', 'title', 'description', 'event_id', 'status', 'created_by', 'created_at']),
    ('opportunities', array['id', 'title', 'category', 'organisation', 'description', 'eligibility', 'deadline', 'location', 'amount', 'apply_url', 'tags', 'verified', 'status', 'created_by', 'created_at', 'updated_at']),
    ('announcements', array['id', 'title', 'body', 'category', 'source_url', 'pinned', 'status', 'published_at', 'created_by', 'created_at', 'updated_at']),
    ('magazine_issues', array['id', 'title', 'issue_label', 'pdf_url', 'cover_url', 'published_at', 'status', 'created_by', 'created_at']),
    ('events', array['id', 'title', 'description', 'starts_at', 'ends_at', 'venue', 'category', 'status', 'registration_url', 'created_by', 'created_at'])
  ) as t(tbl, cols) loop
    if to_regclass('public.' || spec.tbl) is null then continue; end if;
    select array_agg(c) into missing from unnest(spec.cols) as c
    where not exists (select 1 from information_schema.columns
      where table_schema = 'public' and table_name = spec.tbl and column_name = c);
    if missing is null then continue; end if;
    execute format('select count(*) from public.%I', spec.tbl) into n;
    if n > 0 then
      blockers := blockers || format(E'\n  %s (%s rows) is missing: %s', spec.tbl, n, array_to_string(missing, ', '));
    end if;
  end loop;
  if blockers <> '' then
    raise exception 'Nothing changed. These tables hold data but have a different shape:%', blockers;
  end if;
  for spec in select * from (values
    ('opportunity_bookmarks', array['opportunity_id', 'user_id', 'created_at']),
    ('competition_registrations', array['id', 'competition_id', 'user_id', 'team_name', 'status', 'created_at']),
    ('gallery_items', array['id', 'album_id', 'media_url', 'caption', 'consent_confirmed', 'status', 'created_at']),
    ('volunteer_signups', array['id', 'user_id', 'area', 'availability', 'status', 'created_at']),
    ('competitions', array['id', 'event_id', 'title', 'rules', 'registration_deadline', 'mode', 'status', 'created_by', 'created_at']),
    ('gallery_albums', array['id', 'title', 'description', 'event_id', 'status', 'created_by', 'created_at']),
    ('opportunities', array['id', 'title', 'category', 'organisation', 'description', 'eligibility', 'deadline', 'location', 'amount', 'apply_url', 'tags', 'verified', 'status', 'created_by', 'created_at', 'updated_at']),
    ('announcements', array['id', 'title', 'body', 'category', 'source_url', 'pinned', 'status', 'published_at', 'created_by', 'created_at', 'updated_at']),
    ('magazine_issues', array['id', 'title', 'issue_label', 'pdf_url', 'cover_url', 'published_at', 'status', 'created_by', 'created_at']),
    ('events', array['id', 'title', 'description', 'starts_at', 'ends_at', 'venue', 'category', 'status', 'registration_url', 'created_by', 'created_at'])
  ) as t(tbl, cols) loop
    if to_regclass('public.' || spec.tbl) is null then continue; end if;
    if exists (select 1 from unnest(spec.cols) as c
      where not exists (select 1 from information_schema.columns
        where table_schema = 'public' and table_name = spec.tbl and column_name = c)) then
      execute format('drop table public.%I cascade', spec.tbl);
    end if;
  end loop;
end
$preflight$;
