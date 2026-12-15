// GET /api/leaderboard at the edge: the holder does the work; the route checks the period and the session.
import { describe, expect, it, vi } from 'vitest';
import { ObjectId } from 'bson';
import { SignJWT } from 'jose';
import { leaderboardRoutes } from '../src/routes/leaderboard';
import type { Env } from '../src/env';
import { memoryDb } from './memory-db';

const SECRET = 'lb-secret', userId = new ObjectId('64b7f0c2a1b2c3d4e5f60718'), sid = 'c'.repeat(64);
const env = (moved = 'leaderboard') => ({ ORIGIN_URL: 'https://origin.test', MOVED_ROUTES: moved, JWT_SECRET: SECRET, GOOGLE_WEB_CLIENT_ID: 'c', NODE_ENV: 'production' }) as Env;
const db = memoryDb({
  users: [{ _id: userId, email: 'a@b.co', isActive: true, sessionVersion: 0, emailVerified: true, authPolicyVersion: 2 }],
  account_lifecycle: [{ _id: userId, status: 'active', generation: 1, writeVersion: 0 }],
  auth_sessions: [{ _id: sid, userId, sessionVersion: 0, revokedAt: null, expiresAt: new Date(Date.now() + 86_400_000) }],
});
const token = () => new SignJWT({ sub: String(userId), sessionVersion: 0, sid, tokenVersion: 2 }).setProtectedHeader({ alg: 'HS256' }).setExpirationTime('15m').sign(new TextEncoder().encode(SECRET));
function app(calls: unknown[][]) {
  return leaderboardRoutes({ db: () => db, board: () => async (...args: unknown[]) => { calls.push(args); return { period: args[1], entries: [] } as never; } });
}
const get = async (path: string, calls: unknown[][] = [], e = env(), auth = true) =>
  app(calls).request(path, { headers: auth ? { authorization: `Bearer ${await token()}` } : {} }, e);

describe('GET /api/leaderboard', () => {
  it('asks the holder for the caller and period, with snapshot capture, defaulting to week', async () => {
    const calls: unknown[][] = [];
    const res = await get('/api/leaderboard', calls);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ period: 'week', entries: [] });
    await get('/api/v1/leaderboard?period=all', calls);
    expect(calls).toEqual([[String(userId), 'week', true], [String(userId), 'all', true]]);
  });

  it("an invalid period is Render's 400; an empty one too (Nest's default only covers a missing one)", async () => {
    for (const q of ['?period=year', '?period=']) {
      const res = await get('/api/leaderboard' + q);
      expect(res.status).toBe(400);
      expect(await res.json()).toMatchObject({ statusCode: 400, message: 'Period must be week, month, or all', error: 'Bad Request' });
    }
  });

  it('unknown query params are rejected; no token is 401', async () => {
    expect((await get('/api/leaderboard?x=1')).status).toBe(400);
    expect((await get('/api/leaderboard', [], env(), false)).status).toBe(401);
  });

  it('strength and photos are not owned; key off passes through', async () => {
    expect((await get('/api/leaderboard/strength')).status).toBe(404);
    const seen: string[] = [];
    const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async input => { seen.push((input as Request).url); return new Response('{}'); });
    try { await get('/api/leaderboard?period=month', [], env('')); } finally { spy.mockRestore(); }
    expect(seen).toEqual(['https://origin.test/api/leaderboard?period=month']);
  });
});
