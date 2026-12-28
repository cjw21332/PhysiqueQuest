import { describe, expect, it } from 'vitest';
import { Hono } from 'hono';
import { ObjectId } from 'bson';
import { requireUser, verifyAccess } from '../src/auth/jwt';
import type { Env } from '../src/env';
import { memoryDb } from './memory-db';
import { NEST_SECRET, NEST_TOKENS } from './fixtures/nest-tokens';

const env = { ORIGIN_URL: 'https://origin.test', MOVED_ROUTES: '', JWT_SECRET: NEST_SECRET, GOOGLE_WEB_CLIENT_ID: 'client' } as Env;
const userId = new ObjectId('64b7f0c2a1b2c3d4e5f60718');
const sid = 'a'.repeat(64);

function seed(overrides: { session?: object; user?: object; lifecycle?: object | null } = {}) {
  return memoryDb({
    users: [{ _id: userId, isActive: true, sessionVersion: 3, email: 'a@b.co', ...overrides.user }],
    auth_sessions: [{ _id: sid, userId, sessionVersion: 3, revokedAt: null, expiresAt: new Date(Date.now() + 86_400_000), ...overrides.session }],
    account_lifecycle: overrides.lifecycle === null ? [] : [{ _id: userId, status: 'active', generation: 0, ...overrides.lifecycle }],
  });
}

describe('verifyAccess', () => {
  it('accepts a token signed by Nest', async () => {
    expect(await verifyAccess(NEST_TOKENS.valid, env, seed())).toMatchObject({ userId: String(userId), tokenVersion: 2, sid, sessionVersion: 3, role: 'user', mustChangePassword: false });
  });
  it('accepts a legacy (v1) token like jwt.strategy while legacy auth is on (no session row check)', async () => {
    expect(await verifyAccess(NEST_TOKENS.legacy, env, seed({ session: { revokedAt: new Date() } }))).toMatchObject({ userId: String(userId), tokenVersion: 1, sessionVersion: 3 });
  });
  it('rejects expired', async () => {
    expect(await verifyAccess(NEST_TOKENS.expired, env, seed())).toBeNull();
  });
  it('rejects wrong secret', async () => {
    expect(await verifyAccess(NEST_TOKENS.valid, { ...env, JWT_SECRET: 'other' }, seed())).toBeNull();
  });
  it('rejects a revoked session', async () => {
    expect(await verifyAccess(NEST_TOKENS.valid, env, seed({ session: { revokedAt: new Date() } }))).toBeNull();
  });
  it('rejects an expired session row', async () => {
    expect(await verifyAccess(NEST_TOKENS.valid, env, seed({ session: { expiresAt: new Date(Date.now() - 1000) } }))).toBeNull();
  });
  it('rejects when the user signed out everywhere (sessionVersion bumped)', async () => {
    expect(await verifyAccess(NEST_TOKENS.valid, env, seed({ user: { sessionVersion: 4 } }))).toBeNull();
  });
  it('asks the database once', async () => {
    const db = seed(), real = db.collection.bind(db), asked: string[] = [];
    db.collection = name => { asked.push(name); return real(name); };
    await verifyAccess(NEST_TOKENS.valid, env, db);
    expect(asked).toEqual(['users']);
  });
  it('rejects a missing session row, one of someone else, and a missing user or account', async () => {
    expect(await verifyAccess(NEST_TOKENS.valid, env, seed({ session: { _id: 'b'.repeat(64) } }))).toBeNull();
    expect(await verifyAccess(NEST_TOKENS.valid, env, seed({ session: { userId: new ObjectId() } }))).toBeNull();
    expect(await verifyAccess(NEST_TOKENS.valid, env, seed({ user: { _id: new ObjectId() } }))).toBeNull();
    expect(await verifyAccess(NEST_TOKENS.valid, env, seed({ lifecycle: null }))).toBeNull();
    expect(await verifyAccess(NEST_TOKENS.valid, env, seed({ lifecycle: { _id: new ObjectId() } }))).toBeNull();
  });
  it('rejects an inactive user', async () => {
    expect(await verifyAccess(NEST_TOKENS.valid, env, seed({ user: { isActive: false } }))).toBeNull();
  });
  it('rejects an account that is being deleted', async () => {
    expect(await verifyAccess(NEST_TOKENS.valid, env, seed({ lifecycle: { status: 'deleting' } }))).toBeNull();
  });
});

describe('requireUser', () => {
  const app = (db = seed()) => new Hono<{ Bindings: Env; Variables: { user: { userId: string } } }>()
    .use(requireUser(() => db))
    .get('/me', c => c.json({ id: c.var.user.userId }));

  it('lets a valid token through and exposes the user', async () => {
    const res = await app().request('/me', { headers: { authorization: `Bearer ${NEST_TOKENS.valid}` } }, env);
    expect(await res.json()).toEqual({ id: String(userId) });
  });
  it('answers 401 in the API error shape', async () => {
    const res = await app().request('/me', {}, env);
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ statusCode: 401, code: 'HTTP_401', message: 'Session expired. Sign in again.', error: 'Unauthorized', request_id: expect.any(String) });
  });
});
