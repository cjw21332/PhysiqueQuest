// /api/coach status, programs and personal-exercises at the edge: same bodies and stored rows as Render.
import { describe, expect, it, vi } from 'vitest';
import { ObjectId } from 'bson';
import { SignJWT } from 'jose';
import { coachDataRoutes } from '../src/routes/coach-data';
import type { Env } from '../src/env';
import { memoryDb } from './memory-db';

const SECRET = 'coach-test-secret';
const userId = new ObjectId('64b7f0c2a1b2c3d4e5f60718');
const sid = 'c'.repeat(64);
const env = (moved = 'coach-data') => ({ ORIGIN_URL: 'https://origin.test', MOVED_ROUTES: moved, JWT_SECRET: SECRET, GOOGLE_WEB_CLIENT_ID: 'c', NODE_ENV: 'production' }) as Env;

function seed(extra: Record<string, Record<string, unknown>[]> = {}) {
  return memoryDb({
    users: [{ _id: userId, email: 'a@b.co', isActive: true, sessionVersion: 0, emailVerified: true, authPolicyVersion: 2 }],
    account_lifecycle: [{ _id: userId, status: 'active', generation: 1, writeVersion: 0 }],
    auth_sessions: [{ _id: sid, userId, sessionVersion: 0, revokedAt: null, expiresAt: new Date(Date.now() + 86_400_000) }],
    audit_logs: [], saved_programs: [], personal_exercises: [], ...extra,
  });
}
type TestDb = ReturnType<typeof seed>;
const token = () => new SignJWT({ sub: String(userId), sessionVersion: 0, sid, tokenVersion: 2 }).setProtectedHeader({ alg: 'HS256' }).setExpirationTime('15m').sign(new TextEncoder().encode(SECRET));
async function call(db: TestDb, method: string, path: string, body?: unknown, opts: { auth?: boolean; moved?: string } = {}) {
  const headers: Record<string, string> = opts.auth === false ? {} : { authorization: `Bearer ${await token()}` };
  if (body !== undefined) headers['content-type'] = 'application/json';
  return coachDataRoutes({ db: () => db }).request(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }, env(opts.moved));
}

const ex = { exerciseId: 'e1', name: 'Row', targetMuscle: 'Back', equipment: 'Cable', sets: 3, unit: 'kg', restSets: 60, restNext: 90 };
const program = (id: string, name = 'Mine') => ({ id, name, source: 'custom', days: [{ id: 'd1', title: 'A', exercises: [ex] }] });
const personal = (id: string) => ({ _id: id, name: ' Curl ', targetMuscle: 'Arms', equipment: 'Dumbbells', pose: 'missing' });

