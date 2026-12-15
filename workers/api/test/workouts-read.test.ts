// /api/workouts reads at the edge (port map §2.6): list, day view, active, summary, detail.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Hono } from 'hono';
import { ObjectId } from 'bson';
import { SignJWT } from 'jose';
import { workoutRoutes } from '../src/routes/workouts';
import { proxyToOrigin } from '../src/proxy';
import type { Env } from '../src/env';
import { memoryDb } from './memory-db';

const SECRET = 'workouts-test-secret';
const userId = new ObjectId('64b7f0c2a1b2c3d4e5f60718');
const other = new ObjectId('64b7f0c2a1b2c3d4e5f60719');
const sid = 'f'.repeat(64);
const env = { ORIGIN_URL: 'https://origin.test', MOVED_ROUTES: 'workouts', JWT_SECRET: SECRET, GOOGLE_WEB_CLIENT_ID: 'c', NODE_ENV: 'production' } as Env;

afterEach(() => vi.restoreAllMocks());

type Agg = (pipeline: Record<string, unknown>[]) => Record<string, unknown>[];
function seed(workouts: Record<string, unknown>[] = [], aggregate?: Agg) {
  return memoryDb({
    users: [{ _id: userId, email: 'a@b.co', isActive: true, sessionVersion: 0, emailVerified: true, authPolicyVersion: 2 }],
    account_lifecycle: [{ _id: userId, status: 'active', generation: 0, writeVersion: 0 }],
    auth_sessions: [{ _id: sid, userId, sessionVersion: 0, revokedAt: null, expiresAt: new Date(Date.now() + 86_400_000) }],
    audit_logs: [], workout_sessions: workouts,
  }, aggregate ? { workout_sessions: aggregate } : {});
}
type TestDb = ReturnType<typeof seed>;
const token = () => new SignJWT({ sub: String(userId), sessionVersion: 0, sid, tokenVersion: 2 }).setProtectedHeader({ alg: 'HS256' }).setExpirationTime('15m').sign(new TextEncoder().encode(SECRET));
async function call(db: TestDb, path: string) {
  return workoutRoutes({ db: () => db }).request(path, { headers: { authorization: `Bearer ${await token()}` } }, env);
}
const w = (startedAt: string, extra: Record<string, unknown> = {}) => ({ _id: new ObjectId(), userId, exerciseIds: ['bench'], startedAt: new Date(startedAt), status: 'completed', createdAt: new Date(startedAt), updatedAt: new Date(startedAt), __v: 0, ...extra });
const message = async (res: Response) => (await res.json<{ message: unknown }>()).message;

describe('GET /api/workouts (history)', () => {
  it('hydrated docs newest first with schema defaults; default limit 20, clamp 1–100; only the caller’s', async () => {
    const rows = Array.from({ length: 30 }, (_, i) => w(new Date(Date.UTC(2026, 10, 1) + i * 3_600_000).toISOString()));
    const res = await call(seed([...rows, { ...w('2026-12-01T00:00:00Z'), userId: other }]), '/api/workouts');
    const body = await res.json<Record<string, unknown>[]>();
    expect(body).toHaveLength(20);
    expect(body[0]).toMatchObject({ _id: String(rows[29]._id), pausedSeconds: 0, exerciseResults: [], exercises: [], sets: [], appliedRecordingIds: [], revision: 0 });
    expect((await (await call(seed(rows), '/api/workouts?limit=500')).json<unknown[]>()).length).toBe(30);
    expect((await (await call(seed(rows), '/api/workouts?limit=0')).json<unknown[]>()).length).toBe(1);
  });

  it('the before cursor pages by startedAt then _id; a bad cursor → 400', async () => {
    const t = '2026-11-10T10:00:00.000Z';
    const a = w(t, { _id: new ObjectId('6500000000000000000000a1') }), b = w(t, { _id: new ObjectId('6500000000000000000000a2') }), older = w('2026-11-09T10:00:00Z');
    const page = await (await call(seed([a, b, older]), `/api/workouts?before=${encodeURIComponent(`${t}|${b._id}`)}`)).json<Array<{ _id: string }>>();
    expect(page.map(x => x._id)).toEqual([String(a._id), String(older._id)]);
    expect(await message(await call(seed(), `/api/workouts?before=${encodeURIComponent(`${t}|nope`)}`))).toBe('History cursor is invalid');
    expect(await message(await call(seed(), '/api/workouts?before=2999-01-01T00:00:00Z'))).toBe('History boundary is invalid or in the future');
    expect(await message(await call(seed(), '/api/workouts?limit=x'))).toBe('Validation failed (numeric string is expected)');
  });
});

