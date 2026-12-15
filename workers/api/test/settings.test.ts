// /api/settings at the edge (port map §2.2): same bodies and stored documents as Render's SettingsService.
import { describe, expect, it } from 'vitest';
import { ObjectId } from 'bson';
import { SignJWT } from 'jose';
import { settingsRoutes } from '../src/routes/settings';
import type { Env } from '../src/env';
import { memoryDb } from './memory-db';

const SECRET = 'settings-test-secret';
const userId = new ObjectId('64b7f0c2a1b2c3d4e5f60718');
const sid = 'c'.repeat(64);
const env = { ORIGIN_URL: 'https://origin.test', MOVED_ROUTES: 'settings', JWT_SECRET: SECRET, GOOGLE_WEB_CLIENT_ID: 'c', NODE_ENV: 'production' } as Env;

function seed(settings: Record<string, unknown>[] = []) {
  return memoryDb({
    users: [{ _id: userId, email: 'a@b.co', isActive: true, sessionVersion: 0, emailVerified: true, authPolicyVersion: 2 }],
    account_lifecycle: [{ _id: userId, status: 'active', generation: 1, writeVersion: 0 }],
    auth_sessions: [{ _id: sid, userId, sessionVersion: 0, revokedAt: null, expiresAt: new Date(Date.now() + 86_400_000) }],
    audit_logs: [], settings,
  });
}
type TestDb = ReturnType<typeof seed>;
const token = () => new SignJWT({ sub: String(userId), sessionVersion: 0, sid, tokenVersion: 2 }).setProtectedHeader({ alg: 'HS256' }).setExpirationTime('15m').sign(new TextEncoder().encode(SECRET));
async function call(db: TestDb, method: string, body?: unknown) {
  const headers: Record<string, string> = { authorization: `Bearer ${await token()}` };
  if (body !== undefined) headers['content-type'] = 'application/json';
  return settingsRoutes({ db: () => db }).request('/api/settings', { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }, env);
}

describe('/api/settings', () => {
  it('GET with no document → {values:{}}', async () => {
    const res = await call(seed(), 'GET');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ values: {} });
  });

  it('GET returns the document as toJSON, dropping an empty values object (minimize)', async () => {
    const id = new ObjectId();
    const at = new Date('2026-12-01T00:00:00.000Z');
    const res = await call(seed([{ _id: id, userId, values: {}, createdAt: at, updatedAt: at, __v: 0 }]), 'GET');
    expect(await res.json()).toEqual({ _id: String(id), userId: String(userId), createdAt: at.toISOString(), updatedAt: at.toISOString(), __v: 0 });
  });

  it('PUT on a new account upserts $set values.<k> with __v and createdAt, fenced with the token generation', async () => {
    const db = seed();
    const res = await call(db, 'PUT', { values: { threshold: 45, inactivity: true } });
    expect(res.status).toBe(200);
    const row = db.data.settings[0];
    expect(row).toMatchObject({ userId, values: { threshold: 45, inactivity: true }, __v: 0 });
    expect(row.createdAt).toBeInstanceOf(Date);
    expect(row.updatedAt).toBeInstanceOf(Date);
    expect(db.data.account_lifecycle[0].writeVersion).toBe(1);
    expect(await res.json()).toMatchObject({ userId: String(userId), values: { threshold: 45, inactivity: true }, __v: 0 });
  });

  it('PUT on an existing document sets only the sent keys and keeps the others', async () => {
    const db = seed([{ _id: new ObjectId(), userId, values: { alarmVolume: false, threshold: 30 }, createdAt: new Date(), updatedAt: new Date(), __v: 0 }]);
    await call(db, 'PUT', { values: { threshold: 60, nutritionTargets: { calories: 2000, protein: 150, carbs: 200, fats: 70 } } });
    expect(db.data.settings[0].values).toEqual({ alarmVolume: false, threshold: 60, nutritionTargets: { calories: 2000, protein: 150, carbs: 200, fats: 70 } });
  });

  it('PUT {} → 500 INTERNAL, like Render’s TypeError on a missing values object', async () => {
    const res = await call(seed(), 'PUT', {});
    expect(res.status).toBe(500);
    expect(await res.json()).toMatchObject({ statusCode: 500, code: 'INTERNAL', message: 'Internal server error' });
  });

  it('PUT validation messages come from the DTO', async () => {
    const res = await call(seed(), 'PUT', { values: { threshold: 31 } });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ message: ['values.threshold must be one of the following values: 30, 45, 60'], error: 'Bad Request' });
  });

  it('a fence miss → 403 Account data is unavailable.', async () => {
    const db = seed();
    db.fenced = async () => ({ ok: false, reason: 'fence' }); // account deleted/restored between token check and write
    const res = await call(db, 'PUT', { values: { threshold: 45 } });
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ message: 'Account data is unavailable.' });
  });
});
