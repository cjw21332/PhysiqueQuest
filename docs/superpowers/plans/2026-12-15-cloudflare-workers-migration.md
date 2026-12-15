# Cloudflare Workers Backend Migration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move the PhysiqueQuest API off Render's sleeping free tier onto Cloudflare Workers, one route group at a time, with no outage and no forced sign-out.

**Architecture:** A new Hono Worker (`workers/api`) takes over the public API address. Routes that have been moved to it are answered at the edge. Every route that hasn't been moved yet is passed through unchanged to the existing NestJS service on Render (strangler pattern). Each phase moves one route group and turns off one piece of Render. Render is only shut down once nothing is passed through any more.

**Tech Stack:** Cloudflare Workers (Workers Paid plan), Hono 4, Wrangler 4, `@cloudflare/vitest-pool-workers`, `jose` (JWT + Google JWKS), `bcryptjs` (verify only), WebCrypto PBKDF2, R2, Cron Triggers. Database is chosen by the Phase 0 spike (Task 1).

**Spec:** No separate spec. The requirements came from the 2026-12-15 session: stop the cold starts that left "Logging in…" spinning, and move to Workers. The inventory below is the source of truth for scope.

## Inventory (backend/src, 2026-12-15)

- **Routes:** 169 routes in 35 controllers. The largest groups are auth (32), workouts (13), coach (11), nutrition (10), admin dashboard (10) and dataset (7). There is also a separate standalone coach app in `coach/standalone-coach.module.ts` (`COACH_PORT`).
- **Data:** about 40 MongoDB collections. 26 use Mongoose schemas; the rest are reached directly through `connection.collection()`, e.g. `audit_logs`, `analysis_jobs`, `early_access`, `account_lifecycle` and `exercisedb_catalog`. A second database comes in through `EXERCISE_CATALOG_MONGODB_URI`. Transactions/aggregations are used in auth, privacy (account lifecycle fence), push, storage, workouts and admin analytics.
- **Background work:** `CatalogSyncService` runs a `setInterval` every 1.5 s, `LocalChatProvider` runs a warm-up interval, and `FoodScanUsageService`, `EarlyAccessService` and `EmailVerificationService` each do work on startup.
- **CPU-heavy parts:** `bcrypt.hash/compare` in `auth/auth.service.ts` (cost 10 for users, 12 for admin), Mongoose document hydration, and class-validator.
- **Node-only APIs:** `node:http`, `node:https`, `node:dns` and `node:net` in `chat/local-chat.provider.ts`; `node:crypto` in 29 files; `Buffer` in `config/environment.ts`.
- **External services:** OpenAI, Google GenAI, Google ID tokens, Expo push, EmailJS (frontend), S3-compatible storage (`@aws-sdk/client-s3`), Sentry, PoseTracker.
- **Config:** 36 environment variables, including `JWT_SECRET`, `MONGODB_URI` and `HEALTH_DATA_ENCRYPTION_KEY`.

## Global Constraints

- Plan: **Workers Paid ($5/mo)**. The Free plan caps each request at 10 ms of CPU, and a single bcrypt compare at cost 10 takes about 50–100 ms, so password log-in can't run on Free.
- The API address the apps use stays `https://<api-host>/api/...`. Paths, request bodies, response shapes and status codes must stay byte-for-byte compatible with what `frontend/lib/api.ts` expects.
- Access tokens already issued by NestJS (HS256, `JWT_SECRET`, payload `{ sub, sessionVersion, sid, tokenVersion: 2 }`, 15 min) must keep working on the Worker. Nobody gets signed out by a cutover.
- Existing bcrypt hashes stay valid. The Worker verifies them with `bcryptjs` and replaces them with a PBKDF2 hash after a successful log-in.
- `/health` and `/ready` stay outside the `/api` prefix (see `backend/src/application.ts:46`).
- Each phase can be rolled back by changing one wrangler route or env var, so traffic goes back to Render without a redeploy.
- No new state-management library on the frontend (AGENTS.md). The frontend only changes where the API base URL is set.

## Review Focus

