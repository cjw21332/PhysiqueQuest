# Workers Stage 2c — Activity and leaderboard at the edge — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Home's activity card (`GET /activity/state`) and the leaderboard (`GET /leaderboard`) no longer wait for Render. These are the last two calls Home makes to Render when the app opens.

**Architecture:** Same strangler pattern as Phases 2 and 3: `dataRoutes`, `fencedWrite`, verbatim copies of pure modules guarded by drift tests, and Node-made fixtures.
- **Two keys:**
  - `leaderboard`: `GET /leaderboard?period`.
  - `activity`: `GET /activity/state?timezone`, which calls the leaderboard code internally.
- **Order:** the leaderboard ships first, because the activity route depends on it.
- **Stays on Render:**
  - `PUT /activity/state`. No app build calls it: only `frontend/lib/api.ts:626` defines it, and nothing references that.
  - `/leaderboard/strength` and `/leaderboard/photos`. Home doesn't call them at startup.

**Why these routes are heavy:** both are cross-user, and both write on a plain GET.
- **Cross-user scans:** `computePoints` reads every completed workout (with its sets) and every `nutrition` document (meals and water). `/activity/state` runs it twice: once for `all` and once for `week` in `rankerView`.
- **Snapshot writes:** `captureSnapshot` makes one fenced upsert per ranked user, on every request.
- **Weekly pass:** `ensureRankerWeek` writes once per user, for everyone, on the first request after Monday 00:00 UTC.
- **Quest chain:** `/activity/state` also saves the user's quest chain.
- So cost grows with the number of users, and **Task 1 measures that cost before any code is written.**

**Tech Stack:** Hono 5, Wrangler 4, `@cloudflare/vitest-plugin`, mongodb 7 via `MongoHolder`. No new dependency.

**Spec:** the Render code is the spec. Behaviour must match these files:
- `backend/src/leaderboard/leaderboard.service.ts`, `ranker-quest.ts`, `leaderboard.controller.ts`, `schemas/leaderboard-snapshot.schema.ts`
- `backend/src/activity/activity.service.ts`, `quests.ts`, `quest-chain.ts`, `meal-mission.ts`, `activity.controller.ts`
- `backend/src/nutrition/saved-scan-meals.ts`, `backend/src/workouts/personal-records.ts`
- The `workouts.service.ts` helpers `creditHistory`, `personalRecordDays`, `trainingToday` and `trainingLog`. `summary` is already ported in `src/routes/workouts.ts`.

Also read port map §2.3 and the Leaderboard section, and the risk table row for these routes.

## Global Constraints

- **From Phases 2 and 3:**
  - **Parity:** status, body and headers match Render.
  - **Mounting:** routes answer at `/api` and `/api/v1`.
  - **Writes:** every write goes through `db.fenced` with the caller's generation.
- **Holder operations:** no route may depend on a holder operation added in the same deploy.
  - **Upserts:** never add `upsert` to the holder's `updateOne`, because old holders would silently ignore the flag. Use the fenced `findOneAndUpdate` with `upsert: true` and the model kit's `'updateOne'` semantics: no `__v`, and `leaderboard_snapshots` uses `timestamps: true`.
- **Read-compute-write:** for `ensureRankerWeek` and `saveChain`, read outside the fence, then do a fenced conditional write with Render's compare-and-set filter. A duplicate key (E11000) or a missed match is a skip, as on Render.
- **Awaits:** match Render. The ranker pass is awaited before scoring. `captureSnapshot` runs via `c.executionCtx.waitUntil`, never awaited.
- **Time:** the pure modules use only UTC getters, checked on 2026-12-16. Keep it that way: the drift tests compare the copies line for line with the backend.
- **Deploy and push:** never without the owner's go-ahead.

## Review Focus

1. **Snapshots on concurrent first loads:** ten phones opening at once make ten times N snapshot upserts. They must not exhaust the holder's capacity or the per-request subrequest limit. Covered by Task 1's numbers and Task 3 test `snapshot writes run after the response`.
2. **The weekly pass running twice:** two requests just after Monday 00:00 UTC must leave each user with one `rankerQuest` advance. Covered by Task 3 test `second concurrent pass changes nothing`.
3. **Points parity across users:**
   - Scan-saved meal days, water at 8 or more glasses, and personal-record days (150 points).
   - The tie-break on last scoring day.
   - Hidden users are left out, except the caller.
   - Covered by Task 2's fixtures from the real `computePoints`.
4. **Quest chain save:** the chain advances exactly once per completed quest, even when Render and the edge both serve that user in the same minute. Covered by Task 4 test `chain save is compare-and-set`.
5. **Parity runs:** these GETs write, so the parity script must call Render and the Worker one after the other, never at the same time (Task 5).

---

### Task 1: Measure first — **owner input needed, no code**

- [ ] **Step 1: the owner reads these numbers.**
  - **From Atlas → Browse Collections:** document count and size for `users`, `account_lifecycle` (count with `status: active`), `workout_sessions` (count with `status: completed`), `nutrition` and `leaderboard_snapshots`.
  - **From the Cloudflare dashboard → Workers & Pages → Plans:** whether the account is on Free or Paid. Production requests already ran at 25–28 ms CPU without failing, which points to Paid, but this needs confirming.
