# Explore (Student Spots): design

Status: **Stage 0 approved by Adarsh on 2026-12-13 with a simplified scope. Stage 1 (migration and tests) is written and not applied anywhere.** Stage 2 (UI) has not started.

- Branch: `explore-spots`, cut from `origin/phase2-safety-reconciliation` at `abe3efa`.
- Production is read-only for this work: no Vercel changes and no Supabase project touched (`uzfgyojiiqasohlozsyx` and `jwhyesglviptvklrclll` are both on the `scripts/assert-dev-supabase.ts` block list).
- Push budget is 2 pushes in total. Stage 0 and Stage 1 have used none.
- Every SQL function uses tagged dollar quotes (`$fn$`, `$do$`, `$ddl$`), never bare `$$`.

## Approved scope

Explore is a simple text-and-location directory.

- Students submit only four things: **spot name, short description, Google Maps link, category**. The submitter and the submission date are recorded automatically.
- Categories: `tea_snacks`, `cafe_restaurant`, `study_work`, `hangout`, `hidden_gem`, `salon_parlour`.
- Each public listing shows the name, category, short description, location/address (when a moderator adds one) and a **Get Directions** link that opens Google Maps.
- Moderation: submission → pending → moderator approval → public.
- If an approved spot is edited, **the approved version stays live** until the edit is approved.
- Explore moderators are assigned at `/admin/moderators` as the `explore` area.
- Whoever imports spots from the volunteer CSV cannot approve them. A different moderator must.
- **Out of scope:** photo uploads and storage, lat/lng entry, distance from campus, map view, takedown contact, email setup, contact details from shop owners.

## 0. Findings from the codebase

1. **`phase2-safety-reconciliation` and `main` have diverged** (66 commits only on `main`, 248 only on Phase 2), and they use different role models:
   - Phase 2: `private.has_role('moderator' | 'admin')`.
   - `main`: per-area moderators from 0020 (`can_moderate(area)`, `is_app_admin()`).

   The migration picks the right staff check at apply time, so it works on either branch.
2. **Two Phase 2 migrations have SQL syntax errors that stop `scripts/local-test.sh`:**
   - `foreach … in array[` must be `in array array[`. It appears twice in `20261122114000_phase2_rls_hardening.sql` and twice in `20261122123000_phase2_trigger_exemptions.sql`.
   - `create policy … for select, insert, update` is not valid Postgres: a policy takes one command. This is in `20261122114000`.

   A patch is provided separately (`phase2-syntax-fix.patch`) and is **not** part of this branch. Separately, the owner-update policy is permissive, so it ORs with `blood_requests_owner_cancel`. That means owners can still update any column, not only cancel. The patch keeps the original behaviour, so this needs its own fix later.
3. **Anon could not read `site_settings` on the Phase 2 lineage.** The public-read policy exists but no SELECT privilege is granted. The Explore migration grants `select (key, value, is_public)` to anon and authenticated, so the `explore_enabled` flag is readable.
4. **The repo baseline (`supabase/baseline/00000000000000_prod_schema_baseline.sql`) does not load cleanly.** A leaderboard policy comes before its table, and three indexes are duplicated. `scripts/db-fresh.sh` therefore fails at the baseline step. `local-test.sh` uses Adarsh's own production dump instead, so it is not affected.
5. `main`'s `lib/turnstile.ts` lets requests through when the secret is missing. Explore's API uses a version that blocks instead (Section 6).
6. `next-intl` is installed but not wired anywhere (Section 8).
7. `PageShell` already renders the only `<main>`.

## 1. Tables (migration `20261213100000_explore_spots.sql`)

Types: `spot_category` (6 values above), `spot_report_reason`, `spot_report_status`, and a domain `google_maps_url`. Moderation status reuses `public.moderation_status` (`pending | approved | rejected`).

**`google_maps_url` domain.** HTTPS only, 20–500 characters, no whitespace, quotes, angle brackets or backslashes. The host must be one of:

- `www.google.com/maps…` or `google.com/maps…` (also `google.co.in`)
- `maps.google.com/…` (also `.co.in`)
- `maps.app.goo.gl/<id>`
- `goo.gl/maps/<id>`

It rejects look-alikes such as `maps.app.goo.gl.evil.example`. The URL is stored as typed. The UI also validates it before submitting, with the same rule mirrored in `lib/explore/validation.ts`.

