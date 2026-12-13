# Explore (Student Spots) — Stage 0 design

Status: **DESIGN ONLY. No code, SQL or migration exists yet.** Stage 1 starts only after Adarsh approves this document.

- Branch: `explore-spots`, created from `origin/phase2-safety-reconciliation` at `abe3efa`.
- Production is read-only for this work: no Vercel changes, no Supabase project touched (`uzfgyojiiqasohlozsyx` and `jwhyesglviptvklrclll` are both on the `scripts/assert-dev-supabase.ts` block list and stay untouched).
- Push budget: 2 pushes in total across all stages. Stage 0 uses **none** (this file is delivered through the project files and is committed together with Stage 1).
- Every SQL function uses tagged dollar quotes (`$fn$ … $fn$`, `$do$ … $do$`), never bare `$$`. `scripts/check-sql-dollar-tags.mjs` already enforces this in CI.

MVP scope (from Adarsh's plan): directory with search and category/price filters, detail page with a Google Maps link, and a signed-in "suggest a spot" form that goes to moderation. Favourites, reviews, photos, reports and a map view are designed here so the schema does not need a rework, but ship **after** the MVP. Events, communities and study spaces are out of scope (they belong to Samskara and Updates).

---

## 0. Findings from the current codebase that shape this design

1. **`phase2-safety-reconciliation` and `main` have diverged.** `main` (what is deployed) has 66 commits the Phase 2 branch lacks, and Phase 2 has 248 commits `main` lacks. They also use two different authorization models:
   - Phase 2 branch: timestamped migrations, `public.user_role` enum, `private.has_role('moderator' | 'admin')`.
   - `main`: numbered migrations `0013`–`0020`, per-area moderators (`public.moderation_areas`, `public.moderator_assignments`, `public.can_moderate(area, dept)`, `public.is_app_admin()`, `public.is_super_admin()`).
   
   `main` also has things the Phase 2 branch does not: `app/sitemap.ts`, `app/components/Turnstile.tsx`, `lib/turnstile.ts`, `/admin/moderators`, the design system, and a `/support/helpdesk/spots` page that already shows an empty state and files suggestions as helpdesk tickets (`category = 'spot_listing'`). Explore must be written against whichever lineage actually reaches production. Section 2.1 makes the staff check work on both; Section 10 lists this as the first open question.
2. **`main`'s Turnstile helper fails open.** `lib/turnstile.ts` returns `{ ok: true }` when `TURNSTILE_SECRET_KEY` is unset. Explore needs a fail-closed variant (Section 7).
3. **`next-intl` is installed but not wired** on either branch (no `messages/`, no `i18n/request.ts`, no `useTranslations` call). Explore adds a minimal setup scoped to its own namespace (Section 9).
4. **`PageShell` already renders the single `<main>`** (`app/components/PageShell.tsx`). Explore pages must not add another `<main>`. `scripts/check-landmarks.mjs` on `main` checks this.
5. **Possible existing bug to confirm with `scripts/local-test.sh`:** `public.public_issues` is `security_invoker=true`, and the hardening migration revokes anon `SELECT` on `public.issues`. An invoker view needs the caller to have base-table privileges, so anon reads of `public_issues` may now fail with "permission denied". Explore avoids this pattern by using column-level grants (Section 1.7).
6. **The shared hardening trigger hardcodes table names** for re-moderation (`resources, opportunities, helpdesk_entries, issues`) and does not protect `last_verified_at`. Explore gets its own trigger functions instead of editing the shared one (Section 2.2), so the Phase 2 migrations stay exactly as reviewed.

---

## 1. Tables

All tables live in `public`, have RLS enabled and forced, and get `created_at timestamptz not null default now()` and `updated_at` maintained by a trigger.

### 1.1 Enums

```text
public.spot_category    = tea_snacks | cafe_restaurant | study_work | hangout | hidden_gem
public.spot_price_band  = budget | moderate | expensive
public.spot_report_reason = wrong_info | closed_permanently | spam_or_advert | personal_info | offensive | unsafe_place | takedown_request | other
public.spot_report_status = open | actioned | dismissed
```

Moderation status reuses the existing `public.moderation_status` enum (`pending | approved | rejected`), so the existing vocabulary and dashboards stay consistent. A takedown is `rejected` with a `rejection_reason`.

### 1.2 `public.spots`

| Column | Type | Notes |
|---|---|---|
| id | uuid pk default gen_random_uuid() | |
| slug | text not null unique | `^[a-z0-9]+(-[a-z0-9]+)*$`, 3–80 chars. Generated server-side from name + area; staff can edit. |
| name | text not null | 2–80 chars |
| category | spot_category not null | |
| description | text | ≤ 600 chars |
| area | text not null | locality, 2–80 chars |
| latitude | numeric(9,6) | -90..90; both-or-neither check with longitude |
| longitude | numeric(9,6) | -180..180 |
| maps_url | text **generated always as (…) stored** | Built from lat/lng only (Section 5). Users can never store an arbitrary link. Null when lat/lng are null. |
| distance_km | numeric(6,2) | Distance from campus, maintained by trigger (Section 4). Null until campus coordinates are set. |
| price_band | spot_price_band | |
| opening_hours | text | ≤ 200 chars, free text |
| hours_valid_until | date | "these hours are correct until", from the volunteer form |
| status | moderation_status not null default 'pending' | protected |
| verified | boolean not null default false | protected. True = a moderator visited or checked. Drives the "Verified" vs "Student recommended" badge. |
| owner_id | uuid not null default auth.uid() references auth.users on delete set null | protected, never exposed publicly |
| source | text not null default 'student' check in ('student','volunteer_import') | protected |
| last_verified_at | timestamptz | protected |
| published_at | timestamptz | protected, set on approval, cleared on re-queue |
| reviewed_by / reviewed_at / rejection_reason | uuid / timestamptz / text | protected |

Indexes: `(status, category)`, `(status, price_band)`, `(status, distance_km)`, trigram or `to_tsvector('simple', name || ' ' || area || ' ' || coalesce(description,''))` GIN for search, `owner_id` (FK index; the advisors flag unindexed FKs).

Per-user quota trigger: a non-staff user may have at most **5 pending spots** at once. This holds even if someone calls PostgREST directly and skips Turnstile.

### 1.3 `public.spot_photos` (post-MVP)

`id, spot_id → spots on delete cascade, owner_id default auth.uid(), storage_bucket, storage_path, sha256 text not null unique, original_sha256 text not null, mime text check in ('image/webp'), width, height, bytes, alt_text ≤ 140, status moderation_status default 'pending', reviewed_by, reviewed_at, rejection_reason`.

Rows are only ever inserted by the server upload route with the service client (Section 6). Users have no direct INSERT.

### 1.4 `public.spot_reviews` (post-MVP)

`id, spot_id → spots on delete cascade, owner_id default auth.uid(), rating smallint not null check 1..5, body text check length ≤ 500, status moderation_status default 'pending', reviewed_by, reviewed_at, rejection_reason`, **unique (spot_id, owner_id)**. Reviews may only be written for approved spots (WITH CHECK). Editing an approved review re-queues it.

### 1.5 `public.spot_favorites` (post-MVP)

`user_id uuid default auth.uid(), spot_id → spots on delete cascade, created_at`, primary key `(user_id, spot_id)`.

### 1.6 `public.spot_reports` (post-MVP)

`id, spot_id → spots on delete cascade, review_id → spot_reviews null, photo_id → spot_photos null, reporter_id default auth.uid(), reason spot_report_reason, details ≤ 500, status spot_report_status default 'open', handled_by, handled_at`. Quota: 20 reports per user per day (trigger).

### 1.7 Public views and the owner_id rule

Rule: **no anon or authenticated role holds a column privilege on `owner_id`, `reviewed_by` or `reporter_id`.** This is enforced with column-level grants, not only by the views:

```text
revoke all on public.spots from anon, authenticated;
grant select (id, slug, name, category, description, area, latitude, longitude, maps_url,
              distance_km, price_band, opening_hours, hours_valid_until, status, verified,
              last_verified_at, published_at, created_at, updated_at)
  on public.spots to anon, authenticated;
grant insert (name, category, description, area, latitude, longitude, price_band,
              opening_hours, hours_valid_until, slug) on public.spots to authenticated;
grant update (same content columns) on public.spots to authenticated;
```

Because `owner_id` is not granted, the client must insert with `Prefer: return=minimal` or `select('id,slug')`, and `owner_id` comes from its `default auth.uid()` plus the WITH CHECK.

Views (`security_invoker = true`, `security_barrier = true`, select only granted columns, so they work for anon):

- `public.public_spots`: approved spots plus `rating_avg`, `rating_count` (from approved reviews) and `cover_photo_path` (first approved photo). No owner column.
- `public.public_spot_reviews`: `id, spot_id, rating, body, created_at` for approved reviews of approved spots. No author, matching "anonymous reviews" in the plan.

Owner and staff reads that need private columns go through SECURITY DEFINER RPCs with `search_path = ''`, `revoke all … from public, anon`, `grant execute … to authenticated`, and an internal role check:

- `public.my_spot_submissions()`: caller's own spots, reviews and their status and rejection reason.
- `public.explore_moderation_queue(kind text)`: staff only. Pending spots, photos, reviews and open reports.
- `public.explore_moderate(kind text, id uuid, decision moderation_status, reason text, verified boolean)`: staff only, sets `reviewed_by = auth.uid()`, `reviewed_at`, `published_at`, `last_verified_at` when verified, and writes the existing audit log.

---

## 2. RLS matrix

### 2.1 Who is "staff" for Explore

One helper, `private.explore_is_staff()` (`stable`, `security definer`, `search_path = ''`, no EXECUTE for anon), so every policy names a single function. The migration picks its body at apply time:

- If `public.can_moderate(text, text)` exists (the `main`/0020 lineage): `public.can_moderate('explore') or public.is_app_admin()`. The migration also inserts `('explore', 'Explore', 'Review student spot suggestions, photos, reviews and reports.', 'area', '/admin/explore', 90)` into `public.moderation_areas`, so superadmins assign Explore moderators at `/admin/moderators` like every other area.
- Otherwise (Phase 2 lineage only): `private.has_role('moderator') or private.has_role('admin')`, matching the existing hardening.

A trusted-path exemption mirrors `20261122123000_phase2_trigger_exemptions.sql`: triggers allow `auth.role() = 'service_role'`.

### 2.2 Matrix

Self = `auth.uid()` owner. Staff = `private.explore_is_staff()`. "—" = no policy and no grant (denied).

| Table | SELECT (USING) | INSERT WITH CHECK | UPDATE USING | UPDATE WITH CHECK | DELETE |
|---|---|---|---|---|---|
| spots | anon: `status='approved'`. authenticated: approved, or Self, or Staff (columns limited per 1.7) | Staff: any. Non-staff: `owner_id = auth.uid() and status = 'pending' and verified = false` | Self or Staff | Staff: any. Non-staff: `owner_id = auth.uid() and status in ('pending')` (an approved row arrives here already re-queued by the trigger) | Staff only. Owner may delete own **pending** row. |
| spot_photos | anon/authenticated: none on table; public reads go through `public_spots.cover_photo_path` and the public bucket. Staff via RPC | — (service route only) | — | — | Staff; owner may delete own pending photo |
| spot_reviews | anon: none (view only). authenticated: Self or Staff (columns limited) | Non-staff: `owner_id = auth.uid() and status = 'pending'` and the spot is approved. Staff: any | Self or Staff | Non-staff: `owner_id = auth.uid() and status = 'pending'` | Self or Staff |
| spot_favorites | Self | `user_id = auth.uid()` and the spot is approved | — | — | Self |
| spot_reports | Staff only (users cannot read reports, not even their own) | authenticated: `reporter_id = auth.uid()`; anon: — | Staff | Staff | Staff |

Triggers (new, Explore-only, all `security definer`, `search_path = ''`):

- `private.explore_guard_insert()` on spots, spot_reviews: for non-staff, force `status='pending'`, `verified=false`, `source='student'`, clear `reviewed_by, reviewed_at, published_at, last_verified_at, rejection_reason`, force `owner_id = auth.uid()`. Enforce per-user quotas.
- `private.explore_guard_update()` on spots, spot_reviews: for non-staff, reject changes to `owner_id, status, verified, source, reviewed_by, reviewed_at, published_at, last_verified_at, rejection_reason, slug`. If the old row was `approved` and any content column changed, set `status='pending'`, `published_at=null`, `verified=false` (re-moderation). A rejected row edited by its owner also goes back to pending, so students can fix and resubmit.
- `private.explore_distance()` on spots: recompute `distance_km` (Section 4).

Four-eyes rule (proposed, see open questions): `explore_moderate` refuses to approve a row whose `owner_id` is the caller, unless the caller is a superadmin. This matters for volunteer imports, where the importing admin is the owner.

---

## 3. Routes

All pages render inside `PageShell` (which owns the only `<main>`), use the design-system classes (`hero compact`, `section`, `card`, `chip`, `empty`, `FeatureIcon name="spots"`), and have loading, empty and error states. No hardcoded spots anywhere.

| Route | Kind | Notes |
|---|---|---|
| `/explore` | Server page | Landing: short intro, category tiles, the disclaimer, link to the directory and the suggest form. |
| `/explore/spots` | Server page + small client filter island | Search (`q`), `category`, `price`, `sort=distance|newest|rating` as URL params, so results are linkable and work without JS. Paginated, 24 per page. Reads `public_spots`. |
| `/explore/spots/[slug]` | Server page | `notFound()` unless approved. Badge "Verified" (only when `verified`) or "Student recommended". Shows `last_verified_at` and "hours correct until". Maps buttons (Section 5). Report button (post-MVP). |
| `/explore/spots/suggest` | Server page, client form | `requireUser('/explore/spots/suggest')`. Turnstile. Posts to `POST /api/explore/spots`. Shows "My suggestions" from `my_spot_submissions()`. |
| `/admin/explore` | Server page under the existing admin layout | Tabs: Spots, Photos, Reviews, Reports, Import. Guard: Explore staff. `robots: noindex`. |
| `/support/helpdesk/spots` | Redirect | Permanent (308) redirect to `/explore/spots` in `next.config.ts` `redirects()`. Any existing helpdesk tickets with `category='spot_listing'` are moved over by an admin through the import path, not automatically. |

API routes (Node runtime): `POST /api/explore/spots`, `POST /api/explore/photos`, `POST /api/explore/reviews`, `POST /api/explore/reports`, `POST /api/explore/import` (staff). Each does: auth check, Turnstile (strict), rate limit, zod validation, then the insert with the **user's** Supabase client so RLS and the guard triggers apply. Only the photo route uses the service client, and only after its own checks.

### 3.1 Metadata, canonical, indexing

Each page exports `generateMetadata` with its own `alternates.canonical` (`/explore`, `/explore/spots`, `/explore/spots/<slug>`). Filtered directory URLs canonicalise to `/explore/spots`. The root layout on `main` already sets `metadataBase`.

`robots` per page:
- `explore_enabled` not `'true'` → `{ index: false, follow: false }` on every Explore page.
- `explore_enabled = 'true'` → index `/explore`, `/explore/spots`, and approved detail pages. `/explore/spots/suggest` and `/admin/explore` are always noindex.

`app/sitemap.ts` becomes `async`: it reads `explore_enabled` and, only when it is `'true'`, appends `/explore`, `/explore/spots` and one URL per approved spot (`lastModified = updated_at`). Navigation links (header, dock, helpdesk page) also render only when the flag is on.

The flag is read server-side by `lib/explore/settings.ts` from `site_settings` with the anon key, cached for 5 minutes (`revalidate: 300`, tag `explore-settings`).

### 3.2 Switching Explore on

Adarsh's rule: switch on once there are **20 or more approved spots**.

1. Check the count in the SQL editor: `select count(*) from public.spots where status = 'approved';`
2. Flip the flag (the row is public so the anon key can read it):
   ```sql
   update public.site_settings set value = 'true', is_public = true, updated_at = now()
   where key = 'explore_enabled';
   ```
3. Within 5 minutes pages become indexable, the sitemap includes them, and the nav shows Explore. Turning it off is the same statement with `'false'`.

The Stage 1 migration seeds the row as `('explore_enabled', 'false', is_public = true)` with `on conflict do nothing`. An admin settings form can come later; the SQL editor is the documented path for now. **Dependency:** `site_settings.is_public` is added by the Phase 2 hardening migration. If Explore ships on a lineage without it, the Explore migration adds the column with `if not exists`.

---

## 4. Distance from campus

- Campus coordinates come from `site_settings` rows `campus_latitude` and `campus_longitude`, set by an admin. **This design does not include any coordinates.** The migration inserts both keys with `value = null`. While either is null, `distance_km` stays null, distance sorting is hidden and the UI says nothing about distance.
- `private.haversine_km(lat1 numeric, lng1 numeric, lat2 numeric, lng2 numeric) returns numeric`, `language sql immutable parallel safe`, `set search_path = ''`, earth radius 6371.0088 km. `revoke all … from public, anon, authenticated`. Nobody calls it directly.
- `private.explore_distance()` (trigger, `security definer`, `search_path = ''`) computes `distance_km` on insert and on lat/lng change. Anon therefore needs no EXECUTE: it only reads the stored column.
- `public.explore_recompute_distances()` (staff-only RPC) recomputes every row after an admin changes the campus coordinates. A trigger on `site_settings` for those two keys can call the same logic automatically; proposed for Stage 1.

---

## 5. Maps

- Store only `latitude` / `longitude`. No Google API key, no Places API, no scraping or copying of Google ratings, reviews or photos.
- `maps_url` is a generated column:
  `'https://www.google.com/maps/search/?api=1&query=' || latitude::text || ',' || longitude::text`
- Directions are built in the UI (`lib/explore/maps.ts`):
  `https://www.google.com/maps/dir/?api=1&destination=LAT,LNG` (with `&origin=CAMPUS_LAT,CAMPUS_LNG` only when campus coordinates are set).
- Links open with `target="_blank" rel="noopener noreferrer"`.
- Suggest form: volunteers paste coordinates (long-press the pin in Google Maps and copy the "lat, lng" text). Short links such as `maps.app.goo.gl/…` are **not** resolved server-side, since that means fetching Google pages. If someone pastes a full `google.com/maps/...@lat,lng` URL, the client parses the numbers locally and only the numbers are submitted.
- A map view later: OpenStreetMap tiles with Leaflet, with tile attribution, and a check of the OSM tile usage policy before launch.

---

## 6. Photos (post-MVP) — proposed mechanism

Two Supabase Storage buckets:

| Bucket | Public | Contents |
|---|---|---|
| `explore-pending` | private | Processed uploads awaiting review, path `<user_id>/<photo_id>.webp` |
| `explore-public` | public | Approved photos only, path `<spot_id>/<photo_id>.webp` |

Neither bucket gets any `storage.objects` policy for anon or authenticated. Only the server (service role) writes to them.

Upload flow, `POST /api/explore/photos` (Node runtime, `multipart/form-data`):

1. Signed-in user, strict Turnstile, rate limit (10 photos per user per day, 20 per IP hash per day), the spot must exist and be approved or owned by the caller, at most 6 pending photos per spot.
2. Size cap: reject over **4 MB** before reading the full body (Vercel's request body limit is 4.5 MB).
3. Magic bytes on the first 12 bytes, ignoring the declared MIME type and extension:
   JPEG `FF D8 FF`, PNG `89 50 4E 47 0D 0A 1A 0A`, WebP `52 49 46 46 ?? ?? ?? ?? 57 45 42 50`. Anything else is rejected.
4. Decode and re-encode with `sharp` (added as a direct dependency): `.rotate()` to apply orientation, resize to fit 1600×1600, WebP quality about 75, target about 200 KB. sharp drops all metadata (EXIF, GPS, XMP, ICC) unless `withMetadata()` is called, so re-encoding is the EXIF strip. A test asserts the output has no EXIF block. Reject images under 320 px on the short side and decompression bombs (`limitInputPixels`).
5. Dedupe: `original_sha256` of the uploaded bytes and `sha256` of the processed bytes, both unique. A duplicate returns "already uploaded".
6. Upload to `explore-pending`, insert the `spot_photos` row (`status='pending'`).
7. Moderator approves in `/admin/explore` → server copies the object to `explore-public`, deletes the pending copy, sets `status='approved'`. Reject → delete the object, keep the row with the reason for the audit trail.

Content rules shown on the form and enforced by moderators: own photos only, no faces, no photos taken from other sites or from Google. Storage estimate: 200 KB × 6 photos × 300 spots ≈ 360 MB, within the 1 GB free tier.

---

## 7. Abuse controls

- **Turnstile, strict.** New `lib/explore/turnstile.ts` (or a `strict` option on `main`'s `lib/turnstile.ts`): the site key comes from `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, the secret only from the server env var `TURNSTILE_SECRET_KEY`, never sent to the client. **Fail closed:** missing secret, network error, non-200 response, `success=false`, or a `hostname`/`action` mismatch all reject. The only bypass is `NODE_ENV !== 'production'` together with `EXPLORE_TURNSTILE_DEV_BYPASS=1` for local work. Each form sends a distinct `action` (`explore_suggest`, `explore_review`, `explore_report`, `explore_photo`). Pending item from earlier: rotate the Turnstile secret before launch.
- **Rate limits per IP hash.** `ip_hash = HMAC-SHA256(client IP, EXPLORE_RATE_LIMIT_SALT)`. The salt is a new server-only env var, so raw IPs are never stored and hashes can't be reversed with a lookup table. Counter table `private.explore_rate_limits(bucket text, window_start timestamptz, hits int, primary key (bucket, window_start))`, and `private.explore_rate_hit(p_bucket text, p_limit int, p_window_seconds int) returns boolean`, `security definer`, `search_path = ''`, EXECUTE for `service_role` only. Old windows are purged on write. Buckets check both IP hash and user id:

  | Action | Per user per day | Per IP hash per day |
  |---|---|---|
  | Suggest spot | 5 | 10 |
  | Review | 10 | 20 |
  | Report | 20 | 40 |
  | Photo | 10 | 20 |

  The DB quotas in Section 2.2 back these up if someone skips the API.
- **Report button** on detail pages, reviews and photos (post-MVP), signed-in only, reasons as in the enum. Three open reports on a spot put it on top of the moderation queue. Nothing is hidden automatically.
- **Takedown contact.** `site_settings` row `explore_takedown_contact` (public), shown in the footer of every Explore page with the disclaimer: "Information shared by students. It may be out of date. This is not an official CUSAT service." Shop owners do not need an account to ask for a takedown.
- **Content rules** (shown on the suggest form and enforced in moderation): no adverts or paid promotion, no private phone numbers, factual reviews only, no faces in photos. Server-side validation rejects descriptions and reviews containing phone-number patterns or URLs.

---

## 8. Seeding and data import

- **Dev-only seed:** `scripts/seed-explore-dev.ts`. It refuses to run unless all of these hold: `NODE_ENV !== 'production'`, `VERCEL_ENV` is unset, the Supabase URL host is `127.0.0.1` or `localhost`, and `assertDevSupabaseTarget()` from `scripts/assert-dev-supabase.ts` passes. Fixtures live in `scripts/fixtures/explore-dev.json` with obviously fake names ("DEV Tea Stall 1"). Their coordinates are offsets from `DEV_CAMPUS_LAT`/`DEV_CAMPUS_LNG` env vars that the developer supplies, or null. Nothing under `app/` or `lib/` imports the fixtures, so no demo data reaches production code paths.
- **Volunteer import template:** `docs/explore/spots-import-template.csv`, with columns matching the Google Form:
  ```csv
  name,category,area,latitude,longitude,price_band,opening_hours,hours_valid_until,description,photo_is_own
  ```
  `category` and `price_band` use the enum values. Coordinates are decimal degrees. `hours_valid_until` is `YYYY-MM-DD`. The template carries no volunteer names, emails or phone numbers.
- **Admin-reviewed import path:** `/admin/explore` → Import tab → upload CSV → `POST /api/explore/import` parses it on the server (zod, max 200 rows), shows a dry-run table with row-level errors and possible duplicates (same name within about 100 m), then inserts valid rows as `status='pending', source='volunteer_import'`. They then go through the normal queue one by one. With the four-eyes rule, the second moderator approves them. Photos from the Google Form (which land in a volunteer's Drive) are uploaded through the normal photo pipeline. There is no bulk Drive import.
- Data collection (25–30 spots via the Google Form) can start now and needs no code.

---

## 9. Bilingual labels (next-intl)

Minimal wiring, without changing any existing page:

- `i18n/request.ts`: the locale comes from a `NEXT_LOCALE` cookie (`en` default, `ml`). There are **no locale-prefixed URLs**, so each page keeps one canonical and needs no hreflang.
- `messages/en.json`, `messages/ml.json` with an `explore` namespace only. `next.config.ts` is wrapped with `createNextIntlPlugin('./i18n/request.ts')`. A small EN/മലയാളം toggle appears in the Explore header.
- Malayalam needs a native-speaker check by Adarsh before launch.

| Key | English | Malayalam |
|---|---|---|
| explore.title | Explore | എക്സ്പ്ലോർ |
| explore.tagline | Places students recommend around campus | ക്യാമ്പസിനു ചുറ്റും വിദ്യാർത്ഥികൾ നിർദേശിക്കുന്ന ഇടങ്ങൾ |
| explore.disclaimer | Shared by students. May be out of date. Not an official CUSAT service. | വിദ്യാർത്ഥികൾ നൽകിയ വിവരം, പഴയതാകാം. ഇത് CUSAT-ന്റെ ഔദ്യോഗിക സേവനമല്ല. |
| explore.spots.heading | Student spots | സ്റ്റുഡന്റ് സ്പോട്ടുകൾ |
| explore.search.placeholder | Search by name or area | പേര് അല്ലെങ്കിൽ സ്ഥലം തിരയുക |
| explore.filter.category | Category | വിഭാഗം |
| explore.filter.price | Price | ചെലവ് |
| explore.filter.all | All | എല്ലാം |
| explore.sort.label | Sort by | ക്രമീകരിക്കുക |
| explore.sort.distance | Nearest to campus | ക്യാമ്പസിന് ഏറ്റവും അടുത്ത് |
| explore.sort.newest | Newest | ഏറ്റവും പുതിയത് |
| explore.sort.rating | Top rated | മികച്ച റേറ്റിംഗ് |
| explore.category.tea_snacks | Tea & snacks | ചായ & പലഹാരം |
| explore.category.cafe_restaurant | Cafés & restaurants | കഫേ & ഹോട്ടൽ |
| explore.category.study_work | Study & work | പഠനം & ജോലി |
| explore.category.hangout | Hangouts | ഒത്തുകൂടാൻ |
| explore.category.hidden_gem | Hidden gems | അധികമാരും അറിയാത്തവ |
| explore.price.budget | Budget | കുറഞ്ഞ ചെലവ് |
| explore.price.moderate | Moderate | ഇടത്തരം |
| explore.price.expensive | Expensive | കൂടിയ ചെലവ് |
| explore.badge.verified | Verified | പരിശോധിച്ചത് |
| explore.badge.studentRecommended | Student recommended | വിദ്യാർത്ഥികൾ നിർദേശിച്ചത് |
| explore.detail.openingHours | Opening hours | പ്രവർത്തന സമയം |
| explore.detail.hoursValidUntil | Hours correct until {date} | {date} വരെ സമയം ശരി |
| explore.detail.lastVerified | Last checked {date} | അവസാനം പരിശോധിച്ചത് {date} |
| explore.detail.distance | {km} km from campus | ക്യാമ്പസിൽ നിന്ന് {km} കി.മീ. |
| explore.detail.openInMaps | Open in Google Maps | Google Maps-ൽ തുറക്കുക |
| explore.detail.directions | Directions | വഴി |
| explore.detail.report | Report a problem | പ്രശ്നം അറിയിക്കുക |
| explore.empty.title | No spots yet | ഇതുവരെ സ്പോട്ടുകളില്ല |
| explore.empty.body | Suggestions appear here after a moderator checks them. | മോഡറേറ്റർ പരിശോധിച്ച ശേഷം നിർദേശങ്ങൾ ഇവിടെ കാണാം. |
| explore.error.load | Could not load spots. Try again. | സ്പോട്ടുകൾ ലോഡ് ചെയ്യാനായില്ല. വീണ്ടും ശ്രമിക്കുക. |
| explore.suggest.title | Suggest a spot | ഒരു സ്പോട്ട് നിർദേശിക്കുക |
| explore.suggest.signIn | Sign in to suggest a spot | സ്പോട്ട് നിർദേശിക്കാൻ സൈൻ ഇൻ ചെയ്യുക |
| explore.suggest.name | Place name | സ്ഥലത്തിന്റെ പേര് |
| explore.suggest.area | Area or locality | പ്രദേശം |
| explore.suggest.coordinates | Location (latitude, longitude) | ലൊക്കേഷൻ (അക്ഷാംശം, രേഖാംശം) |
| explore.suggest.coordinatesHelp | In Google Maps, long-press the place and copy the numbers. | Google Maps-ൽ സ്ഥലത്ത് അമർത്തിപ്പിടിച്ച് നമ്പറുകൾ കോപ്പി ചെയ്യുക. |
| explore.suggest.description | Why students may like it | വിദ്യാർത്ഥികൾക്ക് ഇഷ്ടപ്പെടാൻ കാരണം |
| explore.suggest.rules | No adverts, no phone numbers, only your own photos. | പരസ്യം, ഫോൺ നമ്പർ പാടില്ല; സ്വന്തം ഫോട്ടോ മാത്രം. |
| explore.suggest.submit | Send for review | പരിശോധനയ്ക്ക് അയയ്ക്കുക |
| explore.suggest.success | Thanks. A moderator will check it soon. | നന്ദി. മോഡറേറ്റർ ഉടൻ പരിശോധിക്കും. |
| explore.suggest.rateLimited | Too many suggestions today. Try again tomorrow. | ഇന്ന് ഒരുപാട് നിർദേശങ്ങളായി. നാളെ വീണ്ടും ശ്രമിക്കുക. |
| explore.suggest.captchaFailed | Security check failed. Please try again. | സുരക്ഷാ പരിശോധന പരാജയപ്പെട്ടു. വീണ്ടും ശ്രമിക്കുക. |
| explore.mine.title | My suggestions | എന്റെ നിർദേശങ്ങൾ |
| explore.status.pending | Waiting for review | പരിശോധനയ്ക്ക് കാത്തിരിക്കുന്നു |
| explore.status.approved | Published | പ്രസിദ്ധീകരിച്ചു |
| explore.status.rejected | Not published | പ്രസിദ്ധീകരിച്ചില്ല |
| explore.review.rating | Rating | റേറ്റിംഗ് |
| explore.review.body | Your review (facts only) | നിങ്ങളുടെ അഭിപ്രായം (വസ്തുതകൾ മാത്രം) |
| explore.review.onePerSpot | You have already reviewed this spot. | നിങ്ങൾ ഈ സ്പോട്ടിന് അഭിപ്രായം നൽകിയിട്ടുണ്ട്. |
| explore.favorite.add | Save | സേവ് ചെയ്യുക |
| explore.favorite.remove | Remove from saved | സേവ് ചെയ്തതിൽ നിന്ന് നീക്കുക |
| explore.photo.add | Add a photo | ഫോട്ടോ ചേർക്കുക |
| explore.photo.rules | JPG, PNG or WebP, up to 4 MB. Your own photo, no faces. | JPG, PNG, WebP, പരമാവധി 4 MB. സ്വന്തം ഫോട്ടോ, മുഖങ്ങൾ പാടില്ല. |
| explore.takedown | Own this place and want it removed? Contact {contact} | ഈ സ്ഥാപനം നിങ്ങളുടേതാണോ, നീക്കം ചെയ്യണോ? ബന്ധപ്പെടുക: {contact} |
| explore.admin.queue | Explore moderation | എക്സ്പ്ലോർ മോഡറേഷൻ |
| explore.admin.approve | Approve | അംഗീകരിക്കുക |
| explore.admin.reject | Reject | നിരസിക്കുക |
| explore.admin.markVerified | Mark as verified | പരിശോധിച്ചതായി അടയാളപ്പെടുത്തുക |
| explore.admin.import | Import CSV | CSV ഇമ്പോർട്ട് |

---

## 10. Risks, open questions, files

### 10.1 Risks

1. **Branch divergence (highest).** Phase 2 and `main` use different role models and different migration numbering. A migration written only against Phase 2 will not apply on a database that ran `main`'s `0013`–`0020`, and the reverse. Mitigation: the lineage-aware `explore_is_staff()` in 2.1, plus `if not exists` guards. Stage 1 tests run against the Phase 2 lineage through `scripts/local-test.sh`. The `main` lineage stays unverified until the branches are reconciled.
2. **Two production refs.** The Phase 2 migrations' comments name `jwhyesglviptvklrclll` as production, and this task names `uzfgyojiiqasohlozsyx`. Both are blocked in `assert-dev-supabase.ts`. Which one is live should be confirmed before any migration is applied anywhere.
3. **Turnstile bypass by direct API calls.** RLS allows a signed-in student to insert through PostgREST without the Turnstile check. The DB quotas (5 pending spots, 20 reports a day) cap the damage. The alternative, service-role-only writes, drops the "insert only pending with owner_id = auth.uid()" policy test the plan asks for, so it is not proposed.
4. **Stale data.** Opening hours and prices go out of date quickly. Mitigations: `hours_valid_until`, `last_verified_at` shown on every page, a "Verified" badge only for checked spots, a quarterly "needs re-check" filter in the moderation queue.
5. **Legal and reputation.** Negative reviews of small shops, privacy (faces, phone numbers), copyright (photos from Google). Mitigations: moderation before publication, the takedown contact, content rules, the disclaimer.
6. **Free-tier limits.** The Supabase free plan pauses a project after a week without activity, so an uptime ping is needed. Storage stays under 1 GB with compressed photos.
7. **`sharp` on Vercel** adds roughly 10 MB to the function bundle. Acceptable, but only the photo route imports it.
8. **Translation quality.** The Malayalam strings above are a first draft.
9. **Possible `public_issues` anon break** (finding 5). Outside Explore's scope, but worth confirming in the same local run.

### 10.2 Open questions for Adarsh

1. Which lineage reaches production first: Phase 2 merged into `main`, or `main` rebased onto Phase 2? Explore should branch from that result. Right now `explore-spots` is cut from Phase 2, as instructed.
2. Who moderates Explore: an `explore` area assignment at `/admin/moderators` (recommended, `main` model) or any generic `moderator` (Phase 2 model)?
3. Should the four-eyes rule apply (an importer cannot approve their own imported rows)?
4. Owner edits to an approved spot: re-queue the whole spot (proposed, matches existing hardening, spot disappears until re-approved) or keep the approved version live and queue a separate edit suggestion (more work)?
5. Should anonymous visitors be able to report (with Turnstile), or is the takedown contact enough for non-students? Proposed: signed-in only.
6. What is the takedown contact (email or form URL), and who sets the campus coordinates?
7. Keep "parlour" spots from the old page? The new category list has no beauty/services category. Proposed: drop it.
8. Language toggle: cookie-based without URL prefixes (proposed) or `/ml/...` routes?

### 10.3 Files Stage 1 and Stage 2 will touch (estimate)

Stage 1 (migration and tests, about 5 files):
- `supabase/migrations/2026121xxxxxxx_explore_spots.sql` (new, version later than every existing one, not applied)
- `supabase/tests/explore_spots_rls.sql` (new, RAISE EXCEPTION asserts: student cannot insert approved, cannot self-approve, cannot change owner, anon sees approved only, public views and grants expose no owner_id, review uniqueness, edits to approved rows re-queue)
- `docs/RLS_MATRIX.md` (add Explore rows)
- `docs/EXPLORE_DESIGN.md` (this file, with any changes from review)
- `scripts/local-test.sh` (add the new migration to `UNAPPLIED_MIGRATIONS`). It is not in the repository yet; Adarsh has the latest copy.

Stage 2 (UI, about 30–35 files):
- `app/explore/page.tsx`, `app/explore/layout.tsx`, `app/explore/spots/page.tsx`, `app/explore/spots/loading.tsx`, `app/explore/spots/error.tsx`, `app/explore/spots/SpotFilters.tsx`, `app/explore/spots/[slug]/page.tsx`, `app/explore/spots/[slug]/not-found.tsx`, `app/explore/spots/suggest/page.tsx`, `app/explore/spots/suggest/SuggestForm.tsx`, `app/explore/components/SpotCard.tsx`, `app/explore/components/ExploreDisclaimer.tsx`, `app/explore/components/LocaleToggle.tsx`
- `app/admin/explore/page.tsx`, `app/admin/explore/ExploreQueue.tsx`, `app/admin/explore/ImportCsv.tsx`
- `app/api/explore/spots/route.ts`, `app/api/explore/import/route.ts` (MVP). Later: `photos`, `reviews`, `reports` routes
- `lib/explore/settings.ts`, `lib/explore/maps.ts`, `lib/explore/turnstile.ts`, `lib/explore/rate-limit.ts`, `lib/explore/validation.ts`, `lib/explore/queries.ts`
- `i18n/request.ts`, `messages/en.json`, `messages/ml.json`, `next.config.ts` (next-intl plugin and redirect)
- `app/sitemap.ts` (async, flag-gated), `app/support/helpdesk/spots/page.tsx` (removed; redirect replaces it), header/nav link behind the flag
- `scripts/seed-explore-dev.ts`, `scripts/fixtures/explore-dev.json`, `docs/explore/spots-import-template.csv`
- `.github/workflows/explore-build.yml` (temporary CI build with dummy env, removed in the second push)
- `package.json` (`sharp`, only when photos ship)

### 10.4 Checks I could not run in Stage 0

- No SQL was executed in Stage 0. `scripts/local-test.sh` is not in the repository and `prod-schema.sql` exists only on Adarsh's machine. In Stage 1, the new SQL will be checked here for dollar-tag balance (`scripts/check-sql-dollar-tags.mjs`) and, where this session's Docker/psql allow, run against a throwaway local Postgres with the repo migrations. That is not the same as the production-dump run, so Adarsh's `local-test.sh` stays the real RLS test.
- The live site and Supabase were not opened. This cloud session cannot reach `sficusatapp.vercel.app` or `supabase.co`, and production is read-only for this work anyway.
- `next build` and the landmark checker were not run, because there is no UI code yet.
