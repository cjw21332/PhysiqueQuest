# Workers Phase 3 — Coach at the edge — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The Worker answers the coach routes the app uses on every visit (saved programs, personal exercises, and the saved weekly plan Home loads), so opening the app no longer waits for Render.

**Architecture:** Same strangler pattern and shared request layer as Phase 2 (`dataRoutes`, `fencedWrite`, `ok`).
- **Two keys:**
  - `coach-data`: `/coach/status`, `/coach/programs*` and `/coach/personal-exercises*`.
  - `coach-plan`: the **saved-plan hit path** of `GET /coach/plan`, plus `PUT /coach/plan/day|week`.
- **Plan misses go to Render unchanged.** When no saved plan matches, the request passes through: generation, ExerciseDB paging and OpenAI stay there. A wrong `contextHash` at the edge only costs speed, because Render recomputes it and finds or creates the row. Existing rows are never orphaned.
- **Stays on Render:** `POST /coach/equipment-check` (an OpenAI image call), the standalone `coach-main` app, and `/exercises*`.

**Tech Stack:** Hono 5, Wrangler 4, `@cloudflare/vitest-plugin`, mongodb 7 via `MongoHolder`, Web Crypto (SHA-256, AES-GCM). zod is pending owner approval (Task 1).

**Spec:** the Render code is the spec. Behaviour must match these files:
- `backend/src/coach/coach.controller.ts`, `coach.service.ts`, `coach-planner.ts`, `movement-curation.ts`
- `saved-programs.service.ts`, `personal-exercises.service.ts`, `saved-program.schema.ts`, `personal-exercise.schema.ts`, `coach-program.schema.ts`
- `backend/src/common/ai-rate-limit.guard.ts`, `backend/src/privacy/lifecycle-quota.ts`
- `backend/src/profile/body-index.ts`, `backend/src/feedback/feedback.service.ts`

Also read `docs/superpowers/specs/2026-12-workers-phase-2-port-map.md` §0 for the shared rules and §2.7 for the coach plan notes.

## Global Constraints

- **Parity.** Every status, body and header the client can see matches Render. Any deliberate difference needs a ledgered ruling.
- **Mounting.** Routes answer at `/api/x` and `/api/v1/x`, case-insensitive, and ignore a trailing slash.
- **Writes.** Every user-owned write goes through `db.fenced(userId, generation, ops)` using the generation from `verifyAccess`. That includes the AI quota buckets on `auth_rate_limits`.
- **Holder operations.** A route must not depend on a holder operation added in the same deploy. Holders keep running their old code for minutes after a deploy. Use only operations already in `db.ts` `METHODS`/`FencedOp`, or ship the new operation one deploy ahead.
- **Timestamps.** `saved_programs`, `personal_exercises` and `coach_programs` all use `timestamps: true`. Every Worker upsert sets `updatedAt`, and sets `createdAt` on insert only, exactly as Mongoose does.
- **Body parsing.** A request that might pass through must clone `c.req.raw` before the body is read, so Render receives it untouched.
- **AI quota.** Limits are `AI_RATE_LIMIT_PER_USER_HOUR=30` and `AI_RATE_LIMIT_GLOBAL_DAY=500` (backend defaults), set as Worker vars. **The owner confirms the Render dashboard values before Task 6 ships.**
- **Dependencies.** No new runtime dependency without the owner's approval.
- **Cutover.** A key goes live in production only after its live parity diff is clean and the phone check passes. Rollback is a redeploy without the key.
- **Deploy and push.** Never push the branch without the owner's go-ahead, because a push redeploys Render.

## Review Focus

1. **Hash drift.** The Worker's `contextHash` differs from Render's for one profile shape: legacy weekday initials, a mixed-case equipment alias, injuries without `healthConsentAt`, or an `age` in a non-default band. The expected result is still a correct plan (via a pass-through), never a second `coach_programs` row. Covered by the fixtures in Task 4 and by Task 6 test `miss proxies without consuming quota`.
2. **Quota counted twice or not at all.**
   - A plan hit counts exactly one hit on each bucket.
   - A miss counts zero hits at the Worker (Render then counts one).
   - Over the limit returns 429 with Render's `Retry-After`.
   - Covered by Task 6.
3. **Programs list order after a Worker write.** A program saved by the Worker sorts by `updatedAt` exactly as a Render-saved one would, and personal exercises sort by `createdAt`. Covered by Task 3 test `upsert sets timestamps like Mongoose`.
4. **The PUT plan body survives a pass-through.** `PUT /coach/plan/day` arriving with no saved plan for the current hash reaches Render with its full body. Covered by Task 7.
5. **zod's output is what gets stored.**
   - `.trim()` changes strings.
   - Non-strict objects drop unknown keys: `savedProgramSchema` stores `parsed.data`.
   - Stored rows must match what Render would store.
   - Covered by Task 1's fixtures, which check both the verdict and the transformed output.

