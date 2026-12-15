// /api/nutrition at the edge (port map §2.4): same bodies and stored documents as Render's NutritionService.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Hono } from 'hono';
import { ObjectId } from 'bson';
import { SignJWT } from 'jose';
import { nutritionRoutes } from '../src/routes/nutrition';
import { proxyToOrigin } from '../src/proxy';
import type { Env } from '../src/env';
import { memoryDb } from './memory-db';

const SECRET = 'nutrition-test-secret';
const userId = new ObjectId('64b7f0c2a1b2c3d4e5f60718');
const sid = 'e'.repeat(64);
const env = { ORIGIN_URL: 'https://origin.test', MOVED_ROUTES: 'nutrition', JWT_SECRET: SECRET, GOOGLE_WEB_CLIENT_ID: 'c', NODE_ENV: 'production' } as Env;
const today = new Date().toISOString().slice(0, 10);

afterEach(() => vi.restoreAllMocks());

function seed(nutrition: Record<string, unknown>[] = []) {
  return memoryDb({
    users: [{ _id: userId, email: 'a@b.co', isActive: true, sessionVersion: 0, emailVerified: true, authPolicyVersion: 2 }],
    account_lifecycle: [{ _id: userId, status: 'active', generation: 0, writeVersion: 0 }],
    auth_sessions: [{ _id: sid, userId, sessionVersion: 0, revokedAt: null, expiresAt: new Date(Date.now() + 86_400_000) }],
    audit_logs: [], nutrition,
  });
}
type TestDb = ReturnType<typeof seed>;
const token = () => new SignJWT({ sub: String(userId), sessionVersion: 0, sid, tokenVersion: 2 }).setProtectedHeader({ alg: 'HS256' }).setExpirationTime('15m').sign(new TextEncoder().encode(SECRET));
async function call(db: TestDb, method: string, path: string, body?: unknown) {
  const headers: Record<string, string> = { authorization: `Bearer ${await token()}` };
  if (body !== undefined) headers['content-type'] = 'application/json';
  return nutritionRoutes({ db: () => db }).request(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }, env);
}
const doc = (extra: Record<string, unknown> = {}) => ({ _id: new ObjectId(), userId, meals: [], water: [], createdAt: new Date('2026-12-01T00:00:00Z'), updatedAt: new Date('2026-12-01T00:00:00Z'), __v: 0, ...extra });
const MEAL_DEFAULTS = { calories: null, detail: '', time: '', source: 'Manual', edited: false, protein: null, carbs: null, fat: null };
const message = async (res: Response) => (await res.json<{ message: unknown }>()).message;

