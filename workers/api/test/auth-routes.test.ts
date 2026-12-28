import { afterEach, describe, expect, it, vi } from 'vitest';
import { ObjectId } from 'bson';
import { SignJWT, exportJWK, generateKeyPair, createLocalJWKSet, decodeJwt } from 'jose';
import { authRoutes } from '../src/routes/auth';
import { sha256Hex } from '../src/auth/tokens';
import type { Env } from '../src/env';
import { memoryDb } from './memory-db';
import { NODE } from './fixtures/node-crypto';

const SECRET = 'route-test-secret';
const env = { ORIGIN_URL: 'https://origin.test', MOVED_ROUTES: 'auth-session', JWT_SECRET: SECRET, GOOGLE_WEB_CLIENT_ID: 'client-123', NODE_ENV: 'production', CORS_ALLOWED_ORIGINS: 'https://app.test' } as Env;
const userId = new ObjectId('64b7f0c2a1b2c3d4e5f60718');
const adminId = new ObjectId('64b7f0c2a1b2c3d4e5f60719');

afterEach(() => vi.restoreAllMocks());

function seed(user: object = {}) {
  return memoryDb({
    users: [
      { _id: userId, email: 'lifter@example.com', name: 'Lifter', passwordHash: NODE.bcrypt10, isActive: true, sessionVersion: 0, failedLoginAttempts: 0, lockoutUntil: null, emailVerified: true, authPolicyVersion: 2, ...user },
      { _id: adminId, email: 'admin@example.com', name: 'Admin', passwordHash: NODE.bcrypt12, isActive: true, sessionVersion: 0, role: 'admin', mustChangePassword: true, emailVerified: true, authPolicyVersion: 2 },
    ],
    account_lifecycle: [{ _id: userId, status: 'active', writeVersion: 0 }, { _id: adminId, status: 'active', writeVersion: 0 }],
    auth_sessions: [], sign_in_events: [], auth_rate_limits: [],
  });
}

