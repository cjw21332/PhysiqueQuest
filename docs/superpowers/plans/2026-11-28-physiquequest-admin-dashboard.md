# PhysiqueQuest Admin Dashboard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement task-by-task. This document is a proposal for review; do not implement until the user approves.

**Goal:** Give authorized administrators a desktop-friendly dashboard connected to real PhysiqueQuest data, including user profiles, feedback, food usage, and evidence-backed pose-tracker performance.

**Architecture:** Extend the existing Next.js frontend with a protected `/admin` area and the existing NestJS/Mongoose backend with narrowly scoped, role-guarded admin APIs. Preserve the mobile app and migrate the existing pose-tracker reference management screen into the dashboard. Each phase delivers a testable piece of the same system.

**Tech Stack:** Existing Next.js 16 / React 19 frontend, NestJS 12 / MongoDB with Mongoose backend, TypeScript, Vitest and existing browser test tooling. Read the installed Next.js documentation before implementation.

**Spec:** The requirements and acceptance criteria in this document; review with the project owner before implementation.

## Global constraints

- Optimize for laptop and desktop, with usable layouts at narrower widths and accessible keyboard navigation.
- Real server-backed data only; show unavailable, no data, and errors honestly. No invented accuracy or engagement numbers.
- Preserve current app behavior, data, auth, pose-tracker configuration and existing uncommitted work. Do not modify counting thresholds or claim exercise validation without evidence.
- Admin access must be enforced by the backend for every read and write, not only hidden in the UI. Least privilege and audit records apply to identifiable or sensitive information.
- Bootstrap username `admin` and password `admin123` are requested for local development only. Never embed, log, or deploy this publicly known password. A deployment requires a strong unique secret, forced first-login change and a verified recovery channel.
- No new state-management library; follow existing hooks and API persistence patterns. Do not commit secrets or real user data.

## Existing foundation and gaps

- `backend/src/admin/admin-analytics.controller.ts` protects `GET /admin/analytics` with JWT and admin role guards. Its service reports active users based on sign-in events, completed sessions, alert delivery and a limited app-feedback sample. Its feedback count and average are based on at most 500 rows, so must not be presented as complete totals until corrected. Form score and mission completion are null.
- `backend/src/feedback` accepts app feedback and workout feedback. Workout feedback includes RPE, difficulty, optional enjoyment, and potentially sensitive pain and notes. App feedback has category, rating, message, version and platform. Its user-facing list is scoped to the current user, not an admin inbox.
- `backend/src/auth/schemas/user.schema.ts` already has admin/user roles, email-based identity and password hashes. `backend/src/profile/schemas/profile.schema.ts` contains age, height, weight and goal alongside sensitive health data. The source of current split and badges requires verification before selecting or designing their queries.
- `frontend/app/admin/pose-tracker/references/page.tsx` is the existing admin screen. It searches the exercise catalog, edits tracking mode/provider or reference ID, orientation, status, limitations and verification notes, and tests saved configuration via camera. Preserve and migrate all these capabilities, existing data, access controls and validation behavior into the new dashboard; retain a compatibility redirect for existing links.
- Food scan and nutrition modules exist. Existing event coverage, actual food-log sources, retention, consent and joinability must be verified before promising specific charts.

## Dashboard navigation and user-facing behavior

1. **Overview:** total and new users, sign-in-based active users, completed workouts, pending feedback, food activity and tracker evidence coverage; date filter, last-updated time and links to details. Label each metric's source and definition.
2. **Users:** searchable, paginated user list with join date, account status and last sign-in where available. User detail shows name, age, height and weight with units, goal, current workout split and earned badges. Display missing fields as unavailable, and show when a split or badge source cannot be established. Do not expose passwords, reset tokens, emergency contacts, medical notes or injuries by default.
3. **App feedback:** searchable inbox with category, rating, message, date, platform and app version; status (new, in progress, resolved), internal notes and assignment if multiple admins exist. Identify a user only where authorized; changes are audited.
4. **Exercise feedback:** aggregate by exercise, date and source; show RPE, difficulty and optional enjoyment and feedback volume. Pain, free text and identifiable data require an explicitly authorized restricted view and appropriate privacy review; never infer injury or medical diagnosis.
5. **Food analytics:** logged/scanned food volume, popular foods, usage trends and scanner outcomes only where reliable stored data exists; distinguish scans from meals and attempts from successful recognitions. Show time range, units, source and data coverage; avoid unsupported nutrition or scan accuracy claims.
6. **Pose tracker:** per-exercise tracking availability, validation state, equipment and camera setup, user-reported issues and evidence-backed rep-count accuracy. Include sample count and last validation date; separate user feedback, provider configuration and independently verified counting accuracy.
7. **Pose-tracker references:** migrate the existing reference management and camera-test workflow intact into the pose-tracker section, including pending/verified/disabled states, save and test, provider identifiers and verification evidence. Link provider instructions; preserve admin-only access and ordinary-user availability rules.
8. **Operations and settings:** admin account/password and recovery settings; audit log; service status based only on actual health checks; useful error and empty states. No destructive user management or mass messaging without a separate approved scope.

