# Idle delay: findings, measured timings, and the off-Render migration

Date: 2026-12-21/22 (UTC times below). Status: deployed to **staging only** on the owner's go-ahead: version `052b998c`, rollback target `97fac182`. The staging results are in §4a. **Production P1 and P3 are done** (§5a, §5b). Commit `7a37708` is pushed, and the owner confirmed the Render redeploy. Post-deploy smoke: Render API `/health`, `/ready` and `/api/config`, Render web `/launch`, and Render coach `sync-status` all return 200; Worker `/ready` 200, and the edge catalog 200. The P4 code is in (§5c) and ships with the next APK build. Nothing has been pushed or committed.

**Not met yet:**
- **Signed-in timings after idle (task item 4).** There are no real login, sync or coach timings from the app after a long idle; §2 has endpoint-level probes only. These timings need the staging run (§4) with the owner signed in on the device.
- **Coach plan generation stays on Render.** Only the catalog moves; plan generation is pre-warmed while the user browses the catalog.
  - Moving it needs `CoachPlanner.build` (already ported verbatim at `workers/api/src/coach/coach-planner.ts:243`) fed from `exercisedb_catalog` instead of live ExerciseDB pages.
  - It also needs a CPU check: Free gives 10 ms per invocation, so it may have to run inside the holder.
  - The owner decides whether this goes into this migration.

## 1. Findings (verified against the live deployment)

| Claim from the read-only review | Verified? | Evidence |
|---|---|---|
| Web, API and coach run on Render Free (they spin down after 15 min, ~1 min to spin up) | Partly | The cold/warm behaviour was measured (§2). The Render dashboard, its env vars and the instance tier were **not** read, because the dashboard needs the owner to sign in. |
| The web's `BACKEND_URL` points to the Render API, and its coach URL to Render coach | Not verified | This lives in Render env only. The repo's `frontend/.env*` are local-dev values. |
| `pq-api` has route groups moved; the rest pass through to Render | Yes | Prod `MOVED_ROUTES` = auth-session, profile, settings, progress, nutrition, workouts, sync, ready, workout-writes, coach-data, coach-plan. Staging also has leaderboard and activity. |
| The mobile source points to the Worker | Yes, with caveats | See below. |

**Installed APK on emulator-5554:**
- `com.physiquequest.app` 1.9.3 (versionCode 33), the standalone shell. Pulled and grepped.
- **API:** goes to `https://pq-api…workers.dev/api`.
  - The bundle also contains the dead `trycloudflare` dev URL from `mobile/.env`.
  - Standalone mode ignores that URL and uses `extra.EXPO_PUBLIC_API_URL` (`mobile/App.tsx:251-256`).
- **Coach:** goes **directly to `https://physiquequest-coach.onrender.com/api`**.
  - This covers the exercise catalog and plan generation.
  - The URL is baked in at shell build time (`frontend/scripts/build-mobile-shell.mjs:6`).
- **Web:** the APK does **not** load Render web. It serves the bundled export from `appassets.androidplatform.net`, and the Render web URL is only the non-standalone fallback.

**New findings:**
1. **Only APKs built after 2026-12-15 (commit 221724b) call the Worker.** Every older install calls the Render API directly for everything.
   - Worker prod traffic was about 1 request in total on Dec 17–20, and 692 on Dec 21 (mostly testing).
   - There are two readings: most users are on pre-1.9.3 APKs, or nobody used the app those days. Render's request logs (dashboard) would tell them apart.
2. **What the APK (1.9.3+) still sends to sleeping Render, as seen in `wrangler tail`:**

   | Screen or action | Routes |
   |---|---|
   | Home | `GET /api/activity/state` |
   | Quests | `GET /api/leaderboard` |
   | Every launch | `GET /api/notifications` |
   | Sign-out | `GET /api/config` |
   | Registration | `POST /api/early-access/check` |
   | Coach catalog and plan generation | Render coach, directly |

   Chat, scan, push devices, registration, password reset, admin and feedback also stay on Render.
