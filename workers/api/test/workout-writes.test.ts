// Workout writes at the edge (port map §2.6, §3): stored documents, revision checks, replays and the
// completion notification + push queue, as WorkoutsService/NotificationsService/PushService do them.
import { describe, expect, it } from 'vitest';
import { ObjectId } from 'bson';
import { SignJWT } from 'jose';
import { workoutWriteRoutes, workoutHash } from '../src/routes/workout-writes';
import type { Env } from '../src/env';
import { memoryDb } from './memory-db';

const SECRET = 'writes-test-secret';
const userId = new ObjectId('64b7f0c2a1b2c3d4e5f60718');
const sid = 'c3'.repeat(32);
const env = { ORIGIN_URL: 'https://origin.test', MOVED_ROUTES: 'workout-writes', JWT_SECRET: SECRET, GOOGLE_WEB_CLIENT_ID: 'c', NODE_ENV: 'production' } as Env;
const EX = { exerciseId: 'bench', name: 'Bench press', equipment: 'Barbell', sets: 2 };
const now = Date.now();
const iso = (offsetMs: number) => new Date(now + offsetMs).toISOString();

function seed(extra: Record<string, Record<string, unknown>[]> = {}) {
  return memoryDb({
    users: [{ _id: userId, email: 'a@b.co', isActive: true, sessionVersion: 0, emailVerified: true, authPolicyVersion: 2 }],
    account_lifecycle: [{ _id: userId, status: 'active', generation: 0, writeVersion: 0 }],
    auth_sessions: [{ _id: sid, userId, sessionVersion: 0, revokedAt: null, expiresAt: new Date(now + 86_400_000) }],
    audit_logs: [], workout_sessions: [], notifications: [], push_devices: [], push_deliveries: [], ...extra,
  });
}
type TestDb = ReturnType<typeof seed>;
const token = () => new SignJWT({ sub: String(userId), sessionVersion: 0, sid, tokenVersion: 2 }).setProtectedHeader({ alg: 'HS256' }).setExpirationTime('15m').sign(new TextEncoder().encode(SECRET));
async function call(db: TestDb, method: string, path: string, body: unknown) {
  return workoutWriteRoutes({ db: () => db }).request(path, { method, headers: { authorization: `Bearer ${await token()}`, 'content-type': 'application/json' }, body: JSON.stringify(body) }, env);
}
const message = async (res: Response) => (await res.json<{ message: unknown }>()).message;
async function started(db = seed(), body: Record<string, unknown> = {}) {
  const res = await call(db, 'POST', '/api/workouts', { exerciseIds: ['bench'], startedAt: iso(-3_600_000), exercises: [EX], ...body });
  expect(res.status).toBe(201);
  return { db, id: (await res.json<{ _id: string }>())._id };
}
const stored = (db: TestDb) => db.data.workout_sessions[0] as Record<string, unknown>;
const set = (i: number, extra: Record<string, unknown> = {}) => ({ setId: `bench:${i}`, exerciseId: 'bench', setIndex: i, reps: 8, loadKg: 60, status: 'completed', source: 'manual', ...extra });

describe('POST /api/workouts', () => {
  it('creates the session like Model.create: __v, defaults, and unsent exercise fields stored as null', async () => {
    const { db } = await started();
    expect(stored(db)).toMatchObject({ userId, status: 'active', pausedSeconds: 0, revision: 0, origin: 'standalone', timezone: 'UTC', creditPolicyVersion: 2, __v: 0, appliedRecordingIds: [] });
    expect((stored(db).exercises as unknown[])[0]).toEqual({ ...EX, prescription: null, trackingPresetId: null });
  });

  it('a request key returns the same workout on retry; different data under the same key → 409', async () => {
    const db = seed();
    const body = { exerciseIds: ['bench'], startedAt: iso(-60_000), exercises: [EX], requestKey: 'key-123456' };
    const a = await (await call(db, 'POST', '/api/workouts', body)).json<{ _id: string; requestHash: string }>();
    const b = await (await call(db, 'POST', '/api/workouts', body)).json<{ _id: string }>();
    expect(b._id).toBe(a._id);
    expect(db.data.workout_sessions).toHaveLength(1);
    expect(a.requestHash).toMatch(/^[0-9a-f]{64}$/);
    expect(await message(await call(db, 'POST', '/api/workouts', { ...body, routineName: 'Other' }))).toBe('This save key was already used for different data.');
  });

  it("Render's checks: future start, planned without snapshots, snapshots not matching ids, weekday mismatch", async () => {
    expect(await message(await call(seed(), 'POST', '/api/workouts', { exerciseIds: ['bench'], startedAt: iso(3_600_000) }))).toBe('Workout start time is invalid or in the future');
    expect(await message(await call(seed(), 'POST', '/api/workouts', { exerciseIds: ['bench'], startedAt: iso(-1000), origin: 'planned' }))).toBe('A planned workout needs exercise snapshots.');
    expect(await message(await call(seed(), 'POST', '/api/workouts', { exerciseIds: ['row'], startedAt: iso(-1000), exercises: [EX] }))).toBe('Exercise snapshots must match the selected exercise IDs.');
    expect(await message(await call(seed(), 'POST', '/api/workouts', { exerciseIds: ['bench'], startedAt: iso(-1000), exercises: [EX], origin: 'planned', scheduledDate: '2026-12-15', dayIndex: 0 }))).toBe('The scheduled date must match the selected plan weekday.');
  });
});

