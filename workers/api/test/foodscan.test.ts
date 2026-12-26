// The food scanner at the edge: the backend's real scanner code behind the Worker's routes, with OpenAI and USDA stubbed.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ObjectId } from 'bson';
import { SignJWT } from 'jose';
import { edgeFoods, edgePrepareSave, edgeScan } from 'backend-scanner';
import { foodScanRoutes } from '../src/routes/foodscan';
import type { Scanner } from '../src/foodscan/scanner';
import type { Env } from '../src/env';
import { memoryDb } from './memory-db';

const SECRET = 'foodscan-test-secret', KEYS: Record<string, string> = { USDA_API_KEY: 'usda', OPENAI_API_KEY: 'openai' };
const userId = new ObjectId('64b7f0c2a1b2c3d4e5f60718'), sid = 'e'.repeat(64), today = new Date().toISOString().slice(0, 10);
const env = { ORIGIN_URL: 'https://origin.test', MOVED_ROUTES: 'foodscan', JWT_SECRET: SECRET, GOOGLE_WEB_CLIENT_ID: 'c', NODE_ENV: 'production' } as Env;
const PHOTO = '/9j/4AAQSkZJRg==';
const read = (key: string) => KEYS[key];
const scanner: Scanner = { scan: (k, raw, id, user) => edgeScan(k, raw, id, user, read), foods: (q, id) => edgeFoods(q, id, read), prepareSave: (user, dto) => edgePrepareSave(user, dto, read) };

const claim = { source: 'image', quote: '' };
const rice = (food_name: string) => ({ food_name, est_weight_g: 200, confidence: 0.9, localName: '', searchTerms: [], isComposite: false, portionDescription: '1 cup', evidence_claims: { name: claim, quantity: claim, preparation: claim, added_oil: claim } });
const openai = (value: unknown) => Response.json({ status: 'completed', output: [{ content: [{ type: 'output_text', text: JSON.stringify(value) }] }], usage: { input_tokens: 5, output_tokens: 3, total_tokens: 8 } });
const nutrients = [[1008, 130], [1003, 2.7], [1005, 28], [1004, 0.3]].map(([nutrientId, value]) => ({ nutrientId, value, unitName: nutrientId === 1008 ? 'KCAL' : 'G' }));
const usda = (url: string, description: string) => url.includes('/foods/search')
  ? Response.json({ foods: [{ fdcId: 1001, description, dataType: 'SR Legacy', foodNutrients: nutrients }] })
  : Response.json({ fdcId: 1001, description, dataType: 'SR Legacy', foodNutrients: nutrients });

let calls: Array<{ url: string; init?: RequestInit }>;
function upstream(vision: () => Response, description = 'Quinoa cooked') {
  calls = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    calls.push({ url, init });
    if (url.startsWith('https://api.openai.com/')) return vision();
    if (url.startsWith('https://api.nal.usda.gov/')) return usda(url, description);
    return Response.json({ from: 'render' });
  });
}
beforeEach(() => { process.env.JWT_SECRET = SECRET; process.env.OPENAI_API_KEY = 'openai'; });
afterEach(() => vi.restoreAllMocks());

const seed = (nutrition: Record<string, unknown>[] = []) => memoryDb({
  users: [{ _id: userId, email: 'a@b.co', isActive: true, sessionVersion: 0, emailVerified: true, authPolicyVersion: 2 }],
  account_lifecycle: [{ _id: userId, status: 'active', generation: 0, writeVersion: 0 }],
  auth_sessions: [{ _id: sid, userId, sessionVersion: 0, revokedAt: null, expiresAt: new Date(Date.now() + 86_400_000) }],
  audit_logs: [], nutrition,
});
type TestDb = ReturnType<typeof seed>;
const token = () => new SignJWT({ sub: String(userId), sessionVersion: 0, sid, tokenVersion: 2 }).setProtectedHeader({ alg: 'HS256' }).setExpirationTime('15m').sign(new TextEncoder().encode(SECRET));
async function call(db: TestDb, method: string, path: string, body?: unknown, over: Partial<Env> = {}, useScanner = true, signedIn = true) {
  const headers: Record<string, string> = signedIn ? { authorization: `Bearer ${await token()}` } : {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  return foodScanRoutes({ db: () => db, ...(useScanner ? { scanner: () => scanner } : {}) }).request(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }, { ...env, ...over });
}
type Scan = { items: Array<Record<string, unknown>>; totals: Record<string, number> };