---

## Stage 3a — programs and personal exercises (`coach-data`)

### Task 1: Coach validation parity — **owner decision first**

**Decision for the owner:** pick one, or Task 1 doesn't start.
- **(A, recommended) Add `zod` to `workers/api`, pinned to the exact version in `backend/node_modules/zod`.**
  - The schemas are copied verbatim, so parity holds by construction.
  - Cost: one dependency, about 60 KB in the bundle.
- **(B) Hand-port the four schemas.**
  - The schemas: `savedProgramSchema`, `personalExerciseSchema`, `dayUpdateSchema`, `weekUpdateSchema`.
  - Use the existing `src/http/validate.ts` style.
  - Cost: more code. Every rule (trim, strict, refine, regex, int ranges, enum) must be re-checked against the fixtures.

**Files:**
- Create `backend/scripts/coach-validation-fixtures.spec.ts`, `workers/api/src/schemas/coach.ts` and `workers/api/test/fixtures/coach-validation.json`.
- Test `workers/api/test/coach-validation.test.ts`.

**Interfaces:** Produces `parseSavedProgram`, `parsePersonalExercise`, `parseDayUpdate` and `parseWeekUpdate`. Each has the signature `(body: unknown) => { ok: true; data } | { ok: false }`. `data` must be byte-equal to zod's `parsed.data`.

- [ ] **Step 1:** Fixture generator. Run with `DUMP_FIXTURES=1`, same pattern as `validation-fixtures.spec.ts`. It runs the real backend schemas over about 150 cases per schema and records `{input, success, data}`.
  - Accepted cases: valid, whitespace to trim, and boundary lengths and counts.
  - Rejected cases: unknown keys (strict), duplicate exercise IDs, duplicate `dayIndex`, `programVersion` not 64 hex characters, a non-integer `sets`, and an `_id` without the `personal-` prefix.
  - Mixed: `null` versus a missing optional field.
- [ ] **Step 2:** Test `matches zod verdict and output on every fixture`. Run `cd workers/api && npx vitest run test/coach-validation.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement `src/schemas/coach.ts`. Under (A), copy the schemas verbatim. Under (B), hand-port them. Rerun. Expected: PASS.
- [ ] **Step 4:** Commit `Coach validation parity from the backend's real zod schemas`.

### Task 2: `GET /coach/status` and the `coach-data` group

**Files:**
- Create `workers/api/src/routes/coach-data.ts`.
- Modify `workers/api/src/app.ts`.
- Test `workers/api/test/coach-data.test.ts`.

**Interfaces:**
- Produces `coachDataRoutes(deps)` with key `coach-data`.
- Owned routes:
  - `GET status`
  - `GET programs`, `PUT programs/:id`, `DELETE programs/:id`
  - `GET personal-exercises`, `PUT personal-exercises/:id`, `DELETE personal-exercises/:id`
- `POST equipment-check` and everything under `plan` are not owned.

- [ ] **Step 1:** Write these tests, then run them. Expected: FAIL.
  - `status returns Render's static body`, which is controller line 21 verbatim.
  - `equipment-check passes through with its body`.
  - `unowned when key off`.
  - `401 without token`.
- [ ] **Step 2:** Implement and mount the group. Rerun the whole suite. Expected: PASS.

### Task 3: Programs and personal exercises

**Files:**
- Modify `workers/api/src/routes/coach-data.ts` and `workers/api/test/memory-db.ts` (if it needs `$setOnInsert` timestamps).
- Test `workers/api/test/coach-data.test.ts`.

**Interfaces:** Consumes Task 1's parsers and `fencedWrite`.

**Render semantics to reproduce:**
- **Lists.**
  - `programs` is `find({userId}).sort({updatedAt:-1}).limit(30)` and maps rows to `{...program, updatedAt: ISO}`.
  - `personal-exercises` is `.sort({createdAt:1}).limit(200)` and maps rows to `{_id: exerciseId, name, targetMuscle, equipment, pose:'missing'}`.
- **Save.**
  - Bad body, or a body whose id doesn't match the path, returns 400 `Check the program name, days and exercises, then try again.` For exercises: `Check the exercise name, muscle and equipment, then try again.`
  - Over the cap returns 409 `You can keep up to 30 programs. Delete one to save another.` or `You can keep up to 200 exercises. Delete one to add another.`
  - The cap check is an unfenced existence read plus a count, the same as Render.
    - Use `findOne` with a projection for existence.
    - Count with `countDocuments` (already in `METHODS`).
  - The write is a fenced `findOneAndUpdate` upsert:
    - Programs: `$set: {program}`. Exercises: `$set: {name, targetMuscle, equipment}`.
    - `$setOnInsert`: the keys plus `createdAt`.
    - `$set.updatedAt` is now. `__v: 0` on insert.
  - Programs save returns the list. Exercises save returns `{saved:true}`.