1. **Multiple `Set-Cookie` headers through the pass-through:** session refresh sets more than one cookie, and the Worker must forward each one, not join them into one header. Test in Task 2.
2. **Large uploads through the pass-through:** base64 progress and scan photos run to several MB, so the Worker must stream request bodies to Render and not cap them below Express's limit. Test in Task 2.
3. **A Nest-issued token used on the Worker mid-session:** someone signed in before cutover calls a moved route and is accepted, not shown a 401. Test in Task 3.
4. **Admin bcrypt hashes at cost 12:** compare must still succeed, and the rehash must not change the admin role or `mustChangePassword`. Test in Task 4.
5. **Render asleep behind the pass-through:** a passed-through request waits up to 90 s (matching `AUTH_TIMEOUT_MS` in the frontend) and then answers 504 JSON in the API's error shape, not a Cloudflare HTML page. Test in Task 2.

---

## Phase 0: Decide the database (spike, no production change)

### Task 1: Database spike: MongoDB driver on Workers vs. moving the data

**Files:**
- Create: `workers/spike-db/` (thrown away afterwards; only the write-up is kept)
- Create: `docs/superpowers/specs/2026-12-workers-db-decision.md`

**Interfaces:**
- Produces: a decision recorded in the spec file as either `DB=mongo-driver` or `DB=postgres-hyperdrive` or `DB=d1`. Task 3 onwards uses the chosen adapter behind `getDb(env: Env): Db`.

- [ ] **Step 1:** Deploy a throwaway Worker with `compatibility_flags = ["nodejs_compat"]` that uses the official `mongodb` driver to run `profiles.findOne({ userId })` against Atlas `main`, using a read-only Atlas user created for the spike.
- [ ] **Step 2:** Measure over 50 requests: p50 and p95 wall time, CPU time (from `wrangler tail`) and error rate, both from a cold isolate and from a warm one.
- [ ] **Step 3:** Use these thresholds: pass if p95 is under 400 ms, CPU is under 50 ms and there are 0 connection errors. If it fails, estimate the work to move the data, counting collections and transactions from the inventory, for Neon Postgres + Hyperdrive and for D1. Then choose.
- [ ] **Step 4:** Write the decision, the numbers, and the per-collection data plan (keep / move / drop) into the spec file. Commit.

```bash
git add docs/superpowers/specs/2026-12-workers-db-decision.md
git commit -m "Workers: database spike results and decision"
```

**Stop here and get the user's approval before Phase 1.** If the data has to move, Phase 2's plan grows a data-migration task for each collection.

---

## Phase 1: Worker in front, pass-through to Render, sessions at the edge

### Task 2: Worker scaffold and pass-through

**Files:**
- Create: `workers/api/package.json`, `workers/api/wrangler.toml`, `workers/api/tsconfig.json`, `workers/api/vitest.config.ts`
- Create: `workers/api/src/index.ts` (Hono app and route table)
- Create: `workers/api/src/proxy.ts`
- Test: `workers/api/test/proxy.test.ts`

**Interfaces:**
- Produces: `type Env = { ORIGIN_URL: string; MOVED_ROUTES: string; JWT_SECRET: string; GOOGLE_WEB_CLIENT_ID: string; MONGODB_URI?: string; DB?: D1Database }` in `src/env.ts`. `MOVED_ROUTES` is a comma-separated list of route keys (e.g. `auth-session`) that the Worker answers itself; any key not in the list passes through. Setting it to `""` is the rollback switch.
- Produces: `proxyToOrigin(req: Request, env: Env, timeoutMs = 90_000): Promise<Response>`.
- Produces: `app.get('/health')` → `{ status: 'ok' }` and `app.get('/api/config')` with the same JSON as `health.controller.ts` `config()`, built from `env`. `/api/config` also calls `ctx.waitUntil(fetch(env.ORIGIN_URL + '/health'))`, so the app's `wakeApi()` ping keeps waking Render while routes still pass through.