describe('POST /api/nutrition/scan', () => {
  it('reads the photo, prices the food, records usage and answers 200', async () => {
    upstream(() => openai({ items: [rice('Quinoa cooked')] }));
    const db = seed(), res = await call(db, 'POST', '/api/nutrition/scan', { image: PHOTO, mimeType: 'image/jpeg' });
    expect(res.status).toBe(200);
    const body = await res.json<Scan>();
    expect(body.items[0]).toMatchObject({ food_name: 'Quinoa cooked', found: true, fdc_id: 1001, kcal: 260, evidence_ref: expect.stringMatching(/^ev1\./) });
    expect(body.totals.kcal).toBe(260);
    expect(db.data.food_scan_usage).toEqual([expect.objectContaining({ status: 'success', usageComplete: true, total: 8, provider: 'openai' })]);
    expect(db.data.auth_rate_limits.map(row => row.hits)).toEqual([1, 1, 1]);
    // Cloudflare's fetch throws on redirect: 'error'.
    expect(calls.map(entry => entry.init?.redirect)).toEqual(calls.map(() => 'manual'));
    expect(calls.some(entry => entry.url.includes('origin.test'))).toBe(false);
  });

  it('names first: the second half costs no AI request, runs once, and refuses forged evidence', async () => {
    upstream(() => openai({ items: [rice('Quinoa cooked')] }));
    const db = seed(), first = await (await call(db, 'POST', '/api/nutrition/scan/names', { image: PHOTO, mimeType: 'image/jpeg' })).json<Scan & { pending: number[] }>();
    expect(first).toMatchObject({ pending: [0] });
    expect(calls.some(({ url }) => url.includes('nal.usda.gov'))).toBe(false);
    const ref = String(first.items[0].evidence_ref);
    const forged = await call(db, 'POST', '/api/nutrition/scan/nutrition', { items: [{ evidence_ref: `${ref.slice(0, -4)}AAAA` }] });
    expect(forged.status).toBe(400);
    const again = await (await call(db, 'POST', '/api/nutrition/scan/names', { image: PHOTO, mimeType: 'image/jpeg' })).json<Scan>();
    const items = [{ evidence_ref: again.items[0].evidence_ref }], asked = calls.filter(({ url }) => url.includes('openai')).length;
    const second = await call(db, 'POST', '/api/nutrition/scan/nutrition', { items });
    expect(second.status).toBe(200);
    expect(await second.json()).toMatchObject({ matches: [{ fdc_id: 1001, kcal: 260 }] });
    expect(calls.filter(({ url }) => url.includes('openai')).length).toBe(asked);
    const lookups = calls.length;
    expect((await call(db, 'POST', '/api/nutrition/scan/nutrition', { items })).status).toBe(400);
    expect(calls.slice(lookups).some(({ url }) => url.includes('nal.usda.gov') || url.includes('openai'))).toBe(false);
  });
  it('accepts a photo far above the 128 kB limit of other routes', async () => {
    upstream(() => openai({ items: [] }));
    const res = await call(seed(), 'POST', '/api/nutrition/scan', { image: PHOTO.slice(0, 12) + 'A'.repeat(1_000_000), mimeType: 'image/jpeg' });
    expect(res.status).toBe(200);
  });

  it('needs a sign-in, and refuses text that is not a photo without calling OpenAI', async () => {
    upstream(() => openai({ items: [] }));
    expect((await call(seed(), 'POST', '/api/nutrition/scan', { image: PHOTO }, {}, true, false)).status).toBe(401);
    const res = await call(seed(), 'POST', '/api/nutrition/scan', { image: 'aGVsbG8gdGhlcmU=' });
    expect(res.status).toBe(415);
    expect(await res.json()).toMatchObject({ error: { code: 'UNSUPPORTED_MEDIA_TYPE', request_id: expect.any(String) } });
    expect(calls).toEqual([]);
  });

  it('OpenAI out of credit → 429 with the scanner message, a failed usage row, and no second try on Render', async () => {
    upstream(() => Response.json({ error: { code: 'insufficient_quota' } }, { status: 429 }));
    const db = seed(), res = await call(db, 'POST', '/api/nutrition/scan', { image: PHOTO });
    expect(res.status).toBe(429);
    expect(await res.json()).toMatchObject({ error: { code: 'PROVIDER_RATE_LIMITED', message: expect.stringContaining('food scanner is paused') } });
    expect(db.data.food_scan_usage[0]).toMatchObject({ status: 'failure', errorCategory: 'PROVIDER_RATE_LIMITED' });
    expect(calls).toHaveLength(1);
  });

  it('the hourly AI limit answers 429 with the wait and starts no scan', async () => {
    upstream(() => openai({ items: [] }));
    const db = seed();
    expect((await call(db, 'POST', '/api/nutrition/scan', { image: PHOTO }, { AI_RATE_LIMIT_PER_USER_HOUR: '1' })).status).toBe(200);
    const res = await call(db, 'POST', '/api/nutrition/scan', { image: PHOTO }, { AI_RATE_LIMIT_PER_USER_HOUR: '1' });
    expect(res.status).toBe(429);
    expect(await res.json()).toMatchObject({ message: expect.stringMatching(/Try again in \d+ minutes?\./) });
    expect(db.data.food_scan_usage).toHaveLength(1);
  });

  it('keeps within the Free plan request budget when a photo shows many foods', async () => {
    const letters = 'abcdefghijkl'.split('');
    upstream(() => openai({ items: letters.map(letter => ({ ...rice(`mystery${letter} dish`), searchTerms: [1, 2, 3, 4].map(n => `alias${letter}${n} dish`) })) }), 'Something else');
    const res = await call(seed(), 'POST', '/api/nutrition/scan', { image: PHOTO });
    expect(res.status).toBe(200);
    expect(calls.length).toBeLessThanOrEqual(50);
  });

  it('passes through to Render while the Worker has no OpenAI or USDA key', async () => {
    upstream(() => openai({ items: [] }));
    const res = await call(seed(), 'POST', '/api/nutrition/scan', { image: PHOTO }, {}, false);
    expect(await res.json()).toEqual({ from: 'render' });
    expect(calls).toHaveLength(1);
  });
});

