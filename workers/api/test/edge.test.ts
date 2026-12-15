// Nest's global request behaviour (spec §0), reproduced once for every moved data route.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ObjectId } from 'bson';
import { SignJWT } from 'jose';
import { Hono } from 'hono';
import { proxyToOrigin } from '../src/proxy';
import { dataRoutes, ok, readBody } from '../src/http/edge';
import { httpError } from '../src/auth/http';
import type { Env } from '../src/env';
import { memoryDb } from './memory-db';

const SECRET = 'edge-test-secret';
const userId = new ObjectId('64b7f0c2a1b2c3d4e5f60718');
const sid = 'a'.repeat(64);
const env = { ORIGIN_URL: 'https://origin.test', MOVED_ROUTES: 'auth-session,demo', JWT_SECRET: SECRET, GOOGLE_WEB_CLIENT_ID: 'c', NODE_ENV: 'production', CORS_ALLOWED_ORIGINS: 'https://app.test' } as Env;

afterEach(() => vi.restoreAllMocks());

function seed() {
  return memoryDb({
    users: [{ _id: userId, email: 'a@b.co', isActive: true, sessionVersion: 0, emailVerified: true, authPolicyVersion: 2 }],
    account_lifecycle: [{ _id: userId, status: 'active', generation: 3, writeVersion: 0 }],
    auth_sessions: [{ _id: sid, userId, sessionVersion: 0, revokedAt: null, expiresAt: new Date(Date.now() + 86_400_000) }],
    audit_logs: [],
  });
}
const token = () => new SignJWT({ sub: String(userId), sessionVersion: 0, sid, tokenVersion: 2 }).setProtectedHeader({ alg: 'HS256' }).setExpirationTime('15m').sign(new TextEncoder().encode(SECRET));

function demo(db = seed()) {
  return dataRoutes('demo', r => {
    r.get('/progress', c => ok(c, { generation: c.var.user.generation, query: Object.fromEntries(new URL(c.req.url).searchParams) }));
    r.put('/settings', async c => ok(c, await readBody(c)));
    r.post('/progress', async c => ok(c, await readBody(c)));
    r.get('/boom', () => { throw httpError(503, 'Nutrition verification is temporarily unavailable.'); });
  }, { db: () => db });
}
const auth = async (extra: Record<string, string> = {}) => ({ authorization: `Bearer ${await token()}`, ...extra });

describe('dataRoutes: Nest global behaviour', () => {
  it("adds Render's security headers and Cache-Control no-store, also on errors", async () => {
    for (const res of [await demo().request('/api/progress', { headers: await auth() }, env), await demo().request('/api/progress', {}, env)]) {
      expect(res.headers.get('x-content-type-options')).toBe('nosniff');
      expect(res.headers.get('x-frame-options')).toBe('DENY');
      expect(res.headers.get('content-security-policy')).toBe("default-src 'none'; frame-ancestors 'none'");
      expect(res.headers.get('referrer-policy')).toBe('no-referrer');
      expect(res.headers.get('permissions-policy')).toBe('camera=(), microphone=(), geolocation=()');
      expect(res.headers.get('cache-control')).toBe('no-store');
      expect(res.headers.get('strict-transport-security')).toBe('max-age=31536000; includeSubDomains');
    }
  });

  it('reuses a valid X-Request-ID as request_id and echoes it', async () => {
    const res = await demo().request('/api/progress', { headers: { 'x-request-id': 'abc-123' } }, env);
    expect(res.status).toBe(401);
    expect(res.headers.get('x-request-id')).toBe('abc-123');
    expect((await res.json<{ request_id: string }>()).request_id).toBe('abc-123');
  });

  it('426 APP_UPDATE_REQUIRED when MIN_APP_VERSION is set and the header is older', async () => {
    const res = await demo().request('/api/progress', { headers: await auth({ 'x-app-version': '1.2.0' }) }, { ...env, MIN_APP_VERSION: '1.9.0' } as Env);
    expect(res.status).toBe(426);
    expect(await res.json()).toMatchObject({ statusCode: 426, code: 'APP_UPDATE_REQUIRED', message: 'Update the app to continue.', minimumVersion: '1.9.0' });
  });

  it('rejects an unknown or repeated query param with INVALID_REQUEST, and any query on PUT', async () => {
    for (const [method, url] of [['GET', '/api/progress?metric=weight&debug=1'], ['GET', '/api/progress?limit=1&limit=2'], ['PUT', '/api/settings?x=1']]) {
      const res = await demo().request(url, { method, headers: await auth({ 'content-type': 'application/json' }), body: method === 'PUT' ? '{}' : undefined }, env);
      expect(res.status).toBe(400);
      expect(await res.json()).toMatchObject({ statusCode: 400, code: 'INVALID_REQUEST', message: 'Unknown or invalid query parameter' });
    }
  });

  it('accepts the allowlisted query params', async () => {
    const res = await demo().request('/api/progress?metric=weight&limit=365&skip=0', { headers: await auth() }, env);
    expect(res.status).toBe(200);
  });

  it('413 over 128 KB and 400 for invalid JSON, before authentication like Express', async () => {
    const big = await demo().request('/api/settings', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ photo: 'x'.repeat(131_072) }) }, env);
    expect(big.status).toBe(413);
    expect(await big.json()).toMatchObject({ statusCode: 413, code: 'HTTP_413', message: 'Request body is too large' });
    const bad = await demo().request('/api/settings', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: '{nope' }, env);
    expect(bad.status).toBe(400);
    expect(await bad.json()).toMatchObject({ code: 'HTTP_400', message: 'Request body is not valid JSON' });
  });

  it('serves /api/v1 too and exposes the lifecycle generation for fenced writes', async () => {
    const res = await demo().request('/api/v1/progress', { headers: await auth() }, env);
    expect(await res.json()).toMatchObject({ generation: 3 });
  });

  it('passes through to Render when the key is not moved', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{"from":"render"}'));
    const res = await demo().request('/api/progress', {}, { ...env, MOVED_ROUTES: 'auth-session' } as Env);
    expect(await res.json()).toEqual({ from: 'render' });
    expect(fetchSpy).toHaveBeenCalledOnce();
  });

  it('masks a thrown 5xx as INTERNAL', async () => {
    const res = await demo().request('/api/boom', { headers: await auth() }, env);
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ statusCode: 503, code: 'INTERNAL', message: 'Internal server error' });
  });

  it('POST answers 201 and writes an audit row naming the route pattern', async () => {
    const db = seed();
    const res = await demo(db).request('/api/progress', { method: 'POST', headers: await auth({ 'content-type': 'application/json' }), body: '{"a":1}' }, env);
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ a: 1 });
    expect(db.data.audit_logs[0]).toMatchObject({ action: 'POST /api/progress', status: 201 });
  });
});

describe('dataRoutes: a group owns only its own method + route pairs', () => {
  it('passes an unported route under the same prefix to Render with its body intact', async () => {
    const seen: Request[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => { const req = new Request(input as RequestInfo, init); seen.push(req); return new Response('{"from":"render"}'); });
    const app = new Hono<{ Bindings: Env }>()
      .route('/', dataRoutes('demo', r => { r.put('/progress/:id', c => ok(c, {})); }, { db: () => seed() }))
      .all('*', c => proxyToOrigin(c.req.raw, c.env));
    const res = await app.request('/api/progress/scan', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"photo":"abc"}' }, env);
    expect(await res.json()).toEqual({ from: 'render' });
    expect(await seen[0].text()).toBe('{"photo":"abc"}');
  });
});
