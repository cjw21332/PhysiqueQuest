// /api/coach/plan at the edge: saved-plan hits answered here (no AI, no quota), misses passed to Render untouched.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ObjectId } from 'bson';
import { SignJWT } from 'jose';
import { coachPlanRoutes, consumeAiQuota } from '../src/routes/coach-plan';
import { coachProgramContext } from '../src/coach/context';
import { CoachPlanner } from '../src/coach/coach-planner';
import fixtures from './fixtures/coach-context.json';
import { Hono } from 'hono';
import type { DataEnv } from '../src/http/edge';
import type { Env } from '../src/env';
import { memoryDb } from './memory-db';

const SECRET = 'coach-plan-secret';
const userId = new ObjectId('64b7f0c2a1b2c3d4e5f60718');
const sid = 'c'.repeat(64);
const env = (moved = 'coach-plan', extra: Partial<Env> = {}) => ({ ORIGIN_URL: 'https://origin.test', MOVED_ROUTES: moved, JWT_SECRET: SECRET, GOOGLE_WEB_CLIENT_ID: 'c', NODE_ENV: 'production', ...extra }) as Env;
const profile = { _id: new ObjectId(), userId, goal: 'Build muscle', days: ['Monday', 'Wednesday', 'Friday'], duration: '45 min', equipment: ['Full gym'], conditions: [], age: '25', createdAt: new Date('2026-11-01T00:00:00Z') };
const sha = async (s: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');

async function savedPlan() {
  const { context, contextHash } = await coachProgramContext(profile as never, {});
  const { weekLabel: _w, ...plan } = new CoachPlanner().build(context, fixtures.library as never, []) as unknown as Record<string, unknown>;
  return { plan: { ...plan, source: 'ExerciseDB V1 + OpenAI' }, contextHash };
}
async function seed(opts: { saved?: boolean; profile?: boolean; feedback?: Record<string, unknown>[]; rateLimits?: Record<string, unknown>[] } = {}) {
  const { plan, contextHash } = await savedPlan();
  return { contextHash, plan, db: memoryDb({
    users: [{ _id: userId, email: 'a@b.co', isActive: true, sessionVersion: 0, emailVerified: true, authPolicyVersion: 2 }],
    account_lifecycle: [{ _id: userId, status: 'active', generation: 3, writeVersion: 0 }],
    auth_sessions: [{ _id: sid, userId, sessionVersion: 0, revokedAt: null, expiresAt: new Date(Date.now() + 86_400_000) }],
    audit_logs: [], settings: [], workout_feedback: opts.feedback ?? [], auth_rate_limits: opts.rateLimits ?? [],
    profiles: opts.profile === false ? [] : [profile],
    coach_programs: opts.saved === false ? [] : [{ _id: new ObjectId(), userId, contextHash, plan, createdAt: new Date(), updatedAt: new Date(), __v: 0 }],
  }) };
}
type TestDb = Awaited<ReturnType<typeof seed>>['db'];
const token = () => new SignJWT({ sub: String(userId), sessionVersion: 0, sid, tokenVersion: 2 }).setProtectedHeader({ alg: 'HS256' }).setExpirationTime('15m').sign(new TextEncoder().encode(SECRET));
async function call(db: TestDb, method: string, path: string, body?: unknown, e = env()) {
  const headers: Record<string, string> = { authorization: `Bearer ${await token()}` };
  if (body !== undefined) headers['content-type'] = 'application/json';
  return coachPlanRoutes({ db: () => db }).request(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }, e);
}
function captureOrigin() {
  const seen: { url: string; method: string; body: string }[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async input => {
    const req = input as Request;
    seen.push({ url: req.url, method: req.method, body: await req.text() });
    return new Response('{"from":"render"}', { headers: { 'content-type': 'application/json', 'x-render': '1' } });
  });
  return seen;
}
afterEach(() => vi.restoreAllMocks());