- [ ] **Step 1: Write the failing tests.** Mock the origin with `fetchMock` from `cloudflare:test`.
  - `passes unknown routes to origin unchanged`: `POST /api/workouts` with a JSON body and an `Authorization` header reaches the origin with the same method, path, query, body and headers. `Host` is rewritten to the origin.
  - `forwards every Set-Cookie`: the origin sends two `Set-Cookie` headers and the response has `getSetCookie().length === 2`.
  - `streams a 6 MB body`: the origin receives exactly 6 MB.
  - `answers 504 JSON when origin hangs`: the origin never responds and `timeoutMs = 50` → status 504, body `{ statusCode: 504, message: 'The server is waking up. Please try again.' }`.
  - `health is local`: `GET /health` → 200 `{ status: 'ok' }` with no origin call.
  - `config wakes origin`: `GET /api/config` answers locally and makes exactly one background `GET <origin>/health`.
  - `empty MOVED_ROUTES passes everything`: with `MOVED_ROUTES=""`, `POST /api/auth/session/login` reaches the origin.
- [ ] **Step 2:** Run `cd workers/api && npx vitest run test/proxy.test.ts`. Expected: FAIL, because the module doesn't exist yet.
- [ ] **Step 3:** Implement `proxyToOrigin` with `fetch(new Request(originUrl, req), { signal: AbortSignal.timeout(timeoutMs) })` and pass `redirect: 'manual'`. Mount it as the Hono `app.all('*')` fallback after all local routes.
- [ ] **Step 4:** Run the tests again. Expected: PASS (7 tests).
- [ ] **Step 5:** `npx wrangler deploy --env staging` with `ORIGIN_URL=https://physiquequest-api.onrender.com`. Smoke test: `curl https://<staging>.workers.dev/health` → 200 in under 100 ms; `curl https://<staging>.workers.dev/api/config` → JSON matching Render.
- [ ] **Step 6: Commit.** `git add workers/api && git commit -m "Workers: API worker with pass-through to Render"`

### Task 3: Accept Nest-issued access tokens

**Files:**
- Create: `workers/api/src/auth/jwt.ts`
- Create: `workers/api/src/db.ts` (the adapter chosen in Task 1)
- Test: `workers/api/test/jwt.test.ts`, with a fixture token made by `backend` using `@nestjs/jwt` and a test secret

**Interfaces:**
- Consumes: `Env`, `getDb` decision from Task 1.
- Produces: `verifyAccess(token: string, env: Env): Promise<{ userId: string; sid: string; sessionVersion: number } | null>`; `requireUser` Hono middleware that sets `c.var.user` or answers 401 `{ statusCode: 401, message: 'Session expired. Sign in again.' }`.
- Produces: `getDb(env: Env): Db` with `users`, `auth_sessions` and `profiles` collections or tables.

- [ ] **Step 1: Write the failing tests.**
  - `accepts a token signed by Nest`: the fixture verifies to `{ userId, sid, sessionVersion }`.
  - `rejects tokenVersion !== 2`, `rejects expired`, `rejects wrong secret`.
  - `rejects a revoked session`: the `auth_sessions` row for `sid` is revoked → `requireUser` answers 401. This check must match `jwt.strategy.ts`.
- [ ] **Step 2:** Run `npx vitest run test/jwt.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement with `jose.jwtVerify(token, new TextEncoder().encode(env.JWT_SECRET), { algorithms: ['HS256'] })`, then do the same session-version and revocation lookup as `backend/src/auth/jwt.strategy.ts`.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5: Commit.**

### Task 4: Move the session routes

Move only `POST /api/auth/session/login`, `POST /api/auth/session/google/login`, `POST /api/auth/session/refresh` and `POST /api/auth/logout`. The other 28 auth routes keep passing through.

**Files:**
- Create: `workers/api/src/auth/password.ts`, `workers/api/src/auth/google.ts`, `workers/api/src/auth/session.ts`, `workers/api/src/routes/auth.ts`
- Test: `workers/api/test/auth-routes.test.ts`, plus a contract fixture recorded from Render for each route

**Interfaces:**
- Consumes: `getDb`, `verifyAccess` (Task 3).
- Produces: `verifyPassword(plain: string, stored: string): Promise<{ ok: boolean; rehash?: string }>`. It accepts `$2a$`/`$2b$` bcrypt and `pbkdf2$sha256$<iter>$<salt>$<hash>`, and returns `rehash` whenever the stored hash is bcrypt.
- Produces: `issueSession(db, user, req): Promise<{ user: { id; name; email }; access_token: string; expires_in: number; cookies: string[] }>`. Its output must match `backend/src/auth/session.service.ts:32` field for field.
- Produces: `verifyGoogleIdToken(idToken: string, env: Env): Promise<{ email: string; name: string; sub: string }>`, using `jose.createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'))` with audience `env.GOOGLE_WEB_CLIENT_ID`.

