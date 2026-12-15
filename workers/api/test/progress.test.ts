// /api/progress at the edge (port map §2.5): same statuses, messages and stored documents as Render's ProgressService.
import { describe, expect, it } from 'vitest';
import { ObjectId } from 'bson';
import { SignJWT } from 'jose';
import { progressRoutes } from '../src/routes/progress';
import type { Env } from '../src/env';
import { memoryDb } from './memory-db';

const SECRET = 'progress-test-secret';
const userId = new ObjectId('64b7f0c2a1b2c3d4e5f60718');
const other = new ObjectId('64b7f0c2a1b2c3d4e5f60719');
const sid = 'd'.repeat(64);
const env = { ORIGIN_URL: 'https://origin.test', MOVED_ROUTES: 'progress', JWT_SECRET: SECRET, GOOGLE_WEB_CLIENT_ID: 'c', NODE_ENV: 'production' } as Env;

function seed(entries: Record<string, unknown>[] = []) {
  return memoryDb({
    users: [{ _id: userId, email: 'a@b.co', isActive: true, sessionVersion: 0, emailVerified: true, authPolicyVersion: 2 }],
    account_lifecycle: [{ _id: userId, status: 'active', generation: 0, writeVersion: 0 }],
    auth_sessions: [{ _id: sid, userId, sessionVersion: 0, revokedAt: null, expiresAt: new Date(Date.now() + 86_400_000) }],
    audit_logs: [], progress_entries: entries,
  });
}
type TestDb = ReturnType<typeof seed>;
const token = () => new SignJWT({ sub: String(userId), sessionVersion: 0, sid, tokenVersion: 2 }).setProtectedHeader({ alg: 'HS256' }).setExpirationTime('15m').sign(new TextEncoder().encode(SECRET));
async function call(db: TestDb, method: string, path: string, body?: unknown) {
  const headers: Record<string, string> = { authorization: `Bearer ${await token()}` };
  if (body !== undefined) headers['content-type'] = 'application/json';
  return progressRoutes({ db: () => db }).request(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }, env);
}
const at = (iso: string) => new Date(iso);
const entry = (metric: string, measuredAt: string, extra: Record<string, unknown> = {}) =>
  ({ _id: new ObjectId(), userId, metric, value: 80, unit: metric === 'weight' || metric === 'benchPress' ? 'kg' : 'cm', measuredAt: at(measuredAt), createdAt: at(measuredAt), updatedAt: at(measuredAt), __v: 0, ...extra });
const message = async (res: Response) => (await res.json<{ message: unknown }>()).message;

describe('POST /api/progress', () => {
  it('201 with the hydrated document: ObjectId userId, Date measuredAt, timestamps, __v', async () => {
    const db = seed();
    const res = await call(db, 'POST', '/api/progress', { metric: 'weight', value: 80.5, unit: 'kg', measuredAt: '2026-12-01T08:00:00.000Z' });
    expect(res.status).toBe(201);
    const row = db.data.progress_entries[0];
    expect(row).toMatchObject({ userId, metric: 'weight', value: 80.5, unit: 'kg', measuredAt: at('2026-12-01T08:00:00.000Z'), __v: 0 });
    expect(row._id).toBeInstanceOf(ObjectId);
    expect(await res.json()).toMatchObject({ _id: String(row._id), userId: String(userId), measuredAt: '2026-12-01T08:00:00.000Z', __v: 0 });
    expect(db.data.account_lifecycle[0].writeVersion).toBe(1);
  });

  it("unit must fit the metric; Render's message", async () => {
    expect(await message(await call(seed(), 'POST', '/api/progress', { metric: 'chest', value: 100, unit: 'kg', measuredAt: '2026-12-01T08:00:00.000Z' }))).toBe('Unit is not valid for this metric');
    expect(await message(await call(seed(), 'POST', '/api/progress', { metric: 'weight', value: 80, unit: 'cm', measuredAt: '2026-12-01T08:00:00.000Z' }))).toBe('Unit is not valid for this metric');
  });

  it('rejects a date more than 60 s in the future', async () => {
    const soon = new Date(Date.now() + 120_000).toISOString();
    const res = await call(seed(), 'POST', '/api/progress', { metric: 'weight', value: 80, unit: 'kg', measuredAt: soon });
    expect(res.status).toBe(400);
    expect(await message(res)).toBe('Measurement date cannot be in the future');
  });

  it('DTO validation runs first (value range message from class-validator)', async () => {
    const res = await call(seed(), 'POST', '/api/progress', { metric: 'weight', value: 0.05, unit: 'kg', measuredAt: '2026-12-01T08:00:00.000Z' });
    expect(await message(res)).toEqual(['value must not be less than 0.1']);
  });
});