**`spots`** columns:

- Content: `id`, `slug` (generated from the name plus 8 hex characters), `name` (2–80), `category`, `description` (10–500), `address` (optional, set by moderators), `maps_url`.
- Moderation: `status`, `verified`, `source` (`student` | `volunteer_import`), `owner_id`, `last_verified_at`, `published_at`, `reviewed_by`, `reviewed_at`, `rejection_reason`.
- Timestamps: `created_at`, `updated_at`.

**`spot_revisions`** holds edits proposed for an approved spot: `spot_id, owner_id, name, category, description, maps_url, status, reviewed_*`. At most one pending revision per spot. Approving one copies its fields onto the live spot.

**Also designed, no UI in the MVP:**

- `spot_reviews`: rating 1–5, body up to 500 characters, **unique (spot_id, owner_id)**, moderated, only on approved spots.
- `spot_favorites`: self only.
- `spot_reports`: insert-only for students, readable by staff; 20 per user per day.

**`private.explore_rate_limits`** plus `private.explore_rate_hit()` provide service-role-only counters for the API rate limits.

**Public views** (`security_invoker`, `security_barrier`):

- `public_spots`: approved spots plus `rating_avg` and `rating_count`.
- `public_spot_reviews`: approved reviews of approved spots.

Neither view has an owner column. Beyond the views, **no anon or authenticated role holds a column privilege on `owner_id`, `reviewed_by`, `reporter_id`, `handled_by` or `user_id`**, so the submitter can't be read from the tables either.

**RPCs** (security definer, `search_path = ''`, no EXECUTE for anon):

- `my_spot_submissions()`: own spots with status, rejection reason and whether an edit is pending.
- `explore_moderation_queue()`: staff only. Pending spots, revisions and reviews. `is_own` marks rows the caller can't approve.
- `explore_moderate_spot(id, decision, reason, verified, address)`: approve or reject. Rejecting needs a reason. Approving sets `published_at`, `reviewed_by` and optionally `verified`, `last_verified_at` and `address`.
- `explore_moderate_revision(id, decision, reason)`, `explore_moderate_review(id, decision, reason)`.
- `explore_import_spots(rows jsonb)`: staff only, at most 200 rows, inserted as pending `volunteer_import` with the importer as owner.

All moderation is written to `public.audit_log` when that table exists.

## 2. RLS matrix

Staff = `private.explore_is_staff()`:

- On `main`: `can_moderate('explore') or is_app_admin()`. The migration registers the `explore` area in `moderation_areas`.
- On Phase 2: `has_role('moderator') or has_role('admin')`.

| Table | SELECT | INSERT (WITH CHECK) | UPDATE (USING → WITH CHECK) | DELETE |
|---|---|---|---|---|
| spots | anon: approved. authenticated: approved, own, or staff | staff, or `owner_id = auth.uid() and status = 'pending' and not verified` | owner: own **pending/rejected** → pending. Staff: any. | staff, or owner of a pending/rejected row |
| spot_revisions | own or staff | owner of the **approved** spot, pending only | owner: own pending/rejected → pending | staff, or owner if not approved |
| spot_reviews | anon: approved. authenticated: approved, own, or staff | own, pending, spot approved | owner: own pending/rejected → pending | own or staff |
| spot_favorites | own | own, spot approved | — | own |
| spot_reports | staff only | `reporter_id = auth.uid()`, status open | staff | staff |

Column grants:

- Students can insert and update only `name, category, description, maps_url`. Status, verified, owner, source, slug and the review fields can't be written through the API at all.
- Triggers back this up:
  - Every insert is forced to `pending`, including staff inserts. That is the four-eyes rule.
  - Owner and moderation fields can't change.
  - An owner editing a rejected spot sends it back to pending.
  - An owner can't edit an approved spot in place; the edit goes to `spot_revisions`.
  - Quota: 5 pending spots per student.
- Four-eyes rule: every `explore_moderate_*` RPC refuses a row whose owner is the caller. This covers imports, because the importer is the owner.

## 3. Routes (Stage 2)

All pages render inside `PageShell` (one `<main>`) and use the design-system classes. Each has loading, empty and error states. There are no hardcoded spots.