3. **Coach plan generation (`POST /api/coach/plan`) reads live ExerciseDB, not Atlas.**
   - `getForPlan` passes a `pageBudget`, which skips the Mongo catalog cache. That is up to 14 groups × 2 pages of subrequests.
   - `CoachPlanner.build` itself is already ported verbatim to the Worker. Only the library source (live pages) blocks moving it.
4. **Cloudflare Free has room for Durable Objects.** Checked in the docs: Durable Objects get 100k requests/day and 13,000 GB-s/day, reset 00:00 UTC; Workers get 10 ms CPU and 50 subrequests per invocation.
   - DO duration used: Dec 15 **14,784 GB-s (over the limit, the rollback day)**, Dec 16 17, Dec 17–20 about 0, Dec 21 176 (1.4%).
   - The prod config comment says to "wait for a day under 50% of the DO duration allowance" before moving leaderboard and activity. That condition has been met for 5 days.
5. **Render Free hours are per workspace:** 750 h/month across all free services. Running out suspends **every** free service until the 1st (render.com/docs/free).
   - So keeping even one service warm 24/7 (~744 h) would use up the whole allowance. A keep-warm ping is **not** recommended.

## 2. Measured timings

Each probe was run after 21 min of our own silence (`scratchpad/coldprobe.sh`). Routes the Worker answers itself touch the holder and Atlas.

| Path | Cold | Warm | Notes |
|---|---|---|---|
| Worker `/ready` (holder start + Mongo connect) | **0.72 s** | 0.12 s | The holder had idled out, so this is the real cold path. |
| Worker password login, unknown email (throttle write + user read) | 0.38 s | — | The holder was already started by the `/ready` hit just before, so the cold login estimate is ≈ 0.72 s + 0.38 s ≈ 1.1 s. |
| Worker `GET /api/sync`, no token | 0.07 s | — | Rejected at JWT check (401) and never reached the holder. A signed-in sync is **not measured**. |
| Worker → Render API pass-through (`/api/leaderboard`) | 0.17 s* | 0.14 s | *Not cold: a phone on the same network used the app at 16:32–16:41 and woke Render. |
| **Render coach `POST /api/coach/plan`** | **20.5 s** | 0.08 s | A true cold start. |
| Render web `/` | **13.6 s** (16:25 run) | 0.13 s | Cold on the first run; warm on the second (16:47). |

**Not measured:** a real-app cold launch on the emulator, timed with screenshots.
- At about 16:48 the emulator was shut down from outside this session. At 16:33 the tail showed a sign-out (`/api/auth/logout`, `device/logout`) from this network.
- I stopped my scripted run rather than restart a device someone was using. It is folded into the staging test (§4), with the owner signing in on the device.

**Conclusion:** sign-in and sync are already off the sleeping path for APK 1.9.3+ (holder cold start about 0.7 s; a signed-in run is not yet measured). What is left for the app:
- Home and Quests (Render API)
- Coach (Render coach, about 20–60 s)
- older APKs (everything on Render)
- browser users (Render web, plus the Render API behind it)

## 3. Migration changes (ready, unit-tested, not deployed)

All of these are reversible by config. Prod stays in pass-through for each new piece until its key or setting is turned on.

