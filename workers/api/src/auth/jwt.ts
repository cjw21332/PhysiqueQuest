import type { MiddlewareHandler } from 'hono';
import { jwtVerify } from 'jose';
import { ObjectId } from 'bson';
import type { Env } from '../env';
import { getDb, type Db } from '../db';
import { errorEnvelope } from './http';

export type AccessUser = { userId: string; sid: string; sessionVersion: number };
const SESSION_EXPIRED = { statusCode: 401, message: 'Session expired. Sign in again.', error: 'Unauthorized' };

/** Same checks as backend/src/auth/jwt.strategy.ts for rotating-session (tokenVersion 2) tokens. Any failure → null. */
export async function verifyAccess(token: string, env: Env, db: Db = getDb(env)): Promise<AccessUser | null> {
  let payload: Record<string, unknown>;
  try {
    ({ payload } = await jwtVerify(token, new TextEncoder().encode(env.JWT_SECRET), { algorithms: ['HS256'] }));
  } catch {
    return null;
  }
  const { sub, sid, sessionVersion, tokenVersion } = payload;
  if (typeof sub !== 'string' || !ObjectId.isValid(sub) || sub.length !== 24) return null;
  // Legacy (tokenVersion 1) tokens are only accepted by Render while LEGACY_AUTH_ENABLED; the Worker never accepts them.
  if (tokenVersion !== 2 || typeof sid !== 'string' || !/^[a-f0-9]{64}$/.test(sid) || !Number.isInteger(sessionVersion)) return null;
  const userId = new ObjectId(sub);
  const [lifecycle, user, session] = await Promise.all([
    db.collection('account_lifecycle').findOne({ _id: userId, status: 'active' }, { projection: { generation: 1 } }),
    db.collection('users').findOne({ _id: userId }, { projection: { isActive: 1, sessionVersion: 1 } }),
    db.collection('auth_sessions').findOne({ _id: sid }),
  ]);
  if (!lifecycle || (lifecycle.generation !== undefined && (!Number.isSafeInteger(lifecycle.generation) || (lifecycle.generation as number) < 0))) return null;
  if (!user || !user.isActive || ((user.sessionVersion as number) ?? 0) !== sessionVersion) return null;
  if (!session || String(session.userId) !== sub || session.sessionVersion !== sessionVersion || session.revokedAt || !(new Date(session.expiresAt as Date) > new Date())) return null;
  return { userId: sub, sid, sessionVersion: sessionVersion as number };
}

/** Hono middleware: sets c.var.user from the Bearer token, or answers 401 like the API does. */
export function requireUser(db: (env: Env) => Db = getDb): MiddlewareHandler<{ Bindings: Env; Variables: { user: AccessUser } }> {
  return async (c, next) => {
    const header = c.req.header('authorization') ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    const user = token ? await verifyAccess(token, c.env, db(c.env)) : null;
    if (!user) return c.json(errorEnvelope(401, SESSION_EXPIRED), 401);
    c.set('user', user);
    await next();
  };
}