- **Delete.** A fenced `deleteOne`. Programs return the list; exercises return `{removed:true}`.

- [ ] **Step 1:** Write these tests, then run them. Expected: FAIL.
  - `list sorts and maps like Render`
  - `save validates and rejects id mismatch`
  - `upsert sets timestamps like Mongoose`
  - `cap returns 409 only for a new id`
  - `delete is fenced and returns the list`
  - `stale generation write is rejected`
  - `exercise list maps exerciseId to _id`
- [ ] **Step 2:** Implement. Rerun the whole suite. Expected: PASS.
- [ ] **Step 3:** Extend `scripts/parity.ps1` with `GET /coach/programs` and `GET /coach/personal-exercises`.
- [ ] **Step 4:** Deploy to staging with `coach-data` in `MOVED_ROUTES`. Owner runs parity. Expected: all PASS.
- [ ] **Step 5:** Phone check, against staging or production with the owner's go-ahead:
  - Save a program, rename it, delete it.
  - Add a personal exercise, then delete it.
  - Render's read afterwards shows the same order.
- [ ] **Step 6:** Commit `Workers: coach programs and personal exercises at the edge`. After the owner's go-ahead, deploy production with `coach-data`.

---

## Stage 3b — the saved weekly plan (`coach-plan`)

### Task 4: Planner copy and `contextHash` parity

**Files:**
- Create these verbatim copies, with imports rewritten only:
  - `workers/api/src/coach/coach-planner.ts`
  - `workers/api/src/coach/movement-curation.ts`
  - `workers/api/src/coach/body-index.ts`
- Create `workers/api/src/coach/context.ts`, `backend/scripts/coach-context-fixtures.spec.ts` and `workers/api/test/fixtures/coach-context.json`.
- Test `workers/api/test/coach-context.test.ts`.

**Interfaces:** Produces `coachProgramContext(profile, values, feedback?) => Promise<{ context, contextHash, equipment, schedule }>`.
- Async, because it uses Web Crypto SHA-256.
- The hash must be byte-equal to Render's `createHash('sha256').update(JSON.stringify({...}))` over the same object, keys in the same insertion order.
- The profile is the decrypted lean profile. Render's `post('findOne')` hook decrypts it, and the Worker's Stage 2a profile read already does the same.

- [ ] **Step 1:** Fixture generator. Runs the real `coachProgramContext` over a matrix and records `{profile, values, contextHash}`. The matrix covers:
  - each goal
  - day sets: full names, legacy initials, indexed ids
  - age bands: missing, under 35, each later band
  - injuries and health risks, with and without `healthConsentAt`
  - equipment: aliases, casing, `Full gym`, empty, and only from `settings.values`
  - `duration` from the profile versus from settings versus the default
  - conditions with duplicates and spacing
- [ ] **Step 2:** Write these tests, then run them. Expected: FAIL.
  - `planner copies match the backend files except imports`. It reads both files and strips import lines.
  - `contextHash matches Render on every fixture`.
- [ ] **Step 3:** Copy the files and implement `context.ts`. Rerun. Expected: PASS.
- [ ] **Step 4:** Commit `Workers: coach planner copy with contextHash parity fixtures`.

### Task 5: Feedback read and `applyFeedback`

**Files:**
- Modify `workers/api/src/coach/context.ts`.
- Test `workers/api/test/coach-context.test.ts`.

**Interfaces:** Produces `recentFeedback(db, userId) => Promise<CoachFeedback[]>`.
- Equivalent to `feedback.list(userId, 20)`: `find({userId}).sort({createdAt:-1}).limit(20)`.
- Decrypts `painLocations.N` and `notes` using the existing `health-crypto.ts` with scope `'feedback'`.
- Maps each row to `{exercise, rpe, difficulty, enjoyment, pain}`, the same as `coach.service.ts:153`.

- [ ] **Step 1:** Write these tests, then run them. Expected: FAIL.
  - `decrypts Render-encrypted painLocations`, using a fixture from `health-crypto-fixtures.spec.ts`.
  - `blank pain entries do not count as pain`.
  - `applyFeedback output matches Render fixture`.
- [ ] **Step 2:** Implement. Rerun. Expected: PASS.

### Task 6: `GET /coach/plan` hit path with AI quota

**Files:**
- Create `workers/api/src/routes/coach-plan.ts` and `workers/api/src/ai-quota.ts`.
- Modify `workers/api/src/app.ts` and `wrangler.toml` (vars `AI_RATE_LIMIT_PER_USER_HOUR`, `AI_RATE_LIMIT_GLOBAL_DAY`).
- Test `workers/api/test/coach-plan.test.ts`.