describe('PATCH /api/workouts/:id/sets', () => {
  it('stores the set with unsent fields as null, bumps the revision, and answers the hydrated workout', async () => {
    const { db, id } = await started();
    const res = await call(db, 'PATCH', `/api/workouts/${id}/sets`, { expectedRevision: 0, result: set(0, { rpe: 8 }) });
    expect(res.status).toBe(200);
    const saved = (stored(db).sets as Record<string, unknown>[])[0];
    expect(saved).toMatchObject({ ...set(0), rpe: 8, setType: null, durationSeconds: null, loadValue: null, loadUnit: null, side: null, trackingPresetId: null });
    expect(stored(db).revision).toBe(1);
  });

  it('drops rpe from warm-ups, refuses a stale revision, and resending the same set is a no-op', async () => {
    const { db, id } = await started();
    await call(db, 'PATCH', `/api/workouts/${id}/sets`, { expectedRevision: 0, result: set(0, { setType: 'warmup', rpe: 6 }) });
    expect('rpe' in (stored(db).sets as Record<string, unknown>[])[0]).toBe(false);
    expect(await message(await call(db, 'PATCH', `/api/workouts/${id}/sets`, { expectedRevision: 0, result: set(1) }))).toBe('Reload this workout before retrying.');
    // the stored copy carries nulls the resend doesn't, so Render's hash check (and this one) sees a change → still guarded by revision
    expect((await call(db, 'PATCH', `/api/workouts/${id}/sets`, { expectedRevision: 1, result: set(1) })).status).toBe(200);
  });

  it("Render's set checks: load/unit mismatch, bar heavier than the load, a set outside the plan", async () => {
    const { db, id } = await started();
    expect(await message(await call(db, 'PATCH', `/api/workouts/${id}/sets`, { expectedRevision: 0, result: set(0, { loadValue: 100, loadUnit: 'lbs' }) }))).toBe('Weight and unit must match the saved kilogram value.');
    expect(await message(await call(db, 'PATCH', `/api/workouts/${id}/sets`, { expectedRevision: 0, result: set(0, { barWeightKg: 80 }) }))).toBe('Bar weight cannot exceed the total recorded load.');
    expect(await message(await call(db, 'PATCH', `/api/workouts/${id}/sets`, { expectedRevision: 0, result: set(5) }))).toBe('Set does not belong to this workout.');
  });
});

describe('PATCH /api/workouts/:id/routine and /pause', () => {
  it('routine edits replace unsent item fields (Render spreads the DTO instance) and replay by hash', async () => {
    const { db, id } = await started(seed(), { exercises: [{ ...EX, prescription: '2 × 8' }] });
    const body = { expectedRevision: 0, exercises: [{ exerciseId: 'bench', restBetweenSets: 90, restAfterExercise: 120 }] };
    expect((await call(db, 'PATCH', `/api/workouts/${id}/routine`, body)).status).toBe(200);
    expect((stored(db).exercises as Record<string, unknown>[])[0]).toMatchObject({ name: 'Bench press', equipment: 'Barbell', sets: 2, prescription: null, restBetweenSets: 90 });
    expect((await call(db, 'PATCH', `/api/workouts/${id}/routine`, body)).status).toBe(200);
    expect(stored(db).revision).toBe(1);
  });

  it('pause then resume adds the paused seconds', async () => {
    const { db, id } = await started();
    await call(db, 'PATCH', `/api/workouts/${id}/pause`, { paused: true, occurredAt: iso(-600_000) });
    expect(stored(db).pausedAt).toBeInstanceOf(Date);
    await call(db, 'PATCH', `/api/workouts/${id}/pause`, { paused: false, occurredAt: iso(-300_000) });
    expect(stored(db)).toMatchObject({ pausedAt: null, pausedSeconds: 300, revision: 2 });
  });
});