- [ ] **Step 1: Write the failing tests.**
  - `login returns the same shape as Render`: response keys and cookie names equal the recorded fixture.
  - `bcrypt cost 10 user logs in and is rehashed to pbkdf2`: after log-in, `users.passwordHash` starts with `pbkdf2$sha256$`.
  - `admin with cost-12 hash logs in; role and mustChangePassword unchanged` (Review Focus 4).
  - `wrong password → 401 with Render's message`; the rate limit writes to `auth_rate_limits` exactly as `auth-rate-limit` does.
  - `google login with an unknown email → same status/message as Render`; `refresh rotates sid`; `logout revokes the session`.
- [ ] **Step 2:** Run `npx vitest run test/auth-routes.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement. PBKDF2 uses `crypto.subtle.deriveBits` with SHA-256, 100 000 iterations and a 16-byte salt. Port the business rules from `auth.service.ts` and `google-auth.service.ts` exactly: early-access gate, verification enforcement, sign-in event rows.
- [ ] **Step 4:** Run the tests. Expected: PASS. In staging, `wrangler tail` shows CPU under 150 ms for a bcrypt log-in and under 30 ms for a PBKDF2 log-in.
- [ ] **Step 5: Commit.**

### Task 5: Point the apps at the Worker

**Files:**
- Modify: `workers/api/wrangler.toml` (production route on the custom API domain)
- Modify: `mobile/app.json` (`EXPO_PUBLIC_API_URL`), `frontend/lib/apiBaseUrl.mjs` (production default) and any `onrender.com` API string in `frontend/` or `promo/`
- Modify: `backend/src/auth/early-access.service.ts` CORS/redirect origins, if they reference the API host
- Test: `frontend/tests/api-base-url.test.mjs`

- [ ] **Step 1:** Update `api-base-url.test.mjs` so the production default is the new API host. Run `node --test frontend/tests/api-base-url.test.mjs`. Expected: FAIL.
- [ ] **Step 2:** Change the defaults. Rerun. Expected: PASS.
- [ ] **Step 3:** Deploy the Worker to production. Build a new APK (follow the android-apk-build steps), install it on the phone, and check: cold app start → log-in finishes in under 3 s while Render is asleep; Home loads (passed through, so it may still be slow; Phase 2 fixes that).
- [ ] **Step 4:** Rollback check: `npx wrangler secret put MOVED_ROUTES` with an empty value → every route passes through to Render and log-in still works on the phone. Then set it back to `auth-session`.
- [ ] **Step 5: Commit.** Ask the user before pushing, because a push deploys Render and Vercel.

---

## Later phases (each gets its own plan, written after the previous phase ships)

| Phase | Moves | Turns off on Render | Main risk |
|---|---|---|---|
| 2 | First-screen reads and writes: `/profile`, `/settings`, `/activity/state`, `/nutrition*`, `/progress*`, `/workouts*`, `/coach/plan`, `/sync`, `/leaderboard` | none (still passing through the rest) | Mongoose-level validation and the `HEALTH_DATA_ENCRYPTION_KEY` field encryption have to be ported exactly |
| 3 | `/coach/*`, `/chat`, `/foodscan*`, `/workouts/:id/ai-summary`, standalone coach app | the `COACH_PORT` service | `local-chat.provider.ts` uses `node:http`/`node:dns`, so it must be rewritten on `fetch`; OpenAI calls must finish within the Worker's wall-time limits |
| 4 | `/storage/*` (S3 → R2), `/push/*`, `/notifications/*`, `/feedback`, `/privacy/*` (account lifecycle fence), `/admin/*`, `/dataset/*`, `/pose*`, `/jobs/*` | — | Transactions in privacy/storage/push; the 1.5 s `setInterval` worker becomes Cron Triggers or Queues |
| 5 | The remaining auth routes (registration codes, password reset/change, device sessions, admin 2FA) | the Render web service; delete `ORIGIN_URL` | Email flows; one week of watching Sentry with zero passed-through requests before the shutdown |
