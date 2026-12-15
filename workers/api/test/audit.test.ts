// Render's securityMiddleware writes an audit_logs row for every non-GET request (PrivacyService.audit); the Worker must too.
import { describe, expect, it } from 'vitest';
import { ObjectId } from 'bson';
import { SignJWT } from 'jose';
import { authRoutes } from '../src/routes/auth';
import type { Env } from '../src/env';
import { memoryDb } from './memory-db';

const SECRET = 'audit-test-secret';
const env = { ORIGIN_URL: 'https://origin.test', MOVED_ROUTES: 'auth-session', JWT_SECRET: SECRET, GOOGLE_WEB_CLIENT_ID: 'c', NODE_ENV: 'production', CORS_ALLOWED_ORIGINS: 'https://app.test' } as Env;
const userId = new ObjectId('64b7f0c2a1b2c3d4e5f60718');
const sid = 'a'.repeat(64);
// Independent WebCrypto HMAC (same as Node's createHmac('sha256', JWT_SECRET).update(v).digest('hex')).
const pseudonym = async (v: string) => { const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']); return [...new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(v)))].map(b => b.toString(16).padStart(2, '0')).join(''); };

function seed() {
  return memoryDb({
    users: [{ _id: userId, email: 'lifter@example.com', isActive: true, sessionVersion: 0, emailVerified: true, authPolicyVersion: 2 }],
    account_lifecycle: [{ _id: userId, status: 'active', writeVersion: 0 }],
    auth_sessions: [{ _id: sid, userId, sessionVersion: 0, revokedAt: null, expiresAt: new Date(Date.now() + 86_400_000) }],
    auth_rate_limits: [], audit_logs: [], sign_in_events: [],
  });
}

describe('audit_logs like Render', () => {
  it('a failed log-in writes Render’s row: no actor, hashed IP, route action, status, retention dates', async () => {
    const db = seed();
    const res = await authRoutes({ db: () => db }).request('/api/auth/session/login', { method: 'POST', body: JSON.stringify({ email: 'nobody@example.com', password: 'wrong-password-1' }), headers: { 'content-type': 'application/json', origin: 'https://app.test', 'cf-connecting-ip': '203.0.113.9', 'x-request-id': 'req-123' } }, env);
    expect(res.status).toBe(401);
    expect(res.headers.get('x-request-id')).toBe('req-123');
    expect(db.data.audit_logs).toHaveLength(1);
    const row = db.data.audit_logs[0];
    expect(row).toMatchObject({ actorId: null, targetId: null, action: 'POST /api/auth/session/login', requestId: 'req-123', status: 401, ipHash: await pseudonym('203.0.113.9'), counts: null, cold: false });
    const at = (row.occurredAt as Date).getTime();
    expect((row.hotUntil as Date).getTime() - at).toBe(90 * 86_400_000);
    const purge = new Date(at); purge.setUTCMonth(purge.getUTCMonth() + 12);
    expect((row.purgeAt as Date).getTime()).toBe(purge.getTime());
  });

  it('a signed-in request records the pseudonymous actor, and the v1 path keeps its own route name', async () => {
    const db = seed();
    const token = await new SignJWT({ sub: String(userId), sessionVersion: 0, sid, tokenVersion: 2 }).setProtectedHeader({ alg: 'HS256' }).setExpirationTime('15m').sign(new TextEncoder().encode(SECRET));
    await authRoutes({ db: () => db }).request('/api/v1/auth/session/device', { method: 'POST', body: '{}', headers: { 'content-type': 'application/json', 'x-pq-device': '1', authorization: `Bearer ${token}`, 'cf-connecting-ip': '203.0.113.9' } }, env);
    const row = db.data.audit_logs[0];
    expect(row.actorId).toBe(`actor:${await pseudonym(String(userId))}`);
    expect(row.action).toBe('POST /api/v1/auth/session/device');
    expect(row.requestId).toMatch(/^[0-9a-f-]{36}$/);
  });
});
