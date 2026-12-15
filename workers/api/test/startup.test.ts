// The app's startup checks: /ready (SessionBoundary waits on it, 8 s) and GET /api/auth/me. While they passed through,
// a sleeping Render made the app show "Connecting to PhysiqueQuest" even though its data routes were on the Worker.
import { describe, expect, it, vi } from 'vitest';
import { ObjectId } from 'bson';
import { SignJWT } from 'jose';
import { readyRoute } from '../src/app';
import { authRoutes } from '../src/routes/auth';
import type { Env } from '../src/env';
import { memoryDb } from './memory-db';

const SECRET = 'startup-test-secret';
const userId = new ObjectId('64b7f0c2a1b2c3d4e5f60718');
const sid = 'b2'.repeat(32);
const env = { ORIGIN_URL: 'https://origin.test', MOVED_ROUTES: 'auth-session,ready', JWT_SECRET: SECRET, GOOGLE_WEB_CLIENT_ID: 'c', NODE_ENV: 'production', CORS_ALLOWED_ORIGINS: 'https://app.test' } as Env;
const seed = () => memoryDb({
  users: [{ _id: userId, email: 'lifter@example.com', isActive: true, sessionVersion: 0, emailVerified: true, authPolicyVersion: 2, role: 'user' }],
  account_lifecycle: [{ _id: userId, status: 'active', generation: 0, writeVersion: 0 }, { _id: new ObjectId(), status: 'deleting', generation: 2 }, { _id: new ObjectId(), status: 'deleting', generation: 0 }],
  auth_sessions: [{ _id: sid, userId, sessionVersion: 0, revokedAt: null, expiresAt: new Date(Date.now() + 86_400_000) }],
  audit_logs: [], auth_rate_limits: [],
});

describe('GET /ready', () => {
  it("answers at the edge with Render's body: a database check and the lifecycle-rejection count", async () => {
    const res = await readyRoute({ db: () => seed() }).request('/ready', {}, env);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'ready', lifecycleRejections: 1 });
  });
  it("database unreachable → Render's /ready answers instead (the holder may be over its free-tier allowance)", async () => {
    const db = seed();
    db.collection = () => ({ find: async () => { throw new Error('down'); } }) as never;
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{"status":"ready","lifecycleRejections":0}'));
    const res = await readyRoute({ db: () => db }).request('/ready', {}, env);
    expect(spy).toHaveBeenCalledOnce();
    expect(await res.json()).toEqual({ status: 'ready', lifecycleRejections: 0 });
    spy.mockRestore();
  });
  it('passes through to Render when "ready" is not moved', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{"status":"ready","lifecycleRejections":0}'));
    await readyRoute({ db: () => seed() }).request('/ready', {}, { ...env, MOVED_ROUTES: 'auth-session' } as Env);
    expect(spy).toHaveBeenCalledOnce();
    spy.mockRestore();
  });
});

describe('GET /api/auth/me', () => {
  it('returns the six fields Render returns for a valid token', async () => {
    const token = await new SignJWT({ sub: String(userId), sessionVersion: 0, sid, tokenVersion: 2 }).setProtectedHeader({ alg: 'HS256' }).setExpirationTime('15m').sign(new TextEncoder().encode(SECRET));
    const res = await authRoutes({ db: () => seed() }).request('/api/auth/me', { headers: { authorization: `Bearer ${token}` } }, env);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: String(userId), email: 'lifter@example.com', role: 'user', emailVerified: true, legacyEmailAccess: false, mustChangePassword: false });
  });
  it('no token → 401', async () => {
    expect((await authRoutes({ db: () => seed() }).request('/api/auth/me', {}, env)).status).toBe(401);
  });
});
