// GET /api/activity/state at the edge: the holder does the work; PUT stays on Render.
import { describe, expect, it, vi } from 'vitest';
import { ObjectId } from 'bson';
import { SignJWT } from 'jose';
import { activityRoutes } from '../src/routes/activity';
import type { Env } from '../src/env';
import { memoryDb } from './memory-db';

const SECRET = 'act-secret', userId = new ObjectId('64b7f0c2a1b2c3d4e5f60718'), sid = 'c'.repeat(64);
const env = (moved = 'activity') => ({ ORIGIN_URL: 'https://origin.test', MOVED_ROUTES: moved, JWT_SECRET: SECRET, GOOGLE_WEB_CLIENT_ID: 'c', NODE_ENV: 'production' }) as Env;
const db = memoryDb({
  users: [{ _id: userId, email: 'a@b.co', isActive: true, sessionVersion: 0, emailVerified: true, authPolicyVersion: 2 }],
  account_lifecycle: [{ _id: userId, status: 'active', generation: 7, writeVersion: 0 }],
  auth_sessions: [{ _id: sid, userId, sessionVersion: 0, revokedAt: null, expiresAt: new Date(Date.now() + 86_400_000) }],
});
const token = () => new SignJWT({ sub: String(userId), sessionVersion: 0, sid, tokenVersion: 2 }).setProtectedHeader({ alg: 'HS256' }).setExpirationTime('15m').sign(new TextEncoder().encode(SECRET));
const call = async (method: string, path: string, calls: unknown[][] = [], e = env()) =>
  activityRoutes({ db: () => db, state: () => async (...args: unknown[]) => { calls.push(args); return { state: { timezone: 'UTC' } } as never; } })
    .request(path, { method, headers: { authorization: `Bearer ${await token()}`, 'content-type': 'application/json' }, body: method === 'PUT' ? '{"state":{"timezone":"UTC"}}' : undefined }, e);

describe('GET /api/activity/state', () => {
  it('asks the holder with the caller, the timezone exactly as sent, and the lifecycle generation', async () => {
    const calls: unknown[][] = [];
    const res = await call('GET', '/api/activity/state', calls);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ state: { timezone: 'UTC' } });
    await call('GET', '/api/v1/activity/state?timezone=Asia/Manila', calls);
    await call('GET', '/api/activity/state?timezone=', calls);
    expect(calls).toEqual([[String(userId), undefined, 7], [String(userId), 'Asia/Manila', 7], [String(userId), '', 7]]);
  });

  it('PUT is not owned; key off passes GET through', async () => {
    expect((await call('PUT', '/api/activity/state')).status).toBe(404);
    const seen: string[] = [];
    const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async input => { seen.push((input as Request).url); return new Response('{}'); });
    try { await call('GET', '/api/activity/state?timezone=UTC', [], env('')); } finally { spy.mockRestore(); }
    expect(seen).toEqual(['https://origin.test/api/activity/state?timezone=UTC']);
  });
});
