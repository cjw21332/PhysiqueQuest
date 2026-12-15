// Parity with Render's JwtAuthGuard + jwt.strategy (legacy tokens, email verification, initial admin password)
// and its split between session origins and CORS origins.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ObjectId } from 'bson';
import { SignJWT } from 'jose';
import app from '../src/app';
import { authRoutes } from '../src/routes/auth';
import type { Env } from '../src/env';
import { memoryDb } from './memory-db';

const SECRET = 'guard-test-secret';
const env = { ORIGIN_URL: 'https://origin.test', MOVED_ROUTES: 'auth-session', JWT_SECRET: SECRET, GOOGLE_WEB_CLIENT_ID: 'c', NODE_ENV: 'production', CORS_ALLOWED_ORIGINS: 'https://app.test' } as Env;
const userId = new ObjectId('64b7f0c2a1b2c3d4e5f60718');
const sid = 'a'.repeat(64);

afterEach(() => vi.restoreAllMocks());

function seed(user: object = {}) {
  return memoryDb({
    users: [{ _id: userId, email: 'lifter@example.com', isActive: true, sessionVersion: 0, emailVerified: true, authPolicyVersion: 2, ...user }],
    account_lifecycle: [{ _id: userId, status: 'active', writeVersion: 0 }],
    auth_sessions: [{ _id: sid, userId, sessionVersion: 0, revokedAt: null, expiresAt: new Date(Date.now() + 86_400_000) }],
    auth_rate_limits: [], audit_logs: [],
  });
}
const v2 = () => new SignJWT({ sub: String(userId), sessionVersion: 0, sid, tokenVersion: 2 }).setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime('15m').sign(new TextEncoder().encode(SECRET));
const v1 = () => new SignJWT({ sub: String(userId), sessionVersion: 0 }).setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime('15m').sign(new TextEncoder().encode(SECRET));
const device = (token: string) => ({ method: 'POST', body: '{}', headers: { 'content-type': 'application/json', 'x-pq-device': '1', authorization: `Bearer ${token}` } });
const web = (token: string) => ({ method: 'POST', body: '{}', headers: { 'content-type': 'application/json', origin: 'https://app.test', authorization: `Bearer ${token}` } });

describe('session/device like JwtAuthGuard', () => {
  it('a legacy (v1) token gets 403 "Sign in again to link this device", not a sign-out 401', async () => {
    const res = await authRoutes({ db: () => seed() }).request('/api/auth/session/device', device(await v1()), env);
    expect(res.status).toBe(403);
    expect((await res.json<{ message: string }>()).message).toBe('Sign in again to link this device.');
  });

  it('a legacy token while LEGACY_AUTH_ENABLED=false → 426 APP_UPDATE_REQUIRED', async () => {
    const res = await authRoutes({ db: () => seed() }).request('/api/auth/session/device', device(await v1()), { ...env, LEGACY_AUTH_ENABLED: 'false' } as Env);
    expect(res.status).toBe(426);
    expect(await res.json()).toMatchObject({ code: 'APP_UPDATE_REQUIRED', message: 'Update the app and sign in again.' });
  });

  it('an admin who has not changed the initial password gets 403', async () => {
    const res = await authRoutes({ db: () => seed({ role: 'admin', mustChangePassword: true }) }).request('/api/auth/session/device', device(await v2()), env);
    expect(res.status).toBe(403);
    expect((await res.json<{ message: string }>()).message).toBe('Change the initial admin password before continuing.');
  });

  it('an unverified non-legacy user gets 403 EMAIL_VERIFICATION_REQUIRED when verification is enforced', async () => {
    const res = await authRoutes({ db: () => seed({ emailVerified: false }) }).request('/api/auth/session/device', device(await v2()), { ...env, EMAIL_VERIFICATION_ENFORCED: 'true' } as Env);
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ code: 'EMAIL_VERIFICATION_REQUIRED', verificationRequired: true, verificationPath: '/verify-email' });
  });

  it('a legacy-email user is let through even when verification is enforced', async () => {
    const res = await authRoutes({ db: () => seed({ emailVerified: false, authPolicyVersion: 1 }) }).request('/api/auth/session/device', device(await v2()), { ...env, EMAIL_VERIFICATION_ENFORCED: 'true' } as Env);
    expect(res.status).toBe(200);
  });
});

describe('logout like JwtAuthGuard', () => {
  it('a legacy token signs out everywhere (sessionVersion bumped)', async () => {
    const db = seed();
    const res = await authRoutes({ db: () => db }).request('/api/auth/logout', web(await v1()), env);
    expect(res.status).toBe(200);
    expect(db.data.users[0].sessionVersion).toBe(1);
  });

  it('logout is allowed for an admin who still has to change the initial password', async () => {
    const res = await authRoutes({ db: () => seed({ role: 'admin', mustChangePassword: true }) }).request('/api/auth/logout', web(await v2()), env);
    expect(res.status).toBe(200);
  });
});

describe('origins like Render', () => {
  it('the promo and download sites get CORS answers (Render adds both in code, outside the env list)', async () => {
    const res = await app.request('/api/early-access', { method: 'OPTIONS', headers: { origin: 'https://physiquequest-download.vercel.app', 'access-control-request-method': 'POST' } }, env);
    expect(res.status).toBe(204);
    expect(res.headers.get('access-control-allow-origin')).toBe('https://physiquequest-download.vercel.app');
  });

  it('but they may not sign in (session origins are the env list only)', async () => {
    const res = await authRoutes({ db: () => seed() }).request('/api/auth/session/refresh', { method: 'POST', body: '{}', headers: { 'content-type': 'application/json', origin: 'https://physiquequest.vercel.app' } }, env);
    expect(res.status).toBe(403);
  });
});