| Route | Notes |
|---|---|
| `/explore` | Intro, category tiles, the disclaimer, links. |
| `/explore/spots` | Search and category filter through URL params; reads `public_spots`; 24 per page. |
| `/explore/spots/[slug]` | `notFound()` unless approved. "Verified" badge only when `verified`, otherwise "Student recommended". Get Directions button. |
| `/explore/spots/suggest` | Sign-in required. The 4-field form with Turnstile. "My suggestions" list with an "Edit" action that creates a revision for approved spots. |
| `/admin/explore` | Queue (spots, edits, reviews), import CSV. Explore staff only. noindex. |
| `/support/helpdesk/spots` | Permanent redirect to `/explore/spots` in `next.config.ts`. |

API (Node runtime): `POST /api/explore/spots` (create), `POST /api/explore/revisions`, and `POST /api/explore/import` (staff). Each one checks sign-in, then Turnstile (failing closed), then rate limits, then zod validation. It then writes with the **user's** Supabase client, so RLS and the triggers apply.

**Metadata.** Each page has `generateMetadata` with its own `alternates.canonical`. Filtered list URLs canonicalise to `/explore/spots`.

**Indexing.** While `explore_enabled` is not `'true'`, every Explore page is `noindex, nofollow`, stays out of `app/sitemap.ts`, and has no nav links. `/suggest` and `/admin/explore` are always noindex. The flag is read server-side and cached for 5 minutes.

**Switching it on** (at 20 or more approved spots):

```sql
select count(*) from public.spots where status = 'approved';
update public.site_settings set value = 'true', is_public = true, updated_at = now()
where key = 'explore_enabled';
```

Set it back to `'false'` to hide Explore again. The migration seeds the row as `'false'` and public.

## 4. Get Directions

- The stored link is shown as-is ("Open in Google Maps").
- **Get Directions:**
  - If the stored URL contains coordinates (`@lat,lng` or `query=lat,lng`), build `https://www.google.com/maps/dir/?api=1&destination=LAT,LNG` from them.
  - If it is a place URL with a name, build `…/dir/?api=1&destination=<url-encoded name + address>`.
  - For short links (`maps.app.goo.gl`, `goo.gl/maps`), open the stored link, where Google Maps shows its own Directions button.
  - Short links are never resolved server-side, because that would mean fetching Google pages.
- No API key. No scraping of Google ratings, reviews or photos. Links open with `rel="noopener noreferrer"`.

## 5. (Removed) Distance from campus and photos

Both are out of scope by Adarsh's decision. The migration has no lat/lng, no haversine function, no storage bucket and no photo table. If they come back later, they need a new migration.

## 6. Abuse controls

- **Turnstile, failing closed.** The site key comes from `NEXT_PUBLIC_TURNSTILE_SITE_KEY` and the secret only from the server env var `TURNSTILE_SECRET_KEY`. A missing secret, a network error, `success=false`, or a hostname/action mismatch all reject the request. The only bypass is `NODE_ENV !== 'production'` together with `EXPLORE_TURNSTILE_DEV_BYPASS=1`. The Turnstile secret is still due for rotation.
- **Rate limits.** The key is `HMAC-SHA256(ip, EXPLORE_RATE_LIMIT_SALT)` (a new server-only env var) plus the user id, counted through `private.explore_rate_hit` with the service role.
  - Suggestions: 5 per user and 10 per IP hash per day.
  - Edits: 10 per user per day.
  - The database quota (5 pending spots per student) also applies when someone bypasses the API.
- **Report button:** designed in the schema; no UI in the MVP.
- No takedown contact or email setup, by decision.
- **Content rules on the form:** no adverts or paid promotion, no phone numbers, facts only. The server rejects descriptions containing phone-number patterns.
- Disclaimer on every Explore page: "Shared by students. May be out of date. Not an official CUSAT service."

## 7. Seeding and import

- **Dev seed:** `scripts/seed-explore-dev.ts`. It refuses to run unless `NODE_ENV !== 'production'`, `VERCEL_ENV` is unset, the Supabase host is localhost, and `assertDevSupabaseTarget()` passes. Fixtures (`scripts/fixtures/explore-dev.json`, obviously fake names) are imported by nothing under `app/` or `lib/`.
- **CSV template** (`docs/explore/spots-import-template.csv`), matching the Google Form:
  ```csv
  name,category,description,maps_url,address
  ```
