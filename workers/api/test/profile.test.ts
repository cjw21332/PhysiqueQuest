// /api/profile at the edge (port map §2.1): same statuses, bodies and stored documents as Render's ProfileService.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Hono } from 'hono';
import { ObjectId } from 'bson';
import { SignJWT } from 'jose';
import app from '../src/app';
import { profileRoutes } from '../src/routes/profile';
import { dataRoutes, ok } from '../src/http/edge';
import { proxyToOrigin } from '../src/proxy';
import type { Env } from '../src/env';
import { memoryDb } from './memory-db';

const SECRET = 'profile-test-secret';
const KEY = btoa(String.fromCharCode(...new Uint8Array(32).fill(7)));
const userId = new ObjectId('64b7f0c2a1b2c3d4e5f60718');
const sid = 'b'.repeat(64);
const env = { ORIGIN_URL: 'https://origin.test', MOVED_ROUTES: 'auth-session,profile', JWT_SECRET: SECRET, GOOGLE_WEB_CLIENT_ID: 'c', NODE_ENV: 'production', HEALTH_DATA_ENCRYPTION_KEY: KEY } as Env;

afterEach(() => vi.restoreAllMocks());

const VALID = {
  name: 'Sam', age: '30', height: '175', heightUnit: 'cm', weight: '70', weightUnit: 'kg', gender: 'Male', activity: 'Moderate',
  goal: 'Build muscle', equipment: ['Dumbbells'], days: ['Mon'], duration: '45 min', conditions: ['Asthma'], contactName: 'Kim', contactPhone: '555-0100',
};

function seed() {
  return memoryDb({
    users: [{ _id: userId, email: 'a@b.co', isActive: true, sessionVersion: 0, emailVerified: true, authPolicyVersion: 2 }],
    account_lifecycle: [{ _id: userId, status: 'active', generation: 2, writeVersion: 0 }],
    auth_sessions: [{ _id: sid, userId, sessionVersion: 0, revokedAt: null, expiresAt: new Date(Date.now() + 86_400_000) }],
    audit_logs: [], profiles: [],
  });
}
type TestDb = ReturnType<typeof seed>;
const token = () => new SignJWT({ sub: String(userId), sessionVersion: 0, sid, tokenVersion: 2 }).setProtectedHeader({ alg: 'HS256' }).setExpirationTime('15m').sign(new TextEncoder().encode(SECRET));
async function call(db: TestDb, method: string, path: string, body?: unknown, raw?: string) {
  const headers: Record<string, string> = { authorization: `Bearer ${await token()}` };
  if (body !== undefined || raw !== undefined) headers['content-type'] = 'application/json';
  return profileRoutes({ db: () => db }).request(path, { method, headers, body: raw ?? (body === undefined ? undefined : JSON.stringify(body)) }, env);
}
async function created(db = seed()) {
  const res = await call(db, 'POST', '/api/profile', VALID);
  expect(res.status).toBe(201);
  return db;
}
const stored = (db: TestDb) => db.data.profiles[0] as Record<string, unknown>;

describe('mounting data-route groups in the app', () => {
  it('leaves other /api routes untouched while profile is moved: body, status and Render headers pass through', async () => {
    const seen: Request[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const req = new Request(input as RequestInfo, init); seen.push(req);
      return Response.json({ ok: true }, { status: 201, headers: { 'x-request-id': 'render-id' } });
    });
    const res = await app.request('/api/workouts', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"a":1}' }, env);
    expect(res.status).toBe(201);
    expect(res.headers.get('x-request-id')).toBe('render-id');
    expect(await seen[0].text()).toBe('{"a":1}');
    expect((await app.request('/api/exercises?q=x', {}, env)).status).toBe(201);
    // A case variant of a moved route goes to Render whole (Express matches it case-insensitively).
    const variant = await app.request('/API/Profile/', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: '{"name":"Z"}' }, env);
    expect(variant.headers.get('x-request-id')).toBe('render-id');
    expect(await seen.at(-1)!.text()).toBe('{"name":"Z"}');
    const big = 'x'.repeat(200 * 1024);
    expect((await app.request('/api/nutrition/scan', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ big }) }, env)).status).toBe(201);
  });

  it('a second group is answered when only it is moved', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json({ from: 'render' }));
    const db = seed();
    const first = dataRoutes('first', r => { r.get('/first', c => ok(c, { from: 'first' })); }, { db: () => db });
    const second = dataRoutes('second', r => { r.get('/second', c => ok(c, { from: 'second' })); }, { db: () => db });
    const both = new Hono<{ Bindings: Env }>().route('/', first).route('/', second).all('*', c => proxyToOrigin(c.req.raw, c.env));
    const res = await both.request('/api/second', { headers: { authorization: `Bearer ${await token()}` } }, { ...env, MOVED_ROUTES: 'second' });
    expect(await res.json()).toEqual({ from: 'second' });
  });
});