describe('GET /api/workouts?date= (day view, lean)', () => {
  it('returns the day’s workouts as stored (no defaults), using the workout calendar date', async () => {
    const planned = w('2026-12-14T23:30:00Z', { origin: 'planned', scheduledDate: '2026-12-15' });
    const sameDay = w('2026-12-15T02:00:00Z');
    const nextDay = w('2026-12-16T02:00:00Z');
    const body = await (await call(seed([planned, sameDay, nextDay]), '/api/workouts?date=2026-12-15&timezone=UTC')).json<Array<Record<string, unknown>>>();
    expect(body.map(x => x._id)).toEqual([String(sameDay._id), String(planned._id)]);
    expect('pausedSeconds' in body[0]).toBe(false);
  });

  it('bad date or timezone → Render’s messages', async () => {
    expect(await message(await call(seed(), '/api/workouts?date=2026-02-30'))).toBe('Choose a valid workout date.');
    expect(await message(await call(seed(), '/api/workouts?date='))).toBe('Choose a valid workout date.');
    expect(await message(await call(seed(), '/api/workouts?date=2026-12-15&timezone=Mars/Base'))).toBe('Choose a valid timezone.');
  });
});

describe('GET /api/workouts/active', () => {
  it('the latest non-recording session if it is still active, else the literal null', async () => {
    const active = w('2026-12-15T08:00:00Z', { status: 'active' });
    const res = await call(seed([w('2026-12-14T08:00:00Z'), active, w('2026-12-15T09:00:00Z', { origin: 'recorded-set' })]), '/api/workouts/active');
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toMatchObject({ _id: String(active._id), status: 'active' });
    const none = await call(seed([w('2026-12-14T08:00:00Z', { status: 'active' }), w('2026-12-15T08:00:00Z')]), '/api/workouts/active');
    expect(await none.text()).toBe('null');
  });
});

describe('GET /api/workouts/summary', () => {
  it("runs Render's aggregation and maps dates, records and best volumes", async () => {
    let pipeline: Record<string, unknown>[] = [];
    const db = seed([], p => { pipeline = p; return [{ dates: [{ _id: '2026-12-01' }, { _id: '2026-12-03' }], personalRecords: [{ exerciseId: 'bench', name: 'Bench', reps: 5, loadKg: 80, date: '2026-12-03' }], volumes: [{ _id: 'bench', volumeKg: 1200, date: '2026-12-01' }] }]; });
    const body = await (await call(db, '/api/workouts/summary?timezone=Asia/Manila')).json();
    expect(body).toEqual({ trainingDates: ['2026-12-01', '2026-12-03'], personalRecords: [{ exerciseId: 'bench', name: 'Bench', reps: 5, loadKg: 80, date: '2026-12-03', volumeKg: 1200, volumeDate: '2026-12-01' }], policyVersion: 2 });
    expect(JSON.stringify(pipeline)).toContain('"timezone":{"$ifNull":["$timezone","Asia/Manila"]}');
    expect((pipeline[0].$match as Record<string, unknown>).userId).toEqual(userId);
  });

  it('no completed workouts → empty lists; a bad timezone → 400 Timezone is invalid', async () => {
    expect(await (await call(seed([], () => [{ dates: [], personalRecords: [], volumes: [] }]), '/api/workouts/summary')).json()).toEqual({ trainingDates: [], personalRecords: [], policyVersion: 2 });
    expect(await message(await call(seed([], () => []), '/api/workouts/summary?timezone=Nowhere/Land'))).toBe('Timezone is invalid');
  });
});

describe('GET /api/workouts/:id', () => {
  it('own workout hydrated; bad, missing or foreign id → 404 Workout not found', async () => {
    const mine = w('2026-12-01T00:00:00Z'), theirs = { ...w('2026-12-01T00:00:00Z'), userId: other };
    const db = seed([mine, theirs]);
    expect(await (await call(db, `/api/workouts/${mine._id}`)).json()).toMatchObject({ _id: String(mine._id), revision: 0 });
    for (const id of ['nope', String(theirs._id), String(new ObjectId())]) expect(await message(await call(db, `/api/workouts/${id}`))).toBe('Workout not found');
  });

  it('POST /:id/ai-summary passes through to Render', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{"from":"render"}'));
    const app = new Hono<{ Bindings: Env }>().route('/', workoutRoutes({ db: () => seed() })).all('*', c => proxyToOrigin(c.req.raw, c.env));
    expect(await (await app.request(`/api/workouts/${new ObjectId()}/ai-summary`, { method: 'POST', body: '{}' }, env)).json()).toEqual({ from: 'render' });
  });
});