describe('GET /api/progress', () => {
  it('sorts measuredAt then _id descending, filters by metric, only the caller’s rows', async () => {
    const a = entry('weight', '2026-11-01T00:00:00.000Z'), b = entry('weight', '2026-12-01T00:00:00.000Z'), c = entry('chest', '2026-12-05T00:00:00.000Z');
    const tie1 = entry('weight', '2026-10-01T00:00:00.000Z', { _id: new ObjectId('6500000000000000000000a1') });
    const tie2 = entry('weight', '2026-10-01T00:00:00.000Z', { _id: new ObjectId('6500000000000000000000a2') });
    const mine = await (await call(seed([a, b, c, tie1, tie2, { ...entry('weight', '2026-12-10T00:00:00.000Z'), userId: other }]), 'GET', '/api/progress?metric=weight')).json<Array<{ _id: string }>>();
    expect(mine.map((e: { _id: string }) => e._id)).toEqual([b, a, tie2, tie1].map(e => String(e._id)));
  });

  it('defaults to 90, clamps limit to 1–365, honours skip', async () => {
    const rows = Array.from({ length: 100 }, (_, i) => entry('weight', new Date(Date.UTC(2026, 0, 1) + i * 86_400_000).toISOString()));
    const db = seed(rows);
    expect((await (await call(db, 'GET', '/api/progress')).json<unknown[]>()).length).toBe(90);
    expect((await (await call(db, 'GET', '/api/progress?limit=0')).json<unknown[]>()).length).toBe(1);
    expect((await (await call(db, 'GET', '/api/progress?limit=500')).json<unknown[]>()).length).toBe(100);
    expect((await (await call(db, 'GET', '/api/progress?limit=5&skip=98')).json<unknown[]>()).length).toBe(2);
  });

  it('ParseIntPipe, metric and offset errors', async () => {
    expect(await message(await call(seed(), 'GET', '/api/progress?limit=abc'))).toBe('Validation failed (numeric string is expected)');
    expect(await message(await call(seed(), 'GET', '/api/progress?metric=height'))).toBe('Invalid measurement metric');
    expect(await message(await call(seed(), 'GET', '/api/progress?skip=-1'))).toBe('Invalid measurement offset');
  });
});

describe('DELETE /api/progress/:id', () => {
  it('returns the deleted document; a bad or foreign id → 404 Measurement not found', async () => {
    const mine = entry('weight', '2026-12-01T00:00:00.000Z'), theirs = { ...entry('weight', '2026-12-01T00:00:00.000Z'), userId: other };
    const db = seed([mine, theirs]);
    const res = await call(db, 'DELETE', `/api/progress/${mine._id}`);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ _id: String(mine._id), metric: 'weight' });
    expect(db.data.progress_entries).toHaveLength(1);
    for (const id of ['nope', String(theirs._id), String(mine._id)]) {
      const miss = await call(db, 'DELETE', `/api/progress/${id}`);
      expect(miss.status).toBe(404);
      expect(await message(miss)).toBe('Measurement not found');
    }
  });
});