- [ ] **Step 2: decide the design from the numbers.**
  - **Port as designed (Tasks 2–5) if all of these hold:**
    - active users × 2 (snapshot writes and the weekly pass) stays well under the subrequest limit (1,000 on Paid, 50 on Free);
    - the projected `nutrition` and completed-workout data is under about 2 MB;
    - the plan is Paid.
  - **Otherwise, stop and re-plan.** One option is a cron-built leaderboard table that both routes read. Ledger the numbers and the decision.
- [ ] **Step 3: owner decisions.** Record each in the ledger.
  - **(a) `PUT /activity/state` stays on Render.** Recommended.
  - **(b) Fix the wipe in the backend.** Today the PUT drops `questChain` and `rankerQuest`. Fixing it would be a separate task; it is not part of this stage.
  - **(c) Weekly pass:** a Worker Cron Trigger just after Monday 00:00 UTC (recommended; it changes `wrangler.toml`), or keep running the pass on the first request, as Render does.

## Re-plan for the Free plan (owner decision 2026-12-16)

**Task 1 results:**
- **Data:** 11 users, 42 completed workouts (198 KB), 3 nutrition docs (68 KB), 96 snapshots, nobody hidden. Small enough.
- **Plan:** Cloudflare **Free**. That means 10 ms CPU and 50 subrequests per invocation, and the same limits apply to Cron Triggers.
- **Consequences:**
  - A schedule-built table doesn't escape the CPU limit. The rebuild itself would still have to fit in 10 ms.
  - Scoring cannot run in the Worker.
  - Routes already shipped log 17–28 ms CPU with outcome `ok`. The docs say only occasional overruns are tolerated.

**The two unknowns are measured, not inferred (Task 1b).** The probe result picks exactly one design for Tasks 2 onwards.
- **Design A (the holder has real CPU):**
  - `MongoHolder` is SQLite-backed (`new_sqlite_classes`), where the docs give 30 s CPU per request.
  - Scoring runs inside the holder as one operation that returns ranked rows. The board stays exact.
  - Snapshots and the weekly pass become one holder call each, so the per-user term disappears.
- **Design B (the holder is capped near 10 ms too):**
  - Both routes stay on Render, and Stage 2c closes with that ruling.
  - An edge cache of Render's answers is possible, but it needs a new storage binding and owner approval. It is not planned.

### Task 1b: Free-plan probe (staging only, removed afterwards)

**Files:**
- A temporary probe route `GET /__probe/*` in staging only, behind the `probe` key.
- A temporary holder operation `probeScore`: a verbatim `computePoints` over the real data that returns only counts.

**Holder rule:** the probe ships in its own deploy.

- [ ] **Step 1:** Deploy to staging with the owner's go-ahead.
  - `GET /__probe/subrequests` makes 60 sequential holder reads (`findOne` on `account_lifecycle` by `_id`).
  - `GET /__probe/score` makes one `probeScore` call.
- [ ] **Step 2:** Call each one 5 times. Read `outcome` and `cpuTime` from the staging tail for the Worker and holder events.
  - **Pass:** subrequests are `ok` all 5 times, meaning holder calls don't count against the 50, or the budget is larger. Score is `ok` with holder CPU over 10 ms and no `exceededCpu`, so the holder really has its own budget.
- [ ] **Step 3:** Remove the probe and redeploy staging. Ledger the numbers and the design (A or B).

### Design A tasks (only if Task 1b passes)

- **Task 2:** Verbatim copies (`ranker-quest.ts`, `quests.ts`, `quest-chain.ts`, `meal-mission.ts`, `saved-scan-meals.ts`, `personal-records.ts`) with drift tests, plus `computePoints` fixtures from Node.
- **Task 3:** New holder operations in their own deploy, before any route uses them:
  - `leaderboardRows(period, start, end?)`: points, `lastDay`, penalties, names, hidden, previous ranks. Returns only what the response needs.
  - `captureSnapshots(period, boundaryKey, ranked, generations)`: Render's per-subject fenced upserts, run inside the holder.
  - `rankerPass(week)`: Render's `ensureRankerWeek`, inside the holder.
- **Task 4:** `GET /leaderboard` (key `leaderboard`).
  - Calls: `rankerPass`, `leaderboardRows`, `captureSnapshots` via `waitUntil`.
  - Assembly: standings, movement, `fallen`, `self`, `context`.
  - Tests are the ones listed in the original Task 3.
- **Task 5:** `GET /activity/state` (key `activity`).
  - The per-user reads, the chain compare-and-set, and two `leaderboardRows` calls (`all` with capture, `week` without).
  - Tests are the ones listed in the original Task 4.
- **Task 6:** Weekly Cron Trigger (owner decision (c)): Monday 00:05 UTC calls `rankerPass`, which is one holder call.
- **Task 7:**
  - Parity runs one after the other (Render first).
  - **Cutover condition:** the staging tail shows the new Worker routes under 10 ms CPU with outcome `ok`.
  - Then the phone check, then the cold-start check.

### Final review

A fresh reviewer on the most capable model reviews the whole range, using this Review Focus verbatim and the ledger rulings. Then one fix pass.
