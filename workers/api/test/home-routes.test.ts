// The requests Home, the bell and Progress wait for: answered here, never by a sleeping Render.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ObjectId } from 'bson';
import { SignJWT } from 'jose';
import { analyticsRoutes } from '../src/routes/analytics';
import { notificationRoutes } from '../src/routes/notifications';
import { safetyRoutes } from '../src/routes/safety';
import type { Env } from '../src/env';
import { memoryDb } from './memory-db';

const SECRET = 'home-test-secret', userId = new ObjectId('64b7f0c2a1b2c3d4e5f60718'), other = new ObjectId('64b7f0c2a1b2c3d4e5f60719'), sid = 'e'.repeat(64);
const env = { ORIGIN_URL: 'https://origin.test', MOVED_ROUTES: 'notifications,analytics,safety', JWT_SECRET: SECRET, GOOGLE_WEB_CLIENT_ID: 'c', NODE_ENV: 'production' } as Env;
const today = new Date().toISOString().slice(0, 10);
afterEach(() => vi.restoreAllMocks());

const seed = (data: Record<string, Record<string, unknown>[]> = {}, aggregates = {}) => memoryDb({
  users: [{ _id: userId, email: 'a@b.co', isActive: true, sessionVersion: 0, emailVerified: true, authPolicyVersion: 2 }],
  account_lifecycle: [{ _id: userId, status: 'active', generation: 3, writeVersion: 0 }],
  auth_sessions: [{ _id: sid, userId, sessionVersion: 0, revokedAt: null, expiresAt: new Date(Date.now() + 86_400_000) }],
  audit_logs: [], ...data,
}, aggregates);
type TestDb = ReturnType<typeof seed>;
async function call(db: TestDb, method: string, path: string, body?: unknown) {
  const render = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => { throw new Error('went to Render'); });
  const token = await new SignJWT({ sub: String(userId), sessionVersion: 0, sid, tokenVersion: 2 }).setProtectedHeader({ alg: 'HS256' }).setExpirationTime('15m').sign(new TextEncoder().encode(SECRET));
  const routes = path.includes('analytics') ? analyticsRoutes({ db: () => db }) : path.includes('safety') ? safetyRoutes({ db: () => db }) : notificationRoutes({ db: () => db });
  const res = await routes.request(path, { method, headers: { authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'content-type': 'application/json' }) }, body: body === undefined ? undefined : JSON.stringify(body) }, env);
  expect(render).not.toHaveBeenCalled();
  return res;
}
const item = (id: string, unread = true) => ({ id, icon: 'bell', title: 'Daily check-in', subtitle: '', body: 'b', time: 'now', group: 'Today', unread });
const bell = () => seed({ notifications: [{ _id: new ObjectId(), userId: other, items: [item('theirs')] }, { _id: new ObjectId(), userId, items: [item('a'), item('b')] }] });
const items = (db: TestDb, owner = userId) => db.data.notifications.find(row => String(row.userId) === String(owner))!.items as ReturnType<typeof item>[];

describe('/api/notifications', () => {
  it('returns the stored list without writing; a first visit creates an empty one', async () => {
    const db = bell(), res = await call(db, 'GET', '/api/notifications');
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ items: [{ id: 'a' }, { id: 'b' }], reminder: null });
    expect(db.data.account_lifecycle[0].writeVersion).toBe(0);
    const fresh = seed();
    expect(await (await call(fresh, 'GET', '/api/notifications')).json()).toMatchObject({ items: [], reminder: null });
    expect(fresh.data.notifications).toHaveLength(1);
  });

  it('marks one or all read, clears chosen ones, and never touches another account', async () => {
    const db = bell();
    expect((await call(db, 'PATCH', '/api/notifications/b/read', { unread: false })).status).toBe(200);
    expect(items(db).map(row => row.unread)).toEqual([true, false]);
    expect((await call(db, 'PATCH', '/api/notifications/theirs/read', { unread: false })).status).toBe(404);
    expect((await call(db, 'POST', '/api/notifications/read-all')).status).toBe(201);
    expect(items(db).map(row => row.unread)).toEqual([false, false]);
    expect(await (await call(db, 'POST', '/api/notifications/clear', { ids: ['a', 'theirs'] })).json()).toMatchObject({ items: [{ id: 'b' }] });
    expect(items(db, other)).toEqual([item('theirs')]);
  });

  it('stores the reminder with the account generation Render checks; refuses a bad time zone', async () => {
    const db = bell(), reminder = { enabled: true, hour: 7, minute: 30, timezone: 'Asia/Manila' };
    expect(await (await call(db, 'PUT', '/api/notifications/reminder', reminder)).json()).toMatchObject({ reminder: { ...reminder, generation: 3 } });
    expect((await call(db, 'PUT', '/api/notifications/reminder', { ...reminder, timezone: 'Mars/Base' })).status).toBe(400);
    expect((await call(db, 'PUT', '/api/notifications/reminder', { ...reminder, hour: 24 })).status).toBe(400);
  });
});