describe('/api/coach (coach-data)', () => {
  it("status returns Render's static body", async () => {
    const res = await call(seed(), 'GET', '/api/coach/status');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'ready', source: 'ExerciseDB V1', media: 'GIF', attribution: 'ExerciseDB by AscendAPI — https://oss.exercisedb.dev' });
  });

  it('401 without token', async () => {
    expect((await call(seed(), 'GET', '/api/coach/programs', undefined, { auth: false })).status).toBe(401);
  });

  it('equipment-check and plan are not owned (the app-level pass-through answers them); key off proxies', async () => {
    expect((await call(seed(), 'POST', '/api/coach/equipment-check', { photo: 'x', consent: true })).status).toBe(404);
    expect((await call(seed(), 'GET', '/api/coach/plan')).status).toBe(404);
    const seen: string[] = [];
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async input => { seen.push(new Request(input as RequestInfo).url); return new Response('{}'); });
    try { await call(seed(), 'GET', '/api/coach/programs', undefined, { moved: '' }); } finally { fetchSpy.mockRestore(); }
    expect(seen).toEqual(['https://origin.test/api/coach/programs']);
  });

  it('HEAD is treated as GET: key off passes through, key on still needs a token', async () => {
    const seen: string[] = [];
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async input => { seen.push((input as Request).method); return new Response(null); });
    try { await call(seed(), 'HEAD', '/api/coach/programs', undefined, { moved: '' }); } finally { fetchSpy.mockRestore(); }
    expect(seen).toEqual(['HEAD']);
    expect((await call(seed(), 'HEAD', '/api/coach/programs', undefined, { auth: false })).status).toBe(401);
  });

  it('list sorts by updatedAt desc and maps like Render', async () => {
    const older = new Date('2026-12-01T00:00:00Z'), newer = new Date('2026-12-02T00:00:00Z');
    const db = seed({ saved_programs: [
      { _id: new ObjectId(), userId, programId: 'a', program: program('a', 'Old'), createdAt: older, updatedAt: older, __v: 0 },
      { _id: new ObjectId(), userId, programId: 'b', program: program('b', 'New'), createdAt: newer, updatedAt: newer, __v: 0 },
      { _id: new ObjectId(), userId: new ObjectId(), programId: 'c', program: program('c'), createdAt: newer, updatedAt: newer, __v: 0 },
    ] });
    const body = await (await call(db, 'GET', '/api/coach/programs')).json() as { items: Record<string, unknown>[] };
    expect(body.items).toEqual([{ ...program('b', 'New'), updatedAt: newer.toISOString() }, { ...program('a', 'Old'), updatedAt: older.toISOString() }]);
  });

  it('save validates and rejects an id mismatch with 400', async () => {
    const db = seed();
    const bad = await call(db, 'PUT', '/api/coach/programs/x', program('y'));
    expect(bad.status).toBe(400);
    expect(await bad.json()).toMatchObject({ statusCode: 400, message: 'Check the program name, days and exercises, then try again.' });
    expect((await call(db, 'PUT', '/api/coach/programs/x', { ...program('x'), extra: 1 })).status).toBe(400);
    expect(db.data.saved_programs).toHaveLength(0);
  });

  it('upsert sets timestamps like Mongoose, stores the trimmed zod output and returns the list', async () => {
    const db = seed();
    const res = await call(db, 'PUT', '/api/coach/programs/p1', { ...program('p1'), name: '  Mine  ' });
    expect(res.status).toBe(200);
    const row = db.data.saved_programs[0];
    expect(row).toMatchObject({ userId, programId: 'p1', program: program('p1'), __v: 0 });
    expect(row.createdAt).toBeInstanceOf(Date);
    expect(row.updatedAt).toBeInstanceOf(Date);
    expect(db.data.account_lifecycle[0].writeVersion).toBe(1);
    expect(await res.json()).toEqual({ items: [{ ...program('p1'), updatedAt: (row.updatedAt as Date).toISOString() }] });
    const created = row.createdAt;
    await call(db, 'PUT', '/api/coach/programs/p1', program('p1', 'Renamed'));
    expect(db.data.saved_programs).toHaveLength(1);
    expect(db.data.saved_programs[0]).toMatchObject({ program: program('p1', 'Renamed'), createdAt: created });
  });

  it('cap returns 409 only for a new id', async () => {
    const at = new Date();
    const rows = Array.from({ length: 30 }, (_, i) => ({ _id: new ObjectId(), userId, programId: `p${i}`, program: program(`p${i}`), createdAt: at, updatedAt: at, __v: 0 }));
    const db = seed({ saved_programs: rows });
    const res = await call(db, 'PUT', '/api/coach/programs/new', program('new'));
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ message: 'You can keep up to 30 programs. Delete one to save another.' });
    expect((await call(db, 'PUT', '/api/coach/programs/p3', program('p3', 'Edit'))).status).toBe(200);
  });

  it('delete is fenced and returns the list', async () => {
    const at = new Date();
    const db = seed({ saved_programs: [{ _id: new ObjectId(), userId, programId: 'a', program: program('a'), createdAt: at, updatedAt: at, __v: 0 }] });
    const res = await call(db, 'DELETE', '/api/coach/programs/a');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ items: [] });
    expect(db.data.saved_programs).toHaveLength(0);
    expect(db.data.account_lifecycle[0].writeVersion).toBe(1);
  });

  it('a write for an inactive account is rejected and stores nothing', async () => {
    const db = seed();
    db.data.account_lifecycle[0].status = 'deleting';
    const res = await call(db, 'PUT', '/api/coach/personal-exercises/personal-1', personal('personal-1'));
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(db.data.personal_exercises).toHaveLength(0);
  });

  it('personal exercises: save trims, list maps exerciseId to _id in createdAt order, delete removes', async () => {
    const db = seed({ personal_exercises: [{ _id: new ObjectId(), userId, exerciseId: 'personal-old', name: 'Old', targetMuscle: 'Legs', equipment: 'Bodyweight', createdAt: new Date('2026-01-01'), updatedAt: new Date('2026-01-01'), __v: 0 }] });
    const saved = await call(db, 'PUT', '/api/coach/personal-exercises/personal-1', personal('personal-1'));
    expect(await saved.json()).toEqual({ saved: true });
    expect(db.data.personal_exercises[1]).toMatchObject({ userId, exerciseId: 'personal-1', name: 'Curl', __v: 0 });
    const list = await (await call(db, 'GET', '/api/coach/personal-exercises')).json();
    expect(list).toEqual({ items: [
      { _id: 'personal-old', name: 'Old', targetMuscle: 'Legs', equipment: 'Bodyweight', pose: 'missing' },
      { _id: 'personal-1', name: 'Curl', targetMuscle: 'Arms', equipment: 'Dumbbells', pose: 'missing' },
    ] });
    const bad = await call(db, 'PUT', '/api/coach/personal-exercises/personal-2', personal('personal-1'));
    expect(await bad.json()).toMatchObject({ statusCode: 400, message: 'Check the exercise name, muscle and equipment, then try again.' });
    expect(await (await call(db, 'DELETE', '/api/coach/personal-exercises/personal-1')).json()).toEqual({ removed: true });
    expect(db.data.personal_exercises).toHaveLength(1);
  });
});