## Metric definitions and evidence

- Active users: distinct users with at least one recorded sign-in in the selected interval; this is not all app usage, especially offline activity. New users: accounts created in interval. Completed workouts: existing completed-session definition. Use explicit timezone and date boundaries, display last refresh and scope.
- Feedback counts and averages must query the entire selected range, not a capped sample. Status tracking requires schema additions, including sensible defaults for existing records.
- Pose counting evidence: for each reviewed set, store exercise ID, manually verified true full-rep count, system full-rep count, reviewer, timestamp, test conditions and source/reference consent where applicable. Aggregate absolute count error as `sum(abs(predicted - verified)) / sum(verified)` for reviewed sets with positive verified counts; report `max(0, 1 - error) * 100` as **rep-count agreement**, not model or form accuracy. Separately report zero-rep/partial-only false-positive sets and number of reviewed sets. Show unavailable if no positive verified reps; list sample size and do not generalize beyond sampled conditions. Store no videos by default.
- Collect only events that the product actually records with appropriate notice/consent and retention. Offline sessions appear only after synchronization. Present low sample sizes and missing data plainly.

## Review focus

- Ordinary users, expired tokens, and tampered requests must never retrieve or change admin data.
- Password recovery must not disclose account existence; one-time tokens must expire and be invalidated on use.
- Deleted users, missing profiles/splits/badges, and unsynced offline data must not break pages or appear as zero.
- Date ranges, capped samples, empty denominators and timezones must not produce misleading metrics.
- Existing pose references and camera testing must survive migration, including pending status and old links.

## Implementation tasks

### Task 1: Inventory and contracts

**Inspect:** `backend/src/admin/`, `backend/src/auth/`, `backend/src/feedback/`, `backend/src/profile/`, `backend/src/nutrition/`, `backend/src/foodscan/`, `backend/src/pose-tracker/`, `frontend/app/admin/`, and the existing split/badge sources.

- [ ] Trace actual schema fields, ownership, retention, recovery flow, role enforcement, food events and current split/badge sources; record confirmed mappings and missing sources before coding.
- [ ] Define paginated, date-filtered admin response DTOs and explicit unavailable states in `backend/src/admin/`; specify filters and consistent ISO timestamps. Select only necessary fields.
- [ ] Record a migration inventory for every interaction of the existing pose-reference screen and its API authorization.
- [ ] Agree on the administrator recovery email and production deployment environment before enabling forgot password or public deployment.

### Task 2: Authentication and dashboard shell

**Modify:** existing `frontend/app/admin/`, `frontend/lib/api.ts`, and existing auth/admin modules as required. **Create:** focused admin login, forgot/reset password, shell and route protection files in their matching existing directories.

- [ ] Write backend integration tests proving non-admins and expired sessions cannot use admin endpoints; test login throttling and invalid sessions.
- [ ] Reuse the existing email/role authentication where possible; add a server-side username-to-admin mapping only if required. Implement a local-only seed that creates `admin` with a hash of the requested temporary password without logging or committing it; force a password change. Never reset an existing admin account.
- [ ] Implement recovery using a verified admin email, existing provider where suitable, short-lived single-use hashed reset tokens, generic responses and throttling; test expiration, replay and enumeration resistance. If mail is not configured, show a clear recovery-unavailable state.
- [ ] Build protected login, forgot/reset screens and desktop sidebar/header; verify keyboard, loading, error, logout and session expiry behavior.
- [ ] Run targeted backend tests and frontend type checks; verify a standard account is rejected directly by the API.

### Task 3: Overview and user directory

**Modify:** `backend/src/admin/admin-analytics.service.ts`, admin module and frontend admin area. **Create:** focused admin user controller/service and corresponding screens/tests.