describe('/api/profile', () => {
  it('POST 201 stores userId as ObjectId, health fields encrypted, and answers the decrypted hydrated doc', async () => {
    const db = seed();
    const res = await call(db, 'POST', '/api/profile', { ...VALID, injuries: ['knee'], healthConsentAt: '2026-12-01T00:00:00.000Z' });
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ name: 'Sam', userId: userId.toHexString(), conditions: ['Asthma'], injuries: ['knee'], photo: '', healthRisks: [], healthNotes: '', __v: 0, healthConsentAt: '2026-12-01T00:00:00.000Z' });
    const row = stored(db);
    expect(row.userId).toBeInstanceOf(ObjectId);
    expect(row.healthConsentAt).toBeInstanceOf(Date);
    expect((row.conditions as string[])[0]).toMatch(/^pqenc:v1:/);
    expect(row.contactName).toMatch(/^pqenc:v1:/);
    expect(row.name).toBe('Sam');
  });

  it('POST 409 when a profile exists', async () => {
    const res = await call(await created(), 'POST', '/api/profile', VALID);
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ message: 'Profile already exists for this user', error: 'Conflict' });
  });

  it('POST injuries without consent → 400', async () => {
    const res = await call(seed(), 'POST', '/api/profile', { ...VALID, healthRisks: ['heart'] });
    expect(await res.json()).toMatchObject({ statusCode: 400, message: 'Consent is required to store injuries or health risks.' });
  });

  it('measurement messages', async () => {
    const cases: [Record<string, unknown>, string][] = [
      [{ age: '12' }, 'Age must be between 13 and 100.'],
      [{ weight: '400' }, 'Weight must be between 25 and 350 kg (or the equivalent in lbs).'],
      [{ heightUnit: 'ft & in.', height: '9', heightInches: '0' }, 'Height in ft & in. must have 2–8 feet and 0–11.9 inches.'],
      [{ height: '300' }, 'Height must be between 80 and 250 cm (or the equivalent in ft & in.).'],
      [{ chest: '100' }, 'A unit is required for chest.'],
      [{ arms: '160', armsUnit: 'cm' }, 'arms must be greater than 0 and no more than 150 cm (or the equivalent in inches).'],
      [{ targetWeight: '10' }, 'Target weight must be between 25 and 350 kg (or the equivalent in lbs).'],
    ];
    for (const [patch, message] of cases) {
      const res = await call(seed(), 'POST', '/api/profile', { ...VALID, ...patch });
      expect(await res.json(), message).toMatchObject({ statusCode: 400, message });
    }
  });

  it('GET returns the hydrated decrypted doc; 404 Profile not found', async () => {
    const missing = await call(seed(), 'GET', '/api/profile');
    expect(missing.status).toBe(404);
    expect(await missing.json()).toMatchObject({ message: 'Profile not found', error: 'Not Found', statusCode: 404 });
    const db = await created();
    delete stored(db).photo; // an old row without the default
    const res = await call(db, 'GET', '/api/v1/profile');
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ name: 'Sam', conditions: ['Asthma'], contactName: 'Kim', photo: '' });
  });

  it('PUT patches only sent fields, encrypts health fields, and null healthConsentAt clears injuries and healthRisks', async () => {
    const db = await created();
    let res = await call(db, 'PUT', '/api/profile', { name: 'Sami', healthNotes: 'note', restSeconds: 90 });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ name: 'Sami', healthNotes: 'note', restSeconds: 90, goal: 'Build muscle' });
    expect(stored(db).healthNotes).toMatch(/^pqenc:v1:/);
    expect(stored(db).updatedAt).toBeInstanceOf(Date);
    await call(db, 'PUT', '/api/profile', { injuries: ['knee'], healthConsentAt: '2026-12-02T00:00:00.000Z' });
    expect(stored(db).healthConsentAt).toBeInstanceOf(Date);
    res = await call(db, 'PUT', '/api/profile', { healthConsentAt: null });
    expect(await res.json()).toMatchObject({ injuries: [], healthRisks: [], healthConsentAt: null });
  });

  it('PUT storing health without consent → 400; with stored consent the filter pins it (concurrent withdrawal → 404)', async () => {
    const db = await created();
    expect(await (await call(db, 'PUT', '/api/profile', { injuries: ['knee'] })).json()).toMatchObject({ statusCode: 400, message: 'Consent is required to store injuries or health risks.' });
    await call(db, 'PUT', '/api/profile', { healthConsentAt: '2026-12-02T00:00:00.000Z' });
    const spy = vi.spyOn(db, 'fenced');
    expect((await call(db, 'PUT', '/api/profile', { injuries: ['knee'] })).status).toBe(200);
    const op = spy.mock.calls.at(-1)![2][0] as { filter: Record<string, unknown> };
    expect(op.filter.healthConsentAt).toBeInstanceOf(Date);
    // Consent withdrawn between this request's read and its write: the write's consent filter no longer matches.
    const read = db.collection.bind(db);
    vi.spyOn(db, 'collection').mockImplementation(name => {
      const coll = read(name);
      return name !== 'profiles' ? coll : { ...coll, findOne: async (...a) => { const d = await coll.findOne(...a); stored(db).healthConsentAt = new Date('2027-01-01T00:00:00.000Z'); return d; } };
    });
    expect((await call(db, 'PUT', '/api/profile', { injuries: ['hip'] })).status).toBe(404);
  });

  it('PUT null on a required field → 500 INTERNAL; validation runs on the merged profile; 404 with no profile', async () => {
    const db = await created();
    const res = await call(db, 'PUT', '/api/profile', { name: null });
    expect(res.status).toBe(500);
    expect(await res.json()).toMatchObject({ code: 'INTERNAL', message: 'Internal server error' });
    expect(await (await call(db, 'PUT', '/api/profile', { weightUnit: 'lbs', weight: '40' })).json()).toMatchObject({ message: 'Weight must be between 25 and 350 kg (or the equivalent in lbs).' });
    expect((await call(seed(), 'PUT', '/api/profile', { name: 'x' })).status).toBe(404);
  });

  it('PUT /photo checks JPEG magic and caps the body at 128 KB; DELETE /photo sets an empty photo', async () => {
    const db = await created();
    const png = `data:image/jpeg;base64,${btoa('\x89PNG\r\n')}`;
    expect(await (await call(db, 'PUT', '/api/profile/photo', { photo: png })).json()).toMatchObject({ statusCode: 400, message: 'Please choose a valid image.' });
    const jpeg = `data:image/jpeg;base64,${btoa('\xff\xd8\xff\xe0abc')}`;
    expect(await (await call(db, 'PUT', '/api/profile/photo', { photo: jpeg })).json()).toMatchObject({ photo: jpeg });
    const huge = await call(db, 'PUT', '/api/profile/photo', undefined, JSON.stringify({ photo: `data:image/jpeg;base64,${'A'.repeat(130 * 1024)}` }));
    expect(huge.status).toBe(413);
    const cleared = await call(db, 'DELETE', '/api/profile/photo');
    expect(cleared.status).toBe(200);
    expect(await cleared.json()).toMatchObject({ photo: '' });
  });

  it('DELETE /profile → 200 empty; 404 when none', async () => {
    const db = await created();
    const res = await call(db, 'DELETE', '/api/profile');
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('');
    expect(db.data.profiles).toHaveLength(0);
    expect((await call(db, 'DELETE', '/api/profile')).status).toBe(404);
  });

  it('every write is fenced with the request generation; a fence miss → 403', async () => {
    const db = seed();
    const spy = vi.spyOn(db, 'fenced');
    await call(db, 'POST', '/api/profile', VALID);
    await call(db, 'PUT', '/api/profile', { name: 'Z' });
    await call(db, 'DELETE', '/api/profile/photo');
    await call(db, 'DELETE', '/api/profile');
    expect(spy.mock.calls.map(c => c[1])).toEqual([2, 2, 2, 2]);
    const closed = await created();
    const real = closed.fenced.bind(closed);
    vi.spyOn(closed, 'fenced').mockImplementation(async (u, _g, ops) => real(u, 99, ops));
    expect(await (await call(closed, 'PUT', '/api/profile', { name: 'Z' })).json()).toMatchObject({ statusCode: 403, message: 'Account data is unavailable.' });
  });

  it('rejects unknown keys like forbidNonWhitelisted', async () => {
    const res = await call(seed(), 'POST', '/api/profile', { ...VALID, x: 1 });
    expect(await res.json()).toMatchObject({ statusCode: 400, message: ['property x should not exist'] });
  });
});

describe('optional emergency contact', () => {
  it('creates a profile without a contact and lets a user clear one later', async () => {
    const db = seed();
    const { contactName: _name, contactPhone: _phone, ...noContact } = VALID;
    expect((await call(db, 'POST', '/api/profile', noContact)).status).toBe(201);
    expect((await call(db, 'PUT', '/api/profile', { contactName: 'Kim', contactPhone: '555-0100' })).status).toBe(200);
    expect((await call(db, 'PUT', '/api/profile', { contactName: null, contactPhone: null })).status).toBe(200);
  });
});