describe('GET /api/coach/plan', () => {
  it('hit returns the saved plan with a fresh weekLabel and programVersion', async () => {
    const { db, plan, contextHash } = await seed();
    const res = await call(db, 'GET', '/api/coach/plan');
    expect(res.status).toBe(200);
    const body = await res.json() as Record<string, unknown>;
    expect(body).toMatchObject({ ...plan, programVersion: contextHash });
    expect(body.weekLabel).toMatch(/^Week \d+ · /);
    expect(res.headers.get('x-request-id')).toBeTruthy();
  });

  it('hit applies feedback like Render (decrypted pain lowers the prescription)', async () => {
    const { db: plain } = await seed();
    const first = (await (await call(plain, 'GET', '/api/coach/plan')).json() as { days: { exercises: { name: string; prescription?: string }[] }[] }).days.flatMap(d => d.exercises)[0];
    const { db } = await seed({ feedback: [{ _id: new ObjectId(), userId, exercise: first.name, rpe: 10, difficulty: 'too_hard', painLocations: ['knee'], createdAt: new Date() }] });
    const adjusted = (await (await call(db, 'GET', '/api/coach/plan')).json() as { days: { exercises: { name: string; prescription?: string }[] }[] }).days.flatMap(d => d.exercises).find(x => x.name === first.name)!;
    expect(adjusted).not.toEqual(first);
  });

  it('hit writes nothing: a saved plan uses no AI, so it is neither counted nor stopped by the AI limit', async () => {
    const hour = Math.floor(Date.now() / 3600000), day = Math.floor(Date.now() / 86400000);
    const full = [{ _id: await sha(`ai:user:${userId}:${hour}`), hits: 30, expiresAt: new Date() }, { _id: await sha(`ai:global:${day}`), hits: 500, expiresAt: new Date() }];
    const { db } = await seed({ rateLimits: full });
    expect((await call(db, 'GET', '/api/coach/plan')).status).toBe(200);
    expect(db.data.auth_rate_limits.map(row => row.hits)).toEqual([30, 500]);
    expect(db.data.account_lifecycle[0].writeVersion).toBe(0);
  });

  it('miss proxies to Render without consuming quota', async () => {
    const { db } = await seed({ saved: false });
    const seen = captureOrigin();
    const res = await call(db, 'GET', '/api/coach/plan');
    expect(await res.json()).toEqual({ from: 'render' });
    expect(seen.map(s => s.url)).toEqual(['https://origin.test/api/coach/plan']);
    expect(db.data.auth_rate_limits).toHaveLength(0);
    expect(db.data.audit_logs).toHaveLength(0);
  });

  it('no profile proxies', async () => {
    const { db } = await seed({ profile: false });
    const seen = captureOrigin();
    await call(db, 'GET', '/api/coach/plan');
    expect(seen).toHaveLength(1);
    expect(db.data.auth_rate_limits).toHaveLength(0);
  });

  it('passes through when the key is off', async () => {
    const { db } = await seed();
    const seen = captureOrigin();
    await call(db, 'GET', '/api/coach/plan', undefined, env(''));
    expect(seen).toHaveLength(1);
  });
});

describe('consumeAiQuota (food scans)', () => {
  const quota = async (db: TestDb, extra: Partial<Env> = {}) => {
    const app = new Hono<DataEnv>().get('/', async c => { c.set('user', { userId: String(userId), generation: 3 } as never); c.set('requestId', 'r'); return await consumeAiQuota(c, db) ?? c.text('go'); });
    return app.request('/', {}, env('', extra));
  };
  it('counts one hit on each bucket, fenced with the token generation', async () => {
    const { db } = await seed();
    expect(await (await quota(db)).text()).toBe('go');
    const now = Date.now(), hour = Math.floor(now / 3600000), day = Math.floor(now / 86400000);
    const rows = db.data.auth_rate_limits;
    expect(rows).toHaveLength(2);
    const userKey = await sha(`ai:user:${userId}:${hour}`), globalKey = await sha(`ai:global:${day}`);
    expect(rows.find(r => r._id === userKey)).toEqual({ _id: userKey, hits: 1, expiresAt: new Date((hour + 2) * 3600000), userId, generation: 3 });
    expect(rows.find(r => r._id === globalKey)).toEqual({ _id: globalKey, hits: 1, expiresAt: new Date((day + 2) * 86400000) });
    expect(db.data.account_lifecycle[0].writeVersion).toBe(1);
  });

  it('a full user bucket is a 429 until the next hour', async () => {
    const hour = Math.floor(Date.now() / 3600000);
    const { db } = await seed({ rateLimits: [{ _id: await sha(`ai:user:${userId}:${hour}`), hits: 30, expiresAt: new Date() }] });
    const res = await quota(db);
    expect(res.status).toBe(429);
    expect(await res.json()).toMatchObject({ statusCode: 429, code: 'HTTP_429', message: expect.stringMatching(/^AI request limit reached\. Try again in \d+ minutes?\.$/) });
    const retry = Number(res.headers.get('retry-after'));
    expect(retry).toBeGreaterThanOrEqual(1);
    expect(retry).toBeLessThanOrEqual(3600);
  });

  it('a full global bucket is a 429 until the next day; limits come from env', async () => {
    const day = Math.floor(Date.now() / 86400000);
    const { db } = await seed({ rateLimits: [{ _id: await sha(`ai:global:${day}`), hits: 5, expiresAt: new Date() }] });
    const res = await quota(db, { AI_RATE_LIMIT_GLOBAL_DAY: '5' } as Partial<Env>);
    expect(res.status).toBe(429);
    expect(Math.abs(Number(res.headers.get('retry-after')) - Math.ceil(((day + 1) * 86400000 - Date.now()) / 1000))).toBeLessThanOrEqual(2);
  });
});