- [ ] Test full-range totals beyond 500 feedback entries, zero denominators, sign-in-based active users, invalid ranges and timezone boundaries.
- [ ] Replace sampled feedback totals with proper aggregation and return source/definition metadata. Preserve existing consumers or version the response.
- [ ] Implement admin-only paginated user search and explicit profile projection. Join current split and badges only through verified source mappings; return `null` when missing, never secret or health fields.
- [ ] Build overview, directory and detail pages with date filter, search, empty/error/loading states and last-refresh indication. Test deleted users and missing profile/split/badges.
- [ ] Run targeted tests, type checks and a browser walkthrough with seeded data.

### Task 4: Feedback inboxes

**Modify:** `backend/src/feedback/schemas/app-feedback.schema.ts`, `backend/src/admin/`, admin frontend. **Create:** admin feedback service/controller and tests.

- [ ] Test admin-only list/update, pagination, old feedback defaulting to `new`, audit records and that ordinary users cannot access another user's report.
- [ ] Add status and internal-note persistence with timestamps; implement admin filters for date, category, rating, platform and version. Keep user-submission and privacy/deletion flows working.
- [ ] Provide exercise aggregates from workout feedback with exercise/source/date filters. Exclude pain locations and free-text notes by default; require a separately reviewed permission and access audit for any sensitive drill-down.
- [ ] Build inbox and exercise feedback pages; verify report totals match uncapped database queries and no data is silently fabricated.

### Task 5: Food analytics

**Inspect/modify:** `backend/src/nutrition/`, `backend/src/foodscan/`, and admin modules; **create:** analytics view and tests.

- [ ] Map actual meal, food, scanner event, success/failure, timestamp and consent coverage; list what is and is not measurable. Avoid retroactively inventing missing historical events.
- [ ] Implement only supported aggregate queries with distinct definitions and date filters; add minimal privacy-reviewed events if needed for future measurements.
- [ ] Test attempts vs successful scans, duplicates/offline sync, empty ranges and missing identifiers; build charts/table with source and coverage labels.

### Task 6: Migrate pose reference management

**Modify:** `frontend/app/admin/pose-tracker/references/page.tsx`, pose admin components and existing backend pose configuration APIs.

- [ ] Capture baseline tests for catalog search, all editable fields, pending/verified/disabled behavior, saving and camera test; verify server-side role protection.
- [ ] Move the existing management workflow into the dashboard shell, retaining its underlying saved configurations, provider test and verification evidence. Maintain old URL through a compatible redirect or route alias.
- [ ] Test old links, admin/non-admin access, camera permission failure, switching configuration to pending and ordinary-user availability rules. Do not alter counting behavior.

### Task 7: Pose-tracker evidence and accuracy

**Create:** admin evidence schema/service/controller and dashboard page under existing admin/pose-tracker modules; test files alongside them.

- [ ] Define reviewed-set evidence with verified and predicted counts, reviewer, exercise, date, camera/equipment context and consent-safe source reference. Validate nonnegative integer counts and prevent unaudited edits.
- [ ] Test known counts (5 verified, 4 predicted → 80% agreement), overcounts, mixed sets, partial-only false positives, no positive denominator and small samples; aggregate using the formula above.
- [ ] Provide restricted evidence entry and per-exercise metrics, coverage, filters and issue feedback. No data means `Not yet validated`; never equate provider verification with rep-count accuracy.
- [ ] Verify against real reviewed recordings before claiming any exercise works or reporting accuracy.

### Task 8: Audit, privacy, and end-to-end readiness

**Modify:** admin controllers/services and frontend admin settings; **create:** auditable event records and tests.

- [ ] Record actor, action, target, timestamp and result for privileged access and changes, without passwords, medical contents or reset tokens. Restrict access to logs and specify retention.
- [ ] Verify existing account deletion/export and privacy behavior include new identifiable admin records; minimize stored data and define deletion/retention before production.
- [ ] Run backend targeted tests and build, frontend type check and build, plus browser end-to-end tests for login/recovery, authorization, all pages, report status, migration and seeded edge cases. Confirm mobile app and existing pose tests are unaffected.
- [ ] Document admin setup, required recovery configuration, migration, deployment, first password change, backup/restore and known data limitations. Do not deploy until owner approves the implementation and production setup.

## Acceptance

A permitted admin can sign in, recover access when recovery is configured, use all listed pages with real data, inspect permitted user profiles, manage feedback, and access the migrated pose reference tool. Every API rejects unauthorized access. Metrics state their definitions and limitations, pose agreement requires verified evidence, and all required tests pass. Features with no underlying data clearly show unavailable rather than invented results.