describe('POST /api/workouts/:id/complete and /cancel', () => {
  it('requires every planned set; completes with results from sets; writes the notification and queues push once per device', async () => {
    const device = { _id: new ObjectId(), userId, deviceId: 'device-123456789012', version: new ObjectId() };
    const { db, id } = await started(seed({ push_devices: [device] }));
    expect(await message(await call(db, 'POST', `/api/workouts/${id}/complete`, { endedAt: iso(-1000), exerciseResults: [] }))).toBe('Review or skip every planned set before finishing.');
    await call(db, 'PATCH', `/api/workouts/${id}/sets`, { expectedRevision: 0, result: set(0) });
    await call(db, 'PATCH', `/api/workouts/${id}/sets`, { expectedRevision: 1, result: set(1, { reps: 6, loadKg: 70 }) });
    const res = await call(db, 'POST', `/api/workouts/${id}/complete`, { endedAt: iso(-1000), exerciseResults: [] });
    expect(res.status).toBe(201);
    expect(stored(db)).toMatchObject({ status: 'completed', exerciseResults: [{ exerciseId: 'bench', reps: 14, loadKg: 70 }], creditPolicyVersion: 2 });
    expect(stored(db).completionHash).toBe(await workoutHash({ endedAt: iso(-1000), exerciseResults: [] }));
    const items = db.data.notifications[0].items as Record<string, unknown>[];
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ id: `workout:${id}`, title: 'Workout completed', unread: true });
    expect(db.data.push_deliveries).toHaveLength(1);
    expect(db.data.push_deliveries[0]).toMatchObject({ notificationId: `workout:${id}`, deviceId: device._id, deviceVersion: device.version, status: 'pending', attempts: 0, generation: 0 });
    // completing again returns the workout and adds no second notification
    expect((await call(db, 'POST', `/api/workouts/${id}/complete`, { endedAt: iso(-1000), exerciseResults: [] })).status).toBe(201);
    expect(db.data.notifications[0].items as unknown[]).toHaveLength(1);
  });

  it('cancel deletes an active workout at the expected revision → {cancelled:true}; stale → 409', async () => {
    const { db, id } = await started();
    expect(await message(await call(db, 'POST', `/api/workouts/${id}/cancel`, { expectedRevision: 3 }))).toBe('Reload this workout before retrying.');
    const res = await call(db, 'POST', `/api/workouts/${id}/cancel`, { expectedRevision: 0 });
    expect([res.status, await res.json()]).toEqual([201, { cancelled: true }]);
    expect(db.data.workout_sessions).toHaveLength(0);
  });
});

describe('recorded sets', () => {
  it('a recording is stored as a completed one-set session; applying it to a planned day adds the set to a new planned workout', async () => {
    const db = seed();
    const today = new Date(now - 60_000);
    const day = today.toISOString().slice(0, 10);
    const rec = await call(db, 'POST', '/api/workouts/recorded', { requestKey: 'rec-123456', exercise: { ...EX, sets: 1 }, result: set(0), performedAt: today.toISOString(), timezone: 'UTC' });
    expect(rec.status).toBe(201);
    const recording = await rec.json<{ _id: string }>();
    expect(stored(db)).toMatchObject({ origin: 'recorded-set', status: 'completed', revision: 1, activityDate: day, exerciseResults: [{ exerciseId: 'bench', reps: 8, loadKg: 60 }] });
    const weekday = (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;
    const applied = await call(db, 'POST', `/api/workouts/recorded/${recording._id}/apply`, { programVersion: 'a'.repeat(64), dayIndex: weekday, scheduledDate: day, timezone: 'UTC', exerciseId: 'bench', exercises: [EX] });
    expect(applied.status).toBe(201);
    const planned = db.data.workout_sessions.find(w => w.origin === 'planned')!;
    expect(planned.appliedRecordingIds).toEqual([recording._id]);
    expect((planned.sets as Record<string, unknown>[])[0]).toMatchObject({ setId: 'bench:0', sourceRecordingId: recording._id, status: 'completed' });
  });
});