**Interfaces:**
- Produces `consumeAiQuota(c, db, user) => Promise<Response | null>`.
  - Returns `null` when the request is allowed, and a 429 response otherwise.
- Produces `coachPlanRoutes(deps)` with key `coach-plan`, owning `GET plan`, `PUT plan/day` and `PUT plan/week`.

**Render order to reproduce:** JwtAuthGuard, then AiRateLimitGuard (consumes quota), then `getPlan`. Edge order:

1. Read the profile (decrypted, like Stage 2a), settings and feedback.
2. If there is no profile, pass through. Render counts quota, then returns 404.
3. Compute the hash and run `findOne({userId, contextHash})`, lean.
4. If there is no match, or the row has no `plan`, pass through. Don't consume quota.
5. On a match, consume quota with `ai-quota.ts`:
   - Two fenced `findOneAndUpdate` upserts on `auth_rate_limits`, in one `fenced` call:
     - `_id`: sha256 hex of `ai:user:<id>:<hour>` and of `ai:global:<day>`.
     - `$inc: {hits:1}`.
     - `$setOnInsert`: `expiresAt`, plus `{userId: ObjectId, generation}` on the user bucket only.
     - `returnDocument:'after'`.
   - If either count is over its limit, return 429 `AI request limit reached. Please try again later.` with `Retry-After = max(1, ceil((reset-now)/1000))`. The reset is the next day boundary when the global bucket is over, otherwise the next hour boundary.
   - If the quota store fails, return 503. It is masked by the shared layer, matching Render's 503 through the global filter. Verify the code from Render's response before asserting it.
6. Respond with `applyFeedback({...saved.plan, weekLabel, ageNote, programVersion: contextHash}, feedback)`.

- [ ] **Step 1:** Write these tests, then run them. Expected: FAIL.
  - `hit returns saved plan with fresh weekLabel and feedback applied`
  - `hit consumes one hit on each bucket`
  - `miss proxies without consuming quota`
  - `no profile proxies`
  - `user bucket over limit returns 429 with hour Retry-After`
  - `global over limit returns day Retry-After`
  - `quota write is fenced with the caller generation`
  - `unowned when key off`
- [ ] **Step 2:** Implement. Rerun the whole suite. Expected: PASS.

### Task 7: `PUT /coach/plan/day` and `/coach/plan/week`

**Files:**
- Modify `workers/api/src/routes/coach-plan.ts`.
- Test `workers/api/test/coach-plan.test.ts`.

**Render semantics:**
- Validation:
  - A failed parse returns 400 `Invalid day or exercise details.` for day, or `Invalid days or exercise details.` for week. It doesn't touch quota; these routes have no AI guard.
- Read the generation, then the current plan with no feedback applied.
  - If no saved plan exists, pass through using the cloned raw request. Render may generate one.
- `programVersion !== contextHash` returns 409 `Your plan changed. Refresh it before saving.`
- Merge the days exactly as `coach.service.ts:198-205` does.
- Write with a fenced `findOneAndUpdate({userId, contextHash: programVersion}, {$set: {plan, updatedAt}}, upsert)`.
- Respond with the re-read plan, feedback applied.

- [ ] **Step 1:** Write these tests, then run them. Expected: FAIL.
  - `day update merges and returns the re-read plan`
  - `week update rests unlisted days`
  - `stale programVersion returns 409`
  - `no saved plan passes the original body through`
  - `invalid body returns 400 message per route`
  - `write is fenced`
- [ ] **Step 2:** Implement. Rerun the whole suite. Expected: PASS.
- [ ] **Step 3:** Commit `Workers: coach plan hit path and day/week edits behind 'coach-plan'`.

### Task 8: Plan parity and cutover

- [ ] **Step 1:** Extend `scripts/parity.ps1` with `GET /coach/plan`. Run it against Worker staging with `coach-plan` on. Expected: PASS, with identical bodies.
  - Note: the parity run itself consumes AI quota on both sides.
- [ ] **Step 2:** The owner confirms Render's `AI_RATE_LIMIT_*` values; update `wrangler.toml` if they differ.
- [ ] **Step 3:** Phone check, with the owner's go-ahead for production:
  - Cold start, with Render asleep: Home shows the weekly plan without a "Connecting" banner.
  - Edit one day and save, then edit the week and save.
  - Change the profile goal. This is a miss, so Render generates the new plan and the Worker serves it on the next open.
- [ ] **Step 4:** Commit `Workers: production answers the saved coach plan`, then deploy production with `coach-plan`.

### Final review

Fresh reviewer on the most capable model over the Phase 3 range. The package comes from `review-package`, with this Review Focus verbatim and the ledger's `Ruling:` lines. Run one fix pass for Critical and Important findings.