const json = (body: unknown, headers: Record<string, string> = {}) => ({ method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', origin: 'https://app.test', 'cf-connecting-ip': '203.0.113.9', ...headers } });
const device = (body: unknown, headers: Record<string, string> = {}) => ({ method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', 'x-pq-device': '1', 'cf-connecting-ip': '203.0.113.9', ...headers } });

async function login(db = seed(), email = 'lifter@example.com', password = 'Passw0rd!') {
  return authRoutes({ db: () => db }).request('/api/auth/session/login', json({ email, password }), env);
}

describe('POST /api/auth/session/login', () => {
  it('returns the same shape as Render and sets the pq_refresh cookie', async () => {
    const res = await login();
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const body = await res.json<Record<string, any>>();
    expect(Object.keys(body).sort()).toEqual(['access_token', 'expires_in', 'user']);
    expect(body.expires_in).toBe(900);
    expect(body.user).toEqual({ id: String(userId), email: 'lifter@example.com', name: 'Lifter', emailVerified: true, legacyEmailAccess: false });
    const claims = decodeJwt(body.access_token);
    expect(claims).toMatchObject({ sub: String(userId), sessionVersion: 0, tokenVersion: 2 });
    expect((claims.exp as number) - (claims.iat as number)).toBe(900);
    const cookie = res.headers.getSetCookie()[0];
    expect(cookie).toMatch(/^pq_refresh=[a-f0-9]{64}\.[a-f0-9]{64}; Max-Age=2592000; Path=\/api; Expires=.+; HttpOnly; Secure; SameSite=Lax$/);
  });

  it('stores the session row the backend expects', async () => {
    const db = seed();
    const res = await login(db);
    const token = res.headers.getSetCookie()[0].split(';')[0].split('=')[1];
    const row = db.data.auth_sessions[0];
    expect(row._id).toBe(token.slice(0, 64));
    expect(String(row.userId)).toBe(String(userId));
    expect(row.tokenHash).toBe(await sha256Hex(token));
    expect(row.usedHashes).toEqual([]);
    expect(row.revokedAt).toBeNull();
    expect(db.data.account_lifecycle[0].writeVersion).toBeGreaterThan(0);
    expect(db.data.sign_in_events).toHaveLength(1);
  });

  it('keeps the bcrypt hash so Render can still check this password', async () => {
    const db = seed();
    await login(db);
    expect(db.data.users[0].passwordHash).toBe(NODE.bcrypt10);
  });

  it('admin with a cost-12 hash logs in; role and mustChangePassword unchanged', async () => {
    const db = seed();
    const res = await login(db, 'admin@example.com', 'Adm1nPass');
    expect(res.status).toBe(200);
    expect(db.data.users[1]).toMatchObject({ role: 'admin', mustChangePassword: true, passwordHash: NODE.bcrypt12 });
  });

  it('wrong password → 401 with Render’s message and counts the failure', async () => {
    const db = seed();
    const res = await login(db, 'lifter@example.com', 'nope');
    expect(res.status).toBe(401);
    // Same envelope as backend SafeExceptionFilter: code + request_id around the Nest body.
    expect(await res.json()).toEqual({ statusCode: 401, code: 'HTTP_401', message: 'Invalid email or password', error: 'Unauthorized', request_id: expect.stringMatching(/^[0-9a-f-]{36}$/) });
    expect(db.data.users[0].failedLoginAttempts).toBe(1);
  });

  it('fifth wrong password pauses sign-in with 429', async () => {
    const db = seed({ failedLoginAttempts: 4 });
    const res = await login(db, 'lifter@example.com', 'nope');
    expect(res.status).toBe(429);
    expect(await res.json()).toMatchObject({ statusCode: 429, message: 'Sign-in is paused for 15 minutes after too many failed attempts.' });
    expect(db.data.users[0].lockoutUntil).toBeInstanceOf(Date);
  });

  it('a disabled early-access account gets the paused message', async () => {
    const res = await login(seed({ isActive: false, deactivatedReason: 'early-access-revoked' }));
    expect(res.status).toBe(401);
    expect((await res.json<{ message: string }>()).message).toMatch(/early access has been paused/);
  });

  it('unknown email → 401 Invalid email or password', async () => {
    expect((await login(seed(), 'nobody@example.com')).status).toBe(401);
  });

  it('rejects a disallowed Origin with 403 and non-JSON with 415', async () => {
    const app = authRoutes({ db: () => seed() });
    expect((await app.request('/api/auth/session/login', json({ email: 'lifter@example.com', password: 'x' }, { origin: 'https://evil.test' }), env)).status).toBe(403);
    expect((await app.request('/api/auth/session/login', { method: 'POST', body: '{}', headers: { 'content-type': 'text/plain' } }, env)).status).toBe(415);
  });

  it('lets a class on one Wi-Fi sign in together, and still stops the 151st request in a minute', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-10T02:00:05Z') });
    try {
      const db = seed(), app = authRoutes({ db: () => db }), statuses: number[] = [];
      for (let i = 0; i < 151; i++) statuses.push((await app.request('/api/auth/session/login', json({ email: `nobody${i}@example.com`, password: 'nope' }, { 'cf-connecting-ip': '198.51.100.7' }), env)).status);
      expect(statuses.slice(0, 150)).not.toContain(429);
      expect(statuses[150]).toBe(429);
    } finally { vi.useRealTimers(); }
  }, 30_000);

  it('the 11th attempt for one email within a minute → 429 Too many attempts', async () => {
    const db = seed();
    const app = authRoutes({ db: () => db });
    // Unknown email, so the per-account lockout can't be what answers 429.
    let last!: Response;
    for (let i = 0; i < 11; i++) last = await app.request('/api/auth/session/login', json({ email: 'nobody@example.com', password: 'nope' }, { 'cf-connecting-ip': `198.51.100.${i}` }), env);
    expect(last.status).toBe(429);
    expect(last.headers.get('retry-after')).toBe('60');
    expect(await last.json()).toEqual({ statusCode: 429, code: 'HTTP_429', message: 'Too many attempts. Try again later.', request_id: expect.any(String) });
  });

  it('passes through to Render when auth-session is not in MOVED_ROUTES', async () => {
    const seen: string[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async input => { seen.push(new Request(input).url); return Response.json({ from: 'render' }); });
    const res = await authRoutes({ db: () => seed() }).request('/api/auth/session/login', json({ email: 'a@b.co', password: 'x' }), { ...env, MOVED_ROUTES: '' });
    expect(await res.json()).toEqual({ from: 'render' });
    expect(seen).toEqual(['https://origin.test/api/auth/session/login']);
  });
});

describe('device sessions (native app shell)', () => {
  async function signedIn(db = seed()) {
    const body = await (await login(db)).json<{ access_token: string }>();
    return body.access_token;
  }

  it('links a device and refreshes it; a resent refresh gets the same answer', async () => {
    const db = seed();
    const app = authRoutes({ db: () => db });
    const access = await signedIn(db);
    const link = await app.request('/api/auth/session/device', device({}, { authorization: `Bearer ${access}` }), env);
    expect(link.status).toBe(200);
    const { device_token, user_id } = await link.json<{ device_token: string; user_id: string }>();
    expect(user_id).toBe(String(userId));
    const first = await app.request('/api/auth/session/device/refresh', device({ token: device_token }), env);
    expect(first.status).toBe(200);
    const a = await first.json<{ device_token: string; access_token: string; user: { id: string } }>();
    expect(a.device_token).not.toBe(device_token);
    expect(a.user.id).toBe(String(userId));
    const resent = await app.request('/api/auth/session/device/refresh', device({ token: device_token }), env);
    expect((await resent.json<{ device_token: string }>()).device_token).toBe(a.device_token);
  });

  it('reusing a consumed token after the grace window revokes the session', async () => {
    const db = seed();
    const app = authRoutes({ db: () => db });
    const access = await signedIn(db);
    const { device_token } = await (await app.request('/api/auth/session/device', device({}, { authorization: `Bearer ${access}` }), env)).json<{ device_token: string }>();
    const { device_token: next } = await (await app.request('/api/auth/session/device/refresh', device({ token: device_token }), env)).json<{ device_token: string }>();
    await app.request('/api/auth/session/device/refresh', device({ token: next }), env);
    const row = db.data.auth_sessions.find(s => s._id === device_token.slice(0, 64))!;
    row.lastUsedAt = new Date(Date.now() - 60_000);
    const replay = await app.request('/api/auth/session/device/refresh', device({ token: device_token }), env);
    expect(replay.status).toBe(401);
    expect(row.revokedAt).toBeInstanceOf(Date);
  });

  it('refuses to renew for an account being deleted (403), and for an inactive, missing or signed-out-everywhere user (401)', async () => {
    const attempt = async (change: (db: ReturnType<typeof seed>) => void) => {
      const db = seed(), app = authRoutes({ db: () => db }), access = await signedIn(db);
      const { device_token } = await (await app.request('/api/auth/session/device', device({}, { authorization: `Bearer ${access}` }), env)).json<{ device_token: string }>();
      change(db);
      return (await app.request('/api/auth/session/device/refresh', device({ token: device_token }), env)).status;
    };
    expect(await attempt(() => {})).toBe(200);
    expect(await attempt(db => { db.data.account_lifecycle[0].status = 'deleting'; })).toBe(403);
    expect(await attempt(db => { db.data.account_lifecycle.shift(); })).toBe(403);
    expect(await attempt(db => { db.data.users[0].isActive = false; })).toBe(401);
    expect(await attempt(db => { db.data.users.shift(); })).toBe(401);
    expect(await attempt(db => { db.data.users[0].sessionVersion = 1; })).toBe(401);
  });

  it('refuses device routes from a browser (Origin present)', async () => {
    const res = await authRoutes({ db: () => seed() }).request('/api/auth/session/device/refresh', device({ token: 'x' }, { origin: 'https://app.test' }), env);
    expect(res.status).toBe(403);
  });

  it('device logout always succeeds and revokes a live token', async () => {
    const db = seed();
    const app = authRoutes({ db: () => db });
    const access = await signedIn(db);
    const { device_token } = await (await app.request('/api/auth/session/device', device({}, { authorization: `Bearer ${access}` }), env)).json<{ device_token: string }>();
    const res = await app.request('/api/auth/session/device/logout', device({ token: device_token }), env);
    expect(await res.json()).toEqual({ loggedOut: true });
    expect(db.data.auth_sessions.find(s => s._id === device_token.slice(0, 64))!.revokedAt).toBeInstanceOf(Date);
  });
});

describe('cookie refresh and logout', () => {
  it('refresh rotates the cookie; logout revokes the session and clears it', async () => {
    const db = seed();
    const app = authRoutes({ db: () => db });
    const res = await login(db);
    const { access_token } = await res.json<{ access_token: string }>();
    const cookie = res.headers.getSetCookie()[0].split(';')[0];
    const refreshed = await app.request('/api/auth/session/refresh', json({}, { cookie }), env);
    expect(refreshed.status).toBe(200);
    expect(refreshed.headers.getSetCookie()[0].split(';')[0]).not.toBe(cookie);
    const out = await app.request('/api/auth/logout', json({}, { authorization: `Bearer ${access_token}` }), env);
    expect(await out.json()).toEqual({ loggedOut: true });
    expect(out.headers.getSetCookie()[0]).toMatch(/^pq_refresh=; .*Expires=Thu, 01 Jan 1970 00:00:00 GMT/);
    expect(db.data.auth_sessions[0].revokedAt).toBeInstanceOf(Date);
  });

  it('a bad refresh cookie → 401 and clears the cookie', async () => {
    const res = await authRoutes({ db: () => seed() }).request('/api/auth/session/refresh', json({}, { cookie: 'pq_refresh=bad' }), env);
    expect(res.status).toBe(401);
    expect(res.headers.getSetCookie()[0]).toMatch(/^pq_refresh=;/);
  });
});

describe('POST /api/auth/session/google/login', () => {
  async function googleSetup() {
    const { publicKey, privateKey } = await generateKeyPair('RS256');
    const jwk = { ...(await exportJWK(publicKey)), kid: 'k1', alg: 'RS256' };
    const keys = createLocalJWKSet({ keys: [jwk] });
    const sign = (claims: Record<string, unknown>) => new SignJWT({ email_verified: true, ...claims })
      .setProtectedHeader({ alg: 'RS256', kid: 'k1' }).setIssuer('https://accounts.google.com').setAudience('client-123')
      .setIssuedAt().setExpirationTime('5m').sign(privateKey);
    return { keys, sign };
  }

  it('signs in an existing user by email and binds the Google uid', async () => {
    const { keys, sign } = await googleSetup();
    const db = seed();
    const res = await authRoutes({ db: () => db, googleKeys: keys }).request('/api/auth/session/google/login', json({ idToken: await sign({ sub: 'g-1', email: 'Lifter@Example.com', name: 'L' }) }), env);
    expect(res.status).toBe(200);
    expect(db.data.users[0].googleUid).toBe('g-1');
    expect(res.headers.getSetCookie()[0]).toMatch(/^pq_refresh=/);
  });

  it('unknown Google account → 404 with Render’s code and message', async () => {
    const { keys, sign } = await googleSetup();
    const res = await authRoutes({ db: () => seed(), googleKeys: keys }).request('/api/auth/session/google/login', json({ idToken: await sign({ sub: 'g-2', email: 'new@example.com' }) }), env);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ statusCode: 404, code: 'GOOGLE_REGISTRATION_REQUIRED', message: 'This Google account is not registered. Go to Register and choose Register with Google.', request_id: expect.any(String) });
  });

  it('rejects an unverified Google email or a different bound identity', async () => {
    const { keys, sign } = await googleSetup();
    const app = authRoutes({ db: () => seed({ googleUid: 'g-other' }), googleKeys: keys });
    expect((await app.request('/api/auth/session/google/login', json({ idToken: await sign({ sub: 'g-1', email: 'lifter@example.com', email_verified: false }) }), env)).status).toBe(401);
    const res = await app.request('/api/auth/session/google/login', json({ idToken: await sign({ sub: 'g-1', email: 'lifter@example.com' }) }), env);
    expect(res.status).toBe(401);
    expect((await res.json<{ message: string }>()).message).toBe('This account is connected to a different Google identity.');
  });
});