describe('PUT /api/coach/plan/day and /week', () => {
  const exercise = (id: string) => ({ exerciseId: id, name: `Move ${id}`, group: 'Chest', targetMuscle: 'Chest', equipment: 'Barbell', tracking: 'Manual' });

  it('day update merges, stores nulls like Mongoose, and returns the re-read plan', async () => {
    const { db, contextHash } = await seed();
    const res = await call(db, 'PUT', '/api/coach/plan/day', { programVersion: contextHash, dayIndex: 1, title: ' Pull ', exercises: [exercise('a')] });
    expect(res.status).toBe(200);
    const body = await res.json() as { days: Record<string, unknown>[]; programVersion: string };
    expect(body.programVersion).toBe(contextHash);
    expect(body.days[1]).toMatchObject({ index: 1, title: 'Pull', focus: 'Pull', isWorkoutDay: true, exercises: [exercise('a')], formTip: null, availabilityNote: null, equipmentLabel: 'Barbell' });
    const stored = db.data.coach_programs[0].plan as Record<string, unknown>;
    expect(stored.programVersion).toBeUndefined();
    expect(db.data.coach_programs[0].updatedAt).toBeInstanceOf(Date);
    expect(db.data.account_lifecycle[0].writeVersion).toBe(1);
    expect(db.data.auth_rate_limits).toHaveLength(0);
  });

  it('week update rests unlisted days', async () => {
    const { db, contextHash } = await seed();
    const body = await (await call(db, 'PUT', '/api/coach/plan/week', { programVersion: contextHash, days: [{ dayIndex: 0, title: 'Push', exercises: [exercise('a')] }] })).json() as { days: Record<string, unknown>[]; sessionCount: number };
    expect(body.sessionCount).toBe(1);
    expect(body.days[6]).toMatchObject({ title: 'Rest day', isWorkoutDay: false, exercises: [] });
    expect(body.days[3]).toMatchObject({ title: 'Recovery day', focus: null });
  });

  it('stale programVersion returns 409', async () => {
    const { db } = await seed();
    const res = await call(db, 'PUT', '/api/coach/plan/day', { programVersion: 'f'.repeat(64), dayIndex: 1, title: 'X', exercises: [] });
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ message: 'Your plan changed. Refresh it before saving.' });
  });

  it('no saved plan passes the original body through to Render', async () => {
    const { db, contextHash } = await seed({ saved: false });
    const seen = captureOrigin();
    const sent = { programVersion: contextHash, dayIndex: 2, title: 'Legs', exercises: [exercise('b')] };
    await call(db, 'PUT', '/api/coach/plan/day', sent);
    expect(seen).toEqual([{ url: 'https://origin.test/api/coach/plan/day', method: 'PUT', body: JSON.stringify(sent) }]);
    expect(db.data.audit_logs).toHaveLength(0);
  });

  it('invalid body returns the 400 message per route', async () => {
    const { db } = await seed();
    expect(await (await call(db, 'PUT', '/api/coach/plan/day', { dayIndex: 9 })).json()).toMatchObject({ statusCode: 400, message: 'Invalid day or exercise details.' });
    expect(await (await call(db, 'PUT', '/api/coach/plan/week', { days: [] })).json()).toMatchObject({ statusCode: 400, message: 'Invalid days or exercise details.' });
  });
});
