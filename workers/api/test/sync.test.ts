// /api/sync at the edge (port map §2.8): signed paging cursor, snapshots, dashboard — raw documents as Render sends them.
import { describe, expect, it } from 'vitest';
import { ObjectId } from 'bson';
import { SignJWT } from 'jose';
import { syncRoutes } from '../src/routes/sync';
import type { Env } from '../src/env';
import { memoryDb } from './memory-db';
import fx from './fixtures/health-crypto.json';

const SECRET = 'sync-test-secret';
const userId = new ObjectId(fx.owner);
const sid = 'a1'.repeat(32);
const env = { ORIGIN_URL: 'https://origin.test', MOVED_ROUTES: 'sync', JWT_SECRET: SECRET, GOOGLE_WEB_CLIENT_ID: 'c', NODE_ENV: 'production', HEALTH_DATA_ENCRYPTION_KEY: fx.key } as Env;

function seed(extra: Record<string, Record<string, unknown>[]> = {}) {
  return memoryDb({
    users: [{ _id: userId, email: 'a@b.co', isActive: true, sessionVersion: 0, emailVerified: true, authPolicyVersion: 2 }],
    account_lifecycle: [{ _id: userId, status: 'active', generation: 0, writeVersion: 0 }],
    auth_sessions: [{ _id: sid, userId, sessionVersion: 0, revokedAt: null, expiresAt: new Date(Date.now() + 86_400_000) }],
    audit_logs: [], ...extra,
  });
}
type TestDb = ReturnType<typeof seed>;
const token = () => new SignJWT({ sub: String(userId), sessionVersion: 0, sid, tokenVersion: 2 }).setProtectedHeader({ alg: 'HS256' }).setExpirationTime('15m').sign(new TextEncoder().encode(SECRET));
async function call(db: TestDb, path: string) {
  return syncRoutes({ db: () => db }).request(path, { headers: { authorization: `Bearer ${await token()}` } }, env);
}
const message = async (res: Response) => (await res.json<{ message: unknown }>()).message;
const progress = (i: number, updatedAt = new Date('2026-12-01T00:00:00Z')) =>
  ({ _id: new ObjectId(`65000000000000000000000${i.toString(16)}`), userId, metric: 'weight', value: 80 + i, unit: 'kg', measuredAt: new Date('2026-11-01T00:00:00Z'), createdAt: updatedAt, updatedAt, secret: 'not projected' });