describe('GET /api/nutrition and /water (lean reads)', () => {
  it('no document → {meals:[], water:[]}', async () => {
    expect(await (await call(seed(), 'GET', '/api/nutrition')).json()).toEqual({ meals: [], water: [] });
  });

  it('returns the stored document as is: no filled defaults, empty objects kept', async () => {
    const stored = doc({ meals: [{ id: 'm', name: 'Rice', meal: 'Lunch', date: today }], dietaryPlan: { } });
    const body = await (await call(seed([stored]), 'GET', '/api/nutrition')).json<Record<string, unknown>>();
    expect(body).toEqual({ _id: String(stored._id), userId: String(userId), meals: [{ id: 'm', name: 'Rice', meal: 'Lunch', date: today }], water: [], dietaryPlan: {}, createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z', __v: 0 });
  });

  it('GET /water returns the water array (undefined → empty body when no document has none)', async () => {
    expect(await (await call(seed([doc({ water: [{ date: today, glasses: 3 }] })]), 'GET', '/api/nutrition/water')).json()).toEqual([{ date: today, glasses: 3 }]);
  });
});

describe('POST /api/nutrition/meals', () => {
  it('first meal upserts the document; the meal gets subdoc defaults; answers 201 with the hydrated doc', async () => {
    const db = seed();
    const res = await call(db, 'POST', '/api/nutrition/meals', { name: ' Rice ', meal: 'Lunch', calories: 200 });
    expect(res.status).toBe(201);
    const row = db.data.nutrition[0];
    expect(row).toMatchObject({ userId, __v: 0, water: [], scanSaveReceipts: [], consumedScanEvidence: [], dietaryPlan: null, previousCalorieTarget: null });
    expect(row.createdAt).toBeInstanceOf(Date);
    const meal = (row.meals as Record<string, unknown>[])[0];
    expect(meal).toEqual({ ...MEAL_DEFAULTS, name: 'Rice', meal: 'Lunch', calories: 200, id: meal.id, date: today });
    expect(meal.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(await res.json()).toMatchObject({ meals: [{ ...MEAL_DEFAULTS, name: 'Rice', calories: 200 }], scanSaveReceipts: [] });
  });

  it('a client id and date are kept; dates outside the 30-day window are refused', async () => {
    const db = seed([doc()]);
    await call(db, 'POST', '/api/nutrition/meals', { id: 'client-1', name: 'Egg', meal: 'Breakfast', date: today });
    expect((db.data.nutrition[0].meals as Record<string, unknown>[])[0]).toMatchObject({ id: 'client-1', date: today });
    const old = new Date(Date.now() - 40 * 86_400_000).toISOString().slice(0, 10);
    expect(await message(await call(db, 'POST', '/api/nutrition/meals', { name: 'Egg', meal: 'Breakfast', date: old }))).toBe('Meals and water can be logged for today or up to 30 days back.');
  });
});

describe('PUT / DELETE /api/nutrition/meals/:id', () => {
  const withMeal = () => seed([doc({ meals: [{ ...MEAL_DEFAULTS, id: 'm1', name: 'Rice', meal: 'Lunch', date: today, source: 'Scanned', brand: 'Acme' }, { ...MEAL_DEFAULTS, id: 'm2', name: 'Egg', meal: 'Breakfast', date: today }] })]);

  it('updates only the listed keys of the matching meal plus edited:true (date, source, brand untouched)', async () => {
    const db = withMeal();
    const res = await call(db, 'PUT', '/api/nutrition/meals/m1', { name: 'Brown rice', meal: 'Dinner', calories: 180, date: '2026-01-01', source: 'Manual', brand: 'Other' });
    expect(res.status).toBe(200);
    const [m1, m2] = db.data.nutrition[0].meals as Record<string, unknown>[];
    expect(m1).toMatchObject({ id: 'm1', name: 'Brown rice', meal: 'Dinner', calories: 180, edited: true, date: today, source: 'Scanned', brand: 'Acme' });
    expect(m2).toMatchObject({ id: 'm2', name: 'Egg', edited: false });
  });

  it('unknown meal → 404 Meal not found (PUT and DELETE)', async () => {
    for (const method of ['PUT', 'DELETE']) {
      const res = await call(withMeal(), method, '/api/nutrition/meals/nope', method === 'PUT' ? { name: 'X', meal: 'Lunch' } : undefined);
      expect(res.status).toBe(404);
      expect(await message(res)).toBe('Meal not found');
    }
  });

  it('DELETE pulls the meal and answers the hydrated doc', async () => {
    const db = withMeal();
    const res = await call(db, 'DELETE', '/api/nutrition/meals/m1');
    expect(res.status).toBe(200);
    expect((db.data.nutrition[0].meals as Record<string, unknown>[]).map(m => m.id)).toEqual(['m2']);
  });
});

describe('PUT /api/nutrition/plan', () => {
  it('macros must add up to 100', async () => {
    expect(await message(await call(seed(), 'PUT', '/api/nutrition/plan', { goal: 'Maintenance', calories: 2000, protein: 30, carbs: 40, fat: 20 }))).toBe('Macro percentages must add up to 100');
  });

  it('first plan upserts without createdAt or __v; unsent activity is stored as null; startedAt defaults to now', async () => {
    const db = seed();
    await call(db, 'PUT', '/api/nutrition/plan', { goal: 'Maintenance', calories: 2000, protein: 30, carbs: 45, fat: 25 });
    const row = db.data.nutrition[0];
    expect(row).toMatchObject({ userId, meals: [], water: [], previousCalorieTarget: null });
    expect(row.dietaryPlan).toMatchObject({ goal: 'Maintenance', calories: 2000, protein: 30, carbs: 45, fat: 25, activity: null });
    expect(typeof (row.dietaryPlan as Record<string, unknown>).startedAt).toBe('string');
    expect('createdAt' in row).toBe(false);
    expect('__v' in row).toBe(false);
    expect(row.updatedAt).toBeInstanceOf(Date);
  });

  it('a new calorie target remembers the previous one; the same target keeps it', async () => {
    const db = seed([doc({ dietaryPlan: { goal: 'Maintenance', calories: 2000, protein: 30, carbs: 45, fat: 25 }, previousCalorieTarget: null })]);
    await call(db, 'PUT', '/api/nutrition/plan', { goal: 'Weight Loss', calories: 1800, protein: 30, carbs: 45, fat: 25, activity: 'Light' });
    expect(db.data.nutrition[0]).toMatchObject({ previousCalorieTarget: 2000, dietaryPlan: { calories: 1800, activity: 'Light' } });
    await call(db, 'PUT', '/api/nutrition/plan', { goal: 'Weight Loss', calories: 1800, protein: 30, carbs: 45, fat: 25 });
    expect(db.data.nutrition[0].previousCalorieTarget).toBe(2000);
  });
});

describe('PUT /api/nutrition/water', () => {
  it('replaces the entry for the same date and keeps others; sets createdAt only when missing', async () => {
    const db = seed([doc({ water: [{ date: today, glasses: 2 }, { date: '2026-12-01', glasses: 5 }] })]);
    const res = await call(db, 'PUT', '/api/nutrition/water', { date: today, glasses: 6 });
    expect(res.status).toBe(200);
    expect(db.data.nutrition[0].water).toEqual([{ date: '2026-12-01', glasses: 5 }, { date: today, glasses: 6 }]);
    expect(db.data.nutrition[0].createdAt).toEqual(new Date('2026-12-01T00:00:00Z'));
  });
});

describe('GET /api/nutrition/meals/from-scan/receipts/:key', () => {
  it('confirmed or unknown; a malformed key → 400 Invalid save ID', async () => {
    const key = 'abcdefghij0123456789';
    const db = seed([doc({ scanSaveReceipts: [{ key, hash: 'h', mealIds: ['m1', 'm2'] }] })]);
    expect(await (await call(db, 'GET', `/api/nutrition/meals/from-scan/receipts/${key}`)).json()).toEqual({ status: 'confirmed', save_id: key, meal_ids: ['m1', 'm2'] });
    expect(await (await call(db, 'GET', '/api/nutrition/meals/from-scan/receipts/zzzzzzzzzzzzzzzzzzzz')).json()).toEqual({ status: 'unknown' });
    expect(await message(await call(db, 'GET', '/api/nutrition/meals/from-scan/receipts/short'))).toBe('Invalid save ID');
  });
});

describe('routes left on Render', () => {
  it('scan saves, scans, food search and recommendations pass through with their bodies', async () => {
    const seen: Request[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => { const req = new Request(input as RequestInfo, init); seen.push(req); return new Response('{"from":"render"}'); });
    const app = new Hono<{ Bindings: Env }>().route('/', nutritionRoutes({ db: () => seed() })).all('*', c => proxyToOrigin(c.req.raw, c.env));
    for (const [method, path] of [['POST', '/api/nutrition/meals/from-scan'], ['POST', '/api/nutrition/scan'], ['GET', '/api/nutrition/foods/search?q=rice'], ['POST', '/api/nutrition/plan/recommend']]) {
      const res = await app.request(path, { method, headers: { 'content-type': 'application/json' }, body: method === 'POST' ? '{"x":1}' : undefined }, env);
      expect(await res.json()).toEqual({ from: 'render' });
    }
    expect(await seen[0].text()).toBe('{"x":1}');
  });
});