- **Import path:** `/admin/explore`, Import tab → upload the CSV → the server parses and validates it (max 200 rows) and shows a dry run with errors → `explore_import_spots()` → rows go in as pending `volunteer_import` → a **different** moderator approves each one.

## 8. Bilingual labels (next-intl)

- Locale comes from a cookie, with no URL prefixes, so each page keeps one canonical.
- Messages live in `messages/en.json` and `messages/ml.json` under an `explore` namespace.
- `next.config.ts` is wrapped with `createNextIntlPlugin`.
- The Malayalam strings need Adarsh's check.

| Key | English | Malayalam |
|---|---|---|
| explore.title | Explore | എക്സ്പ്ലോർ |
| explore.tagline | Places students recommend around campus | ക്യാമ്പസിനു ചുറ്റും വിദ്യാർത്ഥികൾ നിർദേശിക്കുന്ന ഇടങ്ങൾ |
| explore.disclaimer | Shared by students. May be out of date. Not an official CUSAT service. | വിദ്യാർത്ഥികൾ നൽകിയ വിവരം, പഴയതാകാം. ഇത് CUSAT-ന്റെ ഔദ്യോഗിക സേവനമല്ല. |
| explore.spots.heading | Student spots | സ്റ്റുഡന്റ് സ്പോട്ടുകൾ |
| explore.search.placeholder | Search by name or place | പേര് അല്ലെങ്കിൽ സ്ഥലം തിരയുക |
| explore.filter.category | Category | വിഭാഗം |
| explore.filter.all | All | എല്ലാം |
| explore.category.tea_snacks | Tea & snacks | ചായ & പലഹാരം |
| explore.category.cafe_restaurant | Cafés & restaurants | കഫേ & ഹോട്ടൽ |
| explore.category.study_work | Study spaces | പഠനയിടങ്ങൾ |
| explore.category.hangout | Hangouts | ഒത്തുകൂടാൻ |
| explore.category.hidden_gem | Hidden gems | അധികമാരും അറിയാത്തവ |
| explore.category.salon_parlour | Salons & parlours | സലൂൺ & പാർലർ |
| explore.badge.verified | Verified | പരിശോധിച്ചത് |
| explore.badge.studentRecommended | Student recommended | വിദ്യാർത്ഥികൾ നിർദേശിച്ചത് |
| explore.detail.address | Location | സ്ഥലം |
| explore.detail.directions | Get Directions | വഴി കാണുക |
| explore.detail.openInMaps | Open in Google Maps | Google Maps-ൽ തുറക്കുക |
| explore.detail.lastVerified | Last checked {date} | അവസാനം പരിശോധിച്ചത് {date} |
| explore.empty.title | No spots yet | ഇതുവരെ സ്പോട്ടുകളില്ല |
| explore.empty.body | Suggestions appear here after a moderator checks them. | മോഡറേറ്റർ പരിശോധിച്ച ശേഷം നിർദേശങ്ങൾ ഇവിടെ കാണാം. |
| explore.error.load | Could not load spots. Try again. | സ്പോട്ടുകൾ ലോഡ് ചെയ്യാനായില്ല. വീണ്ടും ശ്രമിക്കുക. |
| explore.suggest.title | Suggest a spot | ഒരു സ്പോട്ട് നിർദേശിക്കുക |
| explore.suggest.signIn | Sign in to suggest a spot | സ്പോട്ട് നിർദേശിക്കാൻ സൈൻ ഇൻ ചെയ്യുക |
| explore.suggest.name | Spot name | സ്പോട്ടിന്റെ പേര് |
| explore.suggest.description | Short description | ചെറിയ വിവരണം |
| explore.suggest.mapsUrl | Google Maps link | Google Maps ലിങ്ക് |
| explore.suggest.mapsUrlHelp | In Google Maps, tap Share and copy the link. | Google Maps-ൽ Share അമർത്തി ലിങ്ക് കോപ്പി ചെയ്യുക. |
| explore.suggest.mapsUrlInvalid | Paste a Google Maps link (maps.app.goo.gl or google.com/maps). | Google Maps ലിങ്ക് നൽകുക (maps.app.goo.gl അല്ലെങ്കിൽ google.com/maps). |
| explore.suggest.category | Category | വിഭാഗം |
| explore.suggest.rules | No adverts and no phone numbers. Facts only. | പരസ്യവും ഫോൺ നമ്പറും പാടില്ല. വസ്തുതകൾ മാത്രം. |
| explore.suggest.submit | Send for review | പരിശോധനയ്ക്ക് അയയ്ക്കുക |
| explore.suggest.success | Thanks. A moderator will check it soon. | നന്ദി. മോഡറേറ്റർ ഉടൻ പരിശോധിക്കും. |
| explore.suggest.rateLimited | Too many suggestions today. Try again tomorrow. | ഇന്ന് ഒരുപാട് നിർദേശങ്ങളായി. നാളെ വീണ്ടും ശ്രമിക്കുക. |
| explore.suggest.quota | You already have 5 spots waiting for review. | നിങ്ങളുടെ 5 സ്പോട്ടുകൾ പരിശോധനയ്ക്ക് കാത്തിരിക്കുന്നു. |
| explore.suggest.captchaFailed | Security check failed. Please try again. | സുരക്ഷാ പരിശോധന പരാജയപ്പെട്ടു. വീണ്ടും ശ്രമിക്കുക. |
| explore.mine.title | My suggestions | എന്റെ നിർദേശങ്ങൾ |
| explore.mine.edit | Suggest an edit | തിരുത്തൽ നിർദേശിക്കുക |
| explore.mine.editPending | Edit waiting for review. The current version stays visible. | തിരുത്തൽ പരിശോധനയ്ക്ക് കാത്തിരിക്കുന്നു. നിലവിലെ പതിപ്പ് കാണാം. |
| explore.status.pending | Waiting for review | പരിശോധനയ്ക്ക് കാത്തിരിക്കുന്നു |
| explore.status.approved | Published | പ്രസിദ്ധീകരിച്ചു |
| explore.status.rejected | Not published | പ്രസിദ്ധീകരിച്ചില്ല |
| explore.admin.queue | Explore moderation | എക്സ്പ്ലോർ മോഡറേഷൻ |
| explore.admin.approve | Approve | അംഗീകരിക്കുക |
| explore.admin.reject | Reject | നിരസിക്കുക |
| explore.admin.rejectReason | Reason | കാരണം |
| explore.admin.markVerified | Mark as verified | പരിശോധിച്ചതായി അടയാളപ്പെടുത്തുക |
| explore.admin.ownItem | You added this. Another moderator must review it. | ഇത് നിങ്ങൾ ചേർത്തതാണ്. മറ്റൊരു മോഡറേറ്റർ പരിശോധിക്കണം. |
| explore.admin.import | Import CSV | CSV ഇമ്പോർട്ട് |