| Change | Files | Prod effect when deployed as-is |
|---|---|---|
| **A. Coach behind the Worker.** New `/api/coach-service/*` route, the web app's existing proxy path. Key `coach-service` answers catalog reads (`sync-status`, `filters`, list, detail, `coach/status`) from Atlas `exercisedb_catalog`, ported from `catalog-sync.service.ts`. Plan generation and anything unported go to Render coach. When the holder fails or nothing is synced, the request goes to Render too. While a user is in the catalog, it fires a wake-up ping to Render coach (at most once every 5 min per isolate), so "generate plan" finds it awake. | `workers/api/src/routes/coach-service.ts`, `app.ts`, `env.ts` (`COACH_ORIGIN_URL`), `test/coach-service.test.ts` | Key off: `/api/coach-service/*` passes through to Render coach. Before, that path would have gone to the Render API and 404'd. |
| **B. Web served from the Worker (staging).** A static export (`npm run build:web-export`, output in `.next-web-export`, kept apart from the APK's `.next-mobile-export`) as Workers static assets. `_headers` carries the same CSP and security headers. `run_worker_first` covers `/api/*`, `/health` and `/ready`; a missing file gets `404.html`, never Render. | `frontend/scripts/build-web-export.mjs`, `frontend/package.json`, `frontend/next.config.ts` (`PQ_EXPORT_DIR`), `wrangler.toml` `[env.staging.assets]` | None (staging only). |
| **C. Same-origin Origin alias.** On pass-through, a browser-set `Origin` equal to the Worker's own origin is sent to Render as `WEB_ORIGIN_ALIAS` (the Render web origin Render already trusts). This avoids changing Render's `CORS_ALLOWED_ORIGINS`. Cross-site origins are left unchanged. | `src/proxy.ts`, `test/proxy.test.ts` | None unless `WEB_ORIGIN_ALIAS` is set; it is staging only. |
| **D. Leaderboard and activity in prod.** Add `leaderboard,activity` to prod `MOVED_ROUTES`. The code already shipped and is enabled on staging since Dec 16. | `wrangler.toml` (not edited yet; this is a prod change) | Home and Quests stop waking Render. |

**Tests:**
- `npx vitest run` in `workers/api` passes: 33 files, 1954 tests.
- `tsc --noEmit` is clean.
- `wrangler deploy --dry-run` passes for both envs. Staging uploads 525 asset files; prod shows no assets.
- The web export build passed.

## 4. Staging test (needs a go-ahead: `npx wrangler deploy --env staging`)

Staging shares the **prod Atlas database** and the account-wide DO quota. Use a test account, and expect each run to cost about 1–2 minutes of holder time.

1. Rebuild with `npm run build:web-export`, then deploy staging.
2. **Coach parity:**
   - Compare `GET {staging}/api/coach-service/api/exercises/sync-status`, `?page=1&limit=100`, `/filters` and `/exercises/<id>` with Render coach's `/api/...`.
   - Each response must carry **`x-pq-edge: coach-service`**; without it, the answer came from the Render fallback. Its body must match Render's: item ids, order, `total` and the normalized fields.
   - Grep the staging tail for `coach-service failed`.
   - Walk the whole download, `page=1..N&limit=100`, reading `outcome` per page. A page that exceeds the Free CPU limit is killed before the fallback can run, and the app's catalog download aborts.
     - If any page shows `exceededCpu`, leave the key off in prod.
     - The fix would be to normalize inside the holder, or to use smaller pages for the edge.
3. **Web:** open `https://pq-api-staging…workers.dev/`. The owner signs in with a password (not Google until its origin is authorized; see §5). Then check:
   - Home, Quests and Coach load
   - log a set, which tests sync
   - sign out
   - no CSP errors in the console
4. **Cold run:** after 20 min of silence (no phone use), time login, Home, sync and the Coach catalog in the staging web app, and an APK cold launch on the emulator (the owner signs in on the device).

## 4a. Staging results (2026-12-21, about 17:05 UTC)

**Coach parity (`scratchpad/parity.mjs`): 22 of 22 checks are byte-identical to Render coach.**
- The checks were `sync-status`, `filters`, `coach/status`, all 15 catalog pages at `limit=100`, three filtered queries and one detail.
- Every response carried `x-pq-edge: coach-service`, so none came from the Render fallback.

**Timings and CPU:**
- The Worker's first call, with the holder starting cold, took 1.1 s. Later pages took 85–193 ms, against Render's warm 144–425 ms.
- In the tail, every event that was captured had outcome `ok`.
- Worker CPU was 4–11 ms per catalog page. Two pages reached 11 ms, just over the Free limit of 10 ms, which tolerates occasional overruns. Watch this in P3; the fallback is to use smaller pages.
- The tail missed pages 9–15 because it lagged.

**Web served from the Worker:**
- The page loads, `_headers` applies, and the console shows no CSP errors.
- The session refresh answers 401 when signed out, and `/api/config` passes through.
- Pass-through with the Origin alias works: a same-origin `POST /api/early-access/check` got Render's business 403 (`EARLY_ACCESS_REQUIRED`), not a CORS rejection.
- The Worker's own login accepts the new origin: an unknown email got 401, not 403.

**Known issue (it also exists in the APK shell, which uses the same export layout):**
- Next's static export writes route-group RSC prefetch files as nested folders (`login/__next.!KGF1dGgp/login/__PAGE__.txt`), but the client asks for the dotted name. Those prefetches 404, and navigation falls back to a full page load.
- This costs a little speed and nothing works differently.

**Signed in (owner signed in with a password):**
- Home, Coach (Today and Library, 320 exercises listed) and Quests all render.
- Every `/api` call returned 200. That includes the full catalog download (15 pages via `/api/coach-service`), `activity/state` and `leaderboard`, which are moved on staging.
- The real password login took 1.0 s.
- The web app never calls `GET /api/sync`; only the APK's offline flow does. Sync writes (logging a set) were **not** run, to keep test rows out of the owner's real account in the shared prod database.
- The console shows one error from the offline service worker (`exercise-worker.js`: "unknown error when fetching the script"). The current Render web site gives the same error in this browser pane, so the pane causes it, not this migration. Recheck in a normal browser.

**Signed-in cold run.** Nothing from this machine touched the staging app from 17:01 to 17:22 UTC. Then a reload of `/home`, timed with `performance` entries:

| Step | Time from navigation start |
|---|---|
| Page shell (static asset) | 0.23 s |
| Session refresh (holder cold start + Atlas) | 0.24 → 0.95 s (0.71 s) |
| Home data: profile, settings, nutrition, workouts, progress, coach plan, programs, `activity/state` | all finished by **1.65 s** |
| `leaderboard` | 1.65 s |
| Catalog `sync-status` (Worker) | 0.10 s |

- `GET /api/notifications`, which goes to Render, answered in 0.27 s, so Render API was **awake**. Someone may have woken it in that window: the pane reported address-bar use on this tab. Its cold cost is the Render spin-up measured in §2.
- About 20 s after the catalog visit, Render coach answered warm (0.10 s), although it had last been called about 18 min earlier. That fits the wake ping working, but doesn't prove it; Render's spin-down isn't exactly 15 min.
- For comparison, the same screens on today's prod web wait on Render web (13.6 s cold) and the Render API, and Coach waits on Render coach (20.5 s cold).

**Still open:**
- The APK cold launch on the emulator. The emulator is off, and the owner needs to sign in on it.
- Plan generation (Render coach) after idle when the wake ping hasn't fired, for example a user going straight to "generate" from Home.

## 5. Production rollout and rollback (for confirmation; not started)

Before anything else, note the current prod Worker version: `npx wrangler deployments list` (currently `447cd3c7-f68a-4008-892b-8bc9e155f644`).

| Step | Action | Who | Rollback |
|---|---|---|---|
| P1 | Deploy prod with change A (key off; `/api/coach-service/*` only passes through) | me, after your go-ahead | `npx wrangler rollback 447cd3c7…`. Takes seconds. |
| P2 | D: `MOVED_ROUTES += leaderboard,activity`. **Only after** the stage-2c Task 7 gates are met. That plan has no record of them: parity runs, staging tail under 10 ms with `ok`, the phone check and the cold-start check. Then watch the tail for 24 h, with daily DO GB-s under 50%. | me, after your go-ahead | Remove the keys and redeploy. This reverts code only: snapshots and quest-chain state the Worker wrote stay in Atlas, in Render's formats (stage 2c parity), and Render carries on from them. |
| P3 | Prod `MOVED_ROUTES += coach-service`, after staging parity | me, after your go-ahead | Remove the key and redeploy. Every coach path falls back to Render coach. |
| P4 | Next APK (1.9.5): set `NEXT_PUBLIC_COACH_API_URL=https://pq-api…workers.dev/api/coach-service` for `build:mobile-shell` | the release session, after P3 | Ship an APK without the variable. The current APK keeps calling Render coach directly. |
| P5 | Web: add `[assets]` and `WEB_ORIGIN_ALIAS` to prod, and add the Worker origin to prod `CORS_ALLOWED_ORIGINS`. Point the web link or bookmark at the Worker URL. Keep Render web running as the fallback. | me + you (Google console, below) | Remove `[assets]` and redeploy. The Render web URL never stopped working. |

**Owner-only actions:**
- Add the Worker origin(s) to the Google OAuth client's **Authorized JavaScript origins**, before Google sign-in on the new web origin.
- Sign in to the Render dashboard so its env and instance hours can be read.
- Optionally, add a custom domain so the web and API URLs don't change again.

## 5a. P1 done (2026-12-21, 17:27 UTC, on the owner's go-ahead)

- **Deployed:** prod `pq-api` version **`4ebb1e6c-a82b-42e0-9e38-47591da7e644`**.
- **Rollback:** `npx wrangler rollback 447cd3c7-f68a-4008-892b-8bc9e155f644` (the previous version, deployed 2026-12-16).

**What was deployed:**
- The source was a clean copy: HEAD (`dee6432`) plus only this session's Worker files.
- The working tree also had someone else's uncommitted Worker edits (`src/routes/profile.ts`, `src/schemas/stage2a.ts`, `test/profile.test.ts`, `test/fixtures/validation/CreateProfileDto.json`, which make emergency contact optional, written at 17:00–17:11 UTC). They are **not** in prod.
  - Staging `052b998c` (deployed at 16:57 UTC) predates them, so they aren't there either.
- On the clean copy: 33 files and 1954 tests pass (with `backend/src` from HEAD for the drift tests), and `tsc` is clean.
- The prod config is unchanged apart from `COACH_ORIGIN_URL`. `MOVED_ROUTES` is the same, with no `coach-service`, no assets and no `WEB_ORIGIN_ALIAS`.

**Smoke checks:**
- `/health` 200; `/ready` 200 in 0.76 s (holder cold).
- `/api/coach-service/api/exercises/sync-status` returns Render coach's body (count 1500), with no `x-pq-edge`, so the switch is off and requests pass through as intended.
- Catalog pages via the Worker return 200 at `limit=100` and `limit=2`. One early `limit=2` call returned Render's 400 "Unknown or invalid query", and it didn't reproduce in 4 retries; it is noted, not explained.
- `/api/sync` and `/api/leaderboard` return 401 without a token, as before. A login probe returns 401 (invalid credentials).
- CORS for `appassets.androidplatform.net` is present on every response.

**Effect today:** none for current apps. No released APK calls `/api/coach-service` yet; that starts at P4.

## 5b. P3 done (2026-12-21, about 17:40 UTC, on the owner's go-ahead)

- **Deployed:** prod `pq-api` version **`1920efe5-2021-4a9d-af36-01d6f1948d07`**. Prod `MOVED_ROUTES` now ends in `coach-service`. It was built from the same clean copy as P1 (HEAD plus this session's Worker files, without the foreign profile edits).
- **Rollback, either of:**
  - `npx wrangler rollback 4ebb1e6c-a82b-42e0-9e38-47591da7e644` (P1: route present, switch off).
  - `npx wrangler rollback 447cd3c7-f68a-4008-892b-8bc9e155f644` (before P1).

**Prod parity (`scratchpad/parity-prod.mjs`):**
- The first run, right after the deploy, had 6 answers served by the previous version during rollout. The tail confirmed their version ids, and there was no fallback.
- The re-run after rollout matched Render coach byte for byte on **22 of 22** checks, every one with `x-pq-edge: coach-service`.

**Tail (16 coach-service events, version 1920efe5):**
- Every outcome was `ok`, and nothing logged `coach-service failed`.
- CPU per call in ms: 0, 2, 3, 3, 4, 5, 5, 6, 6, 6, 7, 7, 8, 10, **16, 20**. The median is 6 ms. 2 of 16 calls were over the Free plan's 10 ms limit, which tolerates occasional overruns.
- If Cloudflare starts failing these calls with `exceededCpu`, the fix is P3 rollback or smaller pages for the edge. The same CPU class already shows on shipped routes (17–28 ms, per stage 2c).

**Effect:**
- Only clients that call `/api/coach-service` use it: staging web, and after P4 the next APK.
- Released APKs still call Render coach directly, and prod web still uses Render web's own proxy.
- So the visible gain needs P4 (APK) or P5 (web).

## 5c. P4 code change (2026-12-21, about 17:50 UTC)

**The change:**
- `frontend/scripts/build-mobile-shell.mjs` now defaults the coach URL to `https://pq-api.waletcharlesjames3-ba3.workers.dev/api/coach-service`. Setting `NEXT_PUBLIC_COACH_API_URL` still overrides it.
- `resolveCoachBaseUrl` turns it into `…/api/coach-service/api`. That is the form the prod parity run used.
- The next `npm run build:mobile-shell` plus APK build picks it up. Nothing has been built or released by this session.

**Verified against prod `1920efe5`, from origin `https://appassets.androidplatform.net`:**
- The `OPTIONS` preflight for `POST /api/coach-service/api/coach/plan` answers 204, with the app origin, `POST` and `Content-Type` allowed.
- A `POST` with `{}` reaches Render coach and gets its validation 400, with `Access-Control-Allow-Origin` set.
- A `POST` with a real profile (Build muscle, Monday and Thursday, 30 min, Dumbbells) answers **201 with a full 7-day plan in 13.4 s**. Most of that is Render coach fetching live ExerciseDB pages; it is stateless and nothing is stored.

**Expected app behaviour after the update:**
- The catalog cache is keyed by its source URL, so each phone re-downloads the catalog once, all 15 pages, from the Worker.
- After that, opening Coach costs one `sync-status` call (about 0.1 s).

**Rollback:**
- Build the next APK with `NEXT_PUBLIC_COACH_API_URL=https://physiquequest-coach.onrender.com/api`.
- Or, server side, turn the `coach-service` key off: every coach path then passes through to Render coach, so APKs that point at the Worker keep working.

## 5d. 1.9.5 APK rebuilt with the Worker coach URL (2026-12-21, 17:49 UTC, owner's choice)

**The build:**
- `npm run build:mobile-shell`, then `gradlew assembleStandalone -PpqCxxDir=C:/pqcxx`: BUILD SUCCESSFUL.
- The new `artifacts/android/PhysiqueQuest-v1.9.5.apk` is `com.physiquequest.app` 1.9.5, versionCode 35. sha256 `76bd5f149332a32c85ab03292edf3a71820ce46965d4df50d9ca610859ea928f`.
- It replaces the 1.9.5 that the UI/UX review session built at 17:17 UTC (sha256 `6bfddf27…`), which had the Render coach URL.
- **Verified inside the APK:** the shell's only coach URL is `https://pq-api.waletcharlesjames3-ba3.workers.dev/api/coach-service`, and What's New says 1.9.5.
- The APK is built from the whole working tree. So it also carries that session's uncommitted 1.9.5 changes: rest timer, optional emergency contact, label scans, chat, and the others.

**⚠ Release gap: closed on the Worker path by §5e (prod `bc950f33`).**
- 1.9.5 lets users clear their emergency contact: it sends `contactName`/`contactPhone` as `null`.
- Production can't accept that yet:
  - The prod Worker (`1920efe5`) answers `/api/profile` and still lists both fields as required. A `$set` of null is rejected.
  - Render's `profile.schema.ts` and `profile.dto.ts` changes are uncommitted, unpushed and undeployed.
- **To close the gap:**
  1. Deploy the other session's Worker profile edits (`src/routes/profile.ts`, `src/schemas/stage2a.ts`, with tests).
  2. Push the backend change, so Render redeploys and serves older paths.
  3. Retest clearing a contact on 1.9.5.

## 5e. Contact-optional Worker fix deployed (2026-12-21, about 18:00 UTC, owner's go-ahead)

- **Deployed:** prod `pq-api` version **`bc950f33-09be-4072-814c-dee1f7311d4d`**.
  - It contains the UI/UX session's `profile.ts` and `stage2a.ts` edits: `contactName`/`contactPhone` are no longer required on create, and can be set to `null` on update.
  - It also has everything from P3 (`coach-service` on).
  - The deploy copy now matches the working tree's `workers/api` exactly.
- **Rollback:** `npx wrangler rollback 1920efe5-2021-4a9d-af36-01d6f1948d07`. That restores P3 without the contact fix, which brings back the 1.9.5 gap.
- **Checks:**
  - `tsc` is clean, and 33 files with 1955 tests pass, including the new "optional emergency contact" test: create without a contact, set one, clear it with nulls.
  - Prod smoke: `/health` 200; `/ready` 200 (0.75 s); `coach-service` still answered at the edge; `GET`/`PUT /api/profile` without a token still 401.
- **Not done yet:**
  - Render's backend change (`profile.dto.ts`, `profile.schema.ts`) is still uncommitted and undeployed.
    - It matters only for clients that write profiles through Render: APKs older than 1.9.3, and the current Render web site.
    - None of them can clear a contact, so 1.9.5 doesn't depend on it.
    - It ships whenever that work is committed and pushed (push = Render deploy).
- **1.9.5 gap:** closed for the Worker path that 1.9.5 uses.
- **Staging update for the signed-in check:** staging now runs version **`74c38d57`**, built from the same copy as prod `bc950f33` with the staging web assets. That replaces `052b998c`.
  - Rollback: `npx wrangler rollback 052b998c-af54-4a4c-ad21-9f073669f934 --env staging`.
- **Signed-in check done** (owner signed in, about 18:15 UTC), on the owner's real profile. It ran against staging, which runs the same code as prod and shares the prod database:
  1. Read the contact: name, phone and relationship "Partner" were present.
  2. `PUT /api/profile {contactName: null, contactPhone: null, contactRelationship: null}`, as 1.9.5 sends it, returned **200**.
  3. Read back: all three fields empty.
  4. Restored the original values: **200**.
  5. Read back: all three fields **match the original exactly**.
  - Only masked values were printed, and the access token was discarded afterwards.
- **The 1.9.5 gap is closed and verified end to end on the Worker path.**

## 6. What still depends on Render after P1–P5

- **The Render API:**
  - chat
  - scan/foodscan
  - notifications (polled at launch)
  - push devices
  - quests
  - `config`
  - registration, early-access check, password reset/change, Google register, admin 2FA
  - admin console APIs, feedback, storage, privacy, jobs
  - email
  - the backend's interval worker
  - **all traffic from APKs older than 1.9.3**
- **Render coach:** plan generation (live ExerciseDB), plus APKs older than P4.
- **Render web:** only as the fallback and for existing links.

**Ranked follow-ups:**
1. Move `GET /api/notifications`, since every app launch waits on it.
2. Port plan generation to the holder, which has a real CPU budget (stage 2c design A), reading `exercisedb_catalog`.
3. Push users to update their APK; the download site should offer only 1.9.3+.

## 7. Assumptions not verified

- Render env values (the web's `BACKEND_URL`/`COACH_BACKEND_URL`, the coach's `COACH_FRONTEND_URL`), service tiers, and the workspace hours used this month. The dashboard was not signed in.
- That Render coach's CORS accepts the Worker's pass-through. The Worker does not send the browser's Origin on its own wake ping, and pass-through keeps the client's Origin.
- That Render's origin guard accepts the aliased Origin for same-origin web calls (C). This is covered by the staging test in §4.
- That `exercisedb_catalog` holds a complete sync in prod (`sync-status` will tell), and that catalog `order` matches Render's live default order.
- Cookie behaviour on Safari/iOS for the web app is same-origin by design, but untested.
- **The unauthenticated catalog routes have no rate limit in the Worker.** Render has `CoachRateLimitGuard`. Each local catalog call costs 2–3 DO requests, against a limit of 100k/day. Watch this in P2/P3; if it is abused, add the Workers rate-limit binding.
- The real-app cold launch time on a device (§2).
- Stage-2c Task 7 (leaderboard and activity) cutover gates: there is no record that they ran.
