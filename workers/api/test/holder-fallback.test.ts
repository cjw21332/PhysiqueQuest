// When the holder can't answer (e.g. the Durable Objects free-tier allowance ran out), the Worker hands the request to
// Render instead of failing: any GET, and writes only for the limit error (raised before the holder runs anything).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ObjectId } from 'bson';
import { SignJWT } from 'jose';
import { dataRoutes, ok, readBody } from '../src/http/edge';
import { authRoutes } from '../src/routes/auth';
import { readyRoute } from '../src/app';
import type { Db } from '../src/db';
import type { Env } from '../src/env';
import { memoryDb } from './memory-db';

const SECRET = 'fallback-secret', userId = new ObjectId('64b7f0c2a1b2c3d4e5f60718'), sid = 'a'.repeat(64);
const env = { ORIGIN_URL: 'https://origin.test', MOVED_ROUTES: 'auth-session,demo,ready', JWT_SECRET: SECRET, GOOGLE_WEB_CLIENT_ID: 'c', NODE_ENV: 'production' } as Env;
const LIMIT = 'Exceeded allowed duration in Durable Objects free tier.';
afterEach(() => vi.restoreAllMocks());

const good = () => memoryDb({
  users: [{ _id: userId, email: 'a@b.co', isActive: true, sessionVersion: 0, emailVerified: true, authPolicyVersion: 2 }],
  account_lifecycle: [{ _id: userId, status: 'active', generation: 3, writeVersion: 0 }],
  auth_sessions: [{ _id: sid, userId, sessionVersion: 0, revokedAt: null, expiresAt: new Date(Date.now() + 86_400_000) }],
  audit_logs: [],
});
/** A database whose every call throws `message`, like a holder over its allowance. */
const failing = (message: string): Db => ({
  collection: () => new Proxy({}, { get: () => async () => { throw new Error(message); } }) as never,
  fenced: async () => { throw new Error(message); },
});
const token = () => new SignJWT({ sub: String(userId), sessionVersion: 0, sid, tokenVersion: 2 }).setProtectedHeader({ alg: 'HS256' }).setExpirationTime('15m').sign(new TextEncoder().encode(SECRET));
function render() {
  const seen: { url: string; method: string; body: string }[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async input => {
    const req = input as Request;
    seen.push({ url: req.url, method: req.method, body: req.method === 'GET' ? '' : await req.text() });
    return new Response('{"from":"render"}', { headers: { 'content-type': 'application/json', 'x-request-id': 'render-id' } });
  });
  return seen;
}
/** Auth passes (good db), then the handler's own holder call fails. */
const demo = (message: string) => dataRoutes('demo', r => {
  r.get('/thing', async () => { await failing(message).collection('x').findOne({}); return new Response(); });
  r.put('/thing', async c => { await readBody(c); await failing(message).fenced('x', 1, []); return ok(c, {}); });
}, { db: () => good() });

describe('holder unavailable → Render', () => {
  it('a GET passes through on any holder error, without the edge headers', async () => {
    const seen = render();
    const res = await demo('connection reset').request('/api/thing', { headers: { authorization: `Bearer ${await token()}` } }, env);
    expect(await res.json()).toEqual({ from: 'render' });
    expect(res.headers.get('x-request-id')).toBe('render-id');
    expect(seen.map(s => `${s.method} ${s.url}`)).toEqual(['GET https://origin.test/api/thing']);
  });

  it('a write passes through, body intact, on the free-tier limit error', async () => {
    const seen = render();
    await demo(LIMIT).request('/api/thing', { method: 'PUT', headers: { authorization: `Bearer ${await token()}`, 'content-type': 'application/json' }, body: '{"a":1}' }, env);
    expect(seen).toEqual([{ url: 'https://origin.test/api/thing', method: 'PUT', body: '{"a":1}' }]);
  });

  it('a write that fails any other way stays a 500 and never reaches Render (it may have committed)', async () => {
    const seen = render();
    const res = await demo('write conflict').request('/api/thing', { method: 'PUT', headers: { authorization: `Bearer ${await token()}`, 'content-type': 'application/json' }, body: '{"a":1}' }, env);
    expect(res.status).toBe(500);
    expect(seen).toEqual([]);
  });

  it('the session guard failing on a GET passes through too', async () => {
    const seen = render();
    await dataRoutes('demo', r => { r.get('/thing', c => ok(c, {})); }, { db: () => failing(LIMIT) })
      .request('/api/thing', { headers: { authorization: `Bearer ${await token()}` } }, env);
    expect(seen).toHaveLength(1);
  });

  it('auth: a login during the limit passes through with its body; /ready passes through instead of 503', async () => {
    const seen = render();
    await authRoutes({ db: () => failing(LIMIT) }).request('/api/auth/session/login', { method: 'POST', headers: { 'content-type': 'application/json', 'x-pq-client': 'web' }, body: '{"email":"a@b.co","password":"pw"}' }, env);
    const res = await readyRoute({ db: () => failing(LIMIT) }).request('/ready', {}, env);
    expect(await res.json()).toEqual({ from: 'render' });
    expect(seen.map(s => `${s.method} ${new URL(s.url).pathname} ${s.body}`)).toEqual(['POST /api/auth/session/login {"email":"a@b.co","password":"pw"}', 'GET /ready ']);
  });
});