it('POST /api/nutrition/scan/label reads a Nutrition Facts panel', async () => {
  upstream(() => openai({ readable: true, product_name: 'Oats', serving_size_g: 40, kcal: 150, protein_g: 5, carbs_g: 27, fat_g: 3, confidence: 0.9 }));
  const res = await call(seed(), 'POST', '/api/nutrition/scan/label', { image: PHOTO });
  expect(res.status).toBe(200);
  expect((await res.json<Scan>()).items[0]).toMatchObject({ food_name: 'Oats', est_weight_g: 40, nutrition_ref: expect.stringMatching(/^web:/) });
});

it('food search and food detail answer from USDA; a bad id is a 400', async () => {
  upstream(() => openai({}));
  expect(await (await call(seed(), 'GET', '/api/nutrition/foods/search?q=quinoa')).json()).toMatchObject({ candidates: [{ fdc_id: 1001, id: 'usda:1001' }] });
  expect(await (await call(seed(), 'GET', '/api/nutrition/foods/usda:1001')).json()).toMatchObject({ fdc_id: 1001, per_100g: { kcal: 130 } });
  expect((await call(seed(), 'GET', '/api/nutrition/foods/nope')).status).toBe(400);
});

describe('POST /api/nutrition/meals/from-scan', () => {
  const key = 'save-0123456789abcdef';
  async function scanned(db: TestDb) {
    upstream(() => openai({ items: [rice('Quinoa cooked')] }));
    return (await (await call(db, 'POST', '/api/nutrition/scan', { image: PHOTO })).json<Scan>()).items;
  }
  const meals = (db: TestDb) => (db.data.nutrition[0]?.meals ?? []) as Record<string, unknown>[];

  it('saves the scan result once; a retry of the same save gets the same receipt', async () => {
    const db = seed(), items = await scanned(db), body = { items, meal: 'Lunch', date: today, idempotency_key: key };
    const res = await call(db, 'POST', '/api/nutrition/meals/from-scan', body);
    expect(res.status).toBe(201);
    const saved = await res.json<{ save_id: string; meal_ids: string[] }>();
    expect(saved).toEqual({ save_id: key, meal_ids: [meals(db)[0].id] });
    expect(meals(db)).toEqual([expect.objectContaining({ name: 'Quinoa cooked', meal: 'Lunch', calories: 260, source: 'Scanned', edited: false, fdcId: 1001, estWeightG: 200, scanGroupId: key, scanSavedAt: expect.any(Date) })]);
    expect(await (await call(db, 'POST', '/api/nutrition/meals/from-scan', body)).json()).toEqual(saved);
    expect(meals(db)).toHaveLength(1);
  });

  it('refuses the same scan under a new save ID, and a save ID reused for other food, and stores nothing', async () => {
    const db = seed(), items = await scanned(db), body = { items, meal: 'Lunch', date: today, idempotency_key: key };
    await call(db, 'POST', '/api/nutrition/meals/from-scan', body);
    const again = await call(db, 'POST', '/api/nutrition/meals/from-scan', { ...body, idempotency_key: 'other-0123456789abcdef' });
    expect([again.status, (await again.json<{ message: string }>()).message]).toEqual([409, 'This scan has already been saved.']);
    const reused = await call(db, 'POST', '/api/nutrition/meals/from-scan', { ...body, meal: 'Dinner' });
    expect([reused.status, (await reused.json<{ message: string }>()).message]).toEqual([409, 'This save ID was already used for a different meal.']);
    expect(meals(db)).toHaveLength(1);
  });

  it('refuses forged evidence and an empty list', async () => {
    const db = seed(), [item] = await scanned(db);
    const forged = await call(db, 'POST', '/api/nutrition/meals/from-scan', { items: [{ ...item, evidence_ref: `${item.evidence_ref}x` }], meal: 'Lunch' });
    expect([forged.status, (await forged.json<{ message: string }>()).message]).toEqual([400, 'The food evidence has expired or is invalid. Scan the meal again.']);
    expect((await call(db, 'POST', '/api/nutrition/meals/from-scan', { items: [], meal: 'Lunch' })).status).toBe(400);
    expect(meals(db)).toHaveLength(0);
  });
});