## 9. Risks and open questions

1. **Branch order is still open.** Which of Phase 2 and `main` reaches production first? The migration handles both. The tests here ran on the Phase 2 lineage only.
2. **Phase 2 syntax errors** (finding 2) block `local-test.sh` until the patch, or an equivalent fix, lands on `phase2-safety-reconciliation`.
3. **Two production refs** are named in different places (`jwhyesglviptvklrclll` in the Phase 2 comments, `uzfgyojiiqasohlozsyx` in this task). Confirm which one is live before anything is applied.
4. **Turnstile can be skipped by calling PostgREST directly.** The database quotas cap the damage.
5. **Data goes stale.** Mitigations: `last_verified_at`, the "Verified" badge only for spots a moderator has actually checked, and the disclaimer.
6. **Free plan pause:** the Supabase project needs an uptime ping.

## 10. Files

**Stage 1 (this commit):**

- `supabase/migrations/20261213100000_explore_spots.sql`
- `supabase/tests/explore_spots_rls.sql`
- `docs/RLS_MATRIX.md`
- `docs/EXPLORE_DESIGN.md`

**Stage 2 (estimate, about 25 files):**

- `app/explore/**` (landing, list, detail, suggest, loading, error and not-found states)
- `app/admin/explore/**` (queue, import)
- `app/api/explore/{spots,revisions,import}/route.ts`
- `lib/explore/{settings,maps,turnstile,rate-limit,validation,queries}.ts`
- `i18n/request.ts`, `messages/{en,ml}.json`, `next.config.ts` (next-intl plugin, redirect)
- `app/sitemap.ts`, nav link behind the flag, removal of `app/support/helpdesk/spots/page.tsx`
- `scripts/seed-explore-dev.ts`, `scripts/fixtures/explore-dev.json`, `docs/explore/spots-import-template.csv`
- A temporary CI build workflow, removed in the second push.