describe('/api/analytics', () => {
  it('runs the backend queries for the signed-in account only', async () => {
    let pipeline: Record<string, unknown>[] = [];
    const db = seed({}, { nutrition: (sent: Record<string, unknown>[]) => { pipeline = sent; return [{ day: today, meals: 2, incomplete: 0, calories: 900, caloriesKnown: 2, protein: 50, carbs: 100, fat: 30 }]; } });
    const res = await call(db, 'GET', '/api/analytics/nutrition?range=7D&timezone=UTC');
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ range: '7D', loggedDays: 1, averageCalories: 900 });
    expect(String((pipeline[0].$match as { userId: unknown }).userId)).toBe(String(userId));
  });

  it('names muscles for training, and answers 400 for an unknown range', async () => {
    const db = seed({ exercisedb_catalog: [{ exerciseId: 'bench', targetMuscles: ['pectorals'] }], personal_exercises: [] }, { workout_sessions: () => [{ rows: [{ exerciseId: 'bench', day: today, side: null, name: 'Bench press', volumeKg: 500, sets: 3 }], sessions: [{ day: today, sessions: 1 }] }] });
    expect(await (await call(db, 'GET', '/api/analytics/training?range=7D&timezone=UTC')).json()).toMatchObject({ totals: { volumeKg: 500, sets: 3, sessions: 1 } });
    expect((await call(db, 'GET', '/api/analytics/training?range=2D')).status).toBe(400);
  });
});

describe('/api/safety/alerts', () => {
  const alarm = { idempotencyKey: 'alarm-0123456789', eventType: 'inactivity', exerciseId: 'bench' };
  const record = async (db: TestDb, body: object) => (await call(db, 'POST', '/api/safety/alerts', body)).json<Record<string, unknown>>();

  it('records an alarm from a workout begun on the phone, once per key, and lets its owner resolve it', async () => {
    const db = seed({ safety_alert_events: [] });
    const first = await record(db, { ...alarm, workoutSessionId: 'local-3f0c2b1e-aaaa-4bbb-8ccc-1234567890ab', phoneText: 'sent' });
    expect(first).toMatchObject({ status: 'delivered', providerReference: 'phone-sms', exerciseId: 'bench' });
    expect(first.workoutSessionId).toBeUndefined();
    expect((await record(db, alarm))._id).toBe(first._id);
    expect(db.data.safety_alert_events).toHaveLength(1);
    expect(await (await call(db, 'POST', `/api/safety/alerts/${first._id}/resolve`)).json()).toMatchObject({ flagged: true, resolvedAt: expect.any(String) });
  });

  it('never claims delivery the phone did not report, and keeps a cancelled countdown as a record', async () => {
    const db = seed({ safety_alert_events: [], workout_sessions: [] });
    expect(await record(db, { ...alarm, workoutSessionId: 'a'.repeat(24) })).toMatchObject({ status: 'failed', errorCode: 'PROVIDER_NOT_CONFIGURED' });
    expect(await record(db, { ...alarm, idempotencyKey: 'unsure-0123456789', phoneText: 'unknown' })).toMatchObject({ status: 'failed', errorCode: 'PHONE_TEXT_UNCONFIRMED' });
    expect(await record(db, { idempotencyKey: 'cancel-0123456789', eventType: 'cancelled' })).toMatchObject({ status: 'cancelled' });
    expect((await call(db, 'POST', '/api/safety/alerts', { ...alarm, eventType: 'other' })).status).toBe(400);
    expect((await call(db, 'POST', `/api/safety/alerts/${'b'.repeat(24)}/resolve`)).status).toBe(404);
  });
});