describe('GET /api/sync', () => {
  it('pages the inventory with a signed cursor and returns projected upserts', async () => {
    const rows = [1, 2, 3, 4, 5].map(i => progress(i));
    const db = seed({ progress_entries: rows });
    const first = await (await call(db, '/api/sync?resource=progress&limit=2')).json<Record<string, unknown>>();
    expect(first).toMatchObject({ resource: 'progress', inventoryIds: [String(rows[0]._id), String(rows[1]._id)], complete: false, reconciliation: 'Stage inventory across all pages; only on complete remove cached IDs absent from inventory.' });
    expect((first.upserts as Record<string, unknown>[])[0]).toEqual({ _id: String(rows[0]._id), userId: String(userId), metric: 'weight', value: 81, unit: 'kg', measuredAt: '2026-11-01T00:00:00.000Z', createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z' });
    const next = await (await call(db, `/api/sync?resource=progress&limit=2&cursor=${first.nextCursor}`)).json<Record<string, unknown>>();
    expect(next.inventoryIds).toEqual([String(rows[2]._id), String(rows[3]._id)]);
    const last = await (await call(db, `/api/sync?resource=progress&limit=2&cursor=${next.nextCursor}`)).json<Record<string, unknown>>();
    expect(last).toMatchObject({ inventoryIds: [String(rows[4]._id)], complete: true, nextCursor: null });
  });

  it('since filters the upserts but not the inventory', async () => {
    const db = seed({ progress_entries: [progress(1, new Date('2026-11-01T00:00:00Z')), progress(2, new Date('2026-12-05T00:00:00Z'))] });
    const body = await (await call(db, '/api/sync?resource=progress&since=2026-12-01T00:00:00.000Z')).json<{ inventoryIds: string[]; upserts: Array<{ _id: string }> }>();
    expect(body.inventoryIds).toHaveLength(2);
    expect(body.upserts.map(u => u._id)).toEqual([String(progress(2)._id)]);
  });

  it("Render's 400s: resource, limit, since, a tampered or foreign cursor", async () => {
    const db = seed({ progress_entries: [1, 2, 3].map(i => progress(i)) });
    expect(await message(await call(db, '/api/sync?resource=meals'))).toBe('Invalid sync resource');
    expect(await message(await call(db, '/api/sync?resource=progress&limit=0'))).toBe('Sync limit must be 1–100');
    expect(await message(await call(db, '/api/sync?resource=progress&since=2999-01-01T00:00:00Z'))).toBe('Invalid sync timestamp');
    const { nextCursor } = await (await call(db, '/api/sync?resource=progress&limit=1')).json<{ nextCursor: string }>();
    const tampered = nextCursor.slice(0, -2) + (nextCursor.endsWith('A') ? 'BB' : 'AA');
    expect(await message(await call(db, `/api/sync?resource=progress&limit=1&cursor=${tampered}`))).toBe('Invalid or expired sync cursor; restart synchronization');
    expect(await message(await call(db, `/api/sync?resource=workouts&limit=1&cursor=${nextCursor}`))).toBe('Sync cursor does not match request');
  });
});

describe('GET /api/sync/snapshots and /dashboard', () => {
  it('snapshots: projected singletons, decrypted profile, last 100 meals/water/items', async () => {
    const meals = Array.from({ length: 120 }, (_, i) => ({ id: `m${i}` }));
    const db = seed({
      profiles: [{ _id: new ObjectId(), ...fx.profile, userId, photo: 'data:x', injuries: ['knee'] }],
      settings: [{ _id: new ObjectId(), userId, values: { threshold: 45 } }],
      nutrition: [{ _id: new ObjectId(), userId, meals, water: [], dietaryPlan: { calories: 2000 } }],
      notifications: [{ _id: new ObjectId(), userId, items: [{ id: 'n1' }] }],
    });
    const body = await (await call(db, '/api/sync/snapshots')).json<{ snapshots: Record<string, Record<string, unknown> | null>; replace: boolean; embeddedArrayWindow: number }>();
    expect(body).toMatchObject({ replace: true, embeddedArrayWindow: 100 });
    const profile = body.snapshots.profiles!;
    expect(profile.healthNotes).toBe(fx.plain.healthNotes);
    expect('photo' in profile || 'injuries' in profile).toBe(false);
    expect((body.snapshots.nutrition!.meals as unknown[]).length).toBe(100);
    expect('dietaryPlan' in body.snapshots.nutrition!).toBe(false);
    expect(body.snapshots.activity).toBeNull();
  });

  it('dashboard: profile summary, latest 10 workouts and measurements, last 10 notifications', async () => {
    const workouts = Array.from({ length: 12 }, (_, i) => ({ _id: new ObjectId(), userId, status: 'completed', startedAt: new Date(Date.UTC(2026, 10, i + 1)), sets: [{}] }));
    const db = seed({ profiles: [{ _id: new ObjectId(), userId, name: 'Sam', goal: 'Build muscle', activity: 'Light', age: '30' }], workout_sessions: workouts, progress_entries: [progress(1)], notifications: [] });
    const body = await (await call(db, '/api/sync/dashboard')).json<{ profile: Record<string, unknown>; workouts: Array<Record<string, unknown>>; progress: unknown[]; notifications: unknown[] }>();
    expect(Object.keys(body.profile).sort()).toEqual(['_id', 'activity', 'goal', 'name']);
    expect(body.workouts).toHaveLength(10);
    expect(body.workouts[0].startedAt).toBe('2026-11-12T00:00:00.000Z');
    expect('sets' in body.workouts[0]).toBe(false);
    expect(body.notifications).toEqual([]);
  });
});
