import type { MiddlewareHandler } from 'hono';
import { jwtVerify } from 'jose';
import { ObjectId } from 'bson';
import type { Env } from '../env';
import { getDb, type Db, type Doc } from '../db';
import { HttpError, errorEnvelope, httpError, httpErrorBody } from './http';
import { emailStatus } from './session';

export type AccessUser = {
  userId: string; email: string; tokenVersion: 1 | 2; generation: number; sid?: string; sessionVersion: number;
  emailVerified: boolean; legacyEmailAccess: boolean; role: string; mustChangePassword: boolean;
};
const SESSION_EXPIRED = { statusCode: 401, message: 'Session expired. Sign in again.', error: 'Unauthorized' };

/**
 * Same checks as backend/src/auth/jwt.strategy.ts. Any failure → null (401), except a legacy token
 * while LEGACY_AUTH_ENABLED=false, which throws 426 like assertLegacyAuthEnabled().
 */
export async function verifyAccess(token: string, env: Env, db: Db = getDb(env)): Promise<AccessUser | null> {
  let payload: Record<string, unknown>;
  try {
    ({ payload } = await jwtVerify(token, new TextEncoder().encode(env.JWT_SECRET), { algorithms: ['HS256'] }));
  } catch {
    return null;
  }
  const { sub, sid, sessionVersion, tokenVersion } = payload;
  if (typeof sub !== 'string' || !ObjectId.isValid(sub) || sub.length !== 24) return null;
  const v2 = tokenVersion === 2;
  if (v2 && (typeof sid !== 'string' || !/^[a-f0-9]{64}$/.test(sid) || !Number.isInteger(sessionVersion))) return null;
  const userId = new ObjectId(sub);
  // One operation for all three checks: every signed-in request pays for this.
  const pick = (...fields: string[]) => ({ $project: Object.fromEntries(fields.map(field => [field, 1])) });
  const [user] = await db.collection('users').aggregate([
    { $match: { _id: userId } },
    pick('email', 'isActive', 'sessionVersion', 'emailVerified', 'legacyEmailAccess', 'authPolicyVersion', 'role', 'mustChangePassword'),
    { $lookup: { from: 'account_lifecycle', pipeline: [{ $match: { _id: userId, status: 'active' } }, pick('generation')], as: 'lifecycle' } },
    ...(v2 ? [{ $lookup: { from: 'auth_sessions', pipeline: [{ $match: { _id: sid } }, pick('userId', 'sessionVersion', 'revokedAt', 'expiresAt')], as: 'session' } }] : []),
  ]);
  const [lifecycle] = (user?.lifecycle ?? []) as Doc[], [session] = (user?.session ?? []) as Doc[];
  if (!lifecycle || (lifecycle.generation !== undefined && (!Number.isSafeInteger(lifecycle.generation) || (lifecycle.generation as number) < 0))) return null;
  if (!user || !user.isActive || ((user.sessionVersion as number) ?? 0) !== ((sessionVersion as number) ?? 0)) return null;
  if (v2 && (!session || String(session.userId) !== sub || session.sessionVersion !== sessionVersion || session.revokedAt || !(new Date(session.expiresAt as Date) > new Date()))) return null;
  if (!v2 && env.LEGACY_AUTH_ENABLED === 'false') throw httpErrorBody(426, { code: 'APP_UPDATE_REQUIRED', message: 'Update the app and sign in again.' });
  return {
    userId: sub, email: user.email as string, tokenVersion: v2 ? 2 : 1, generation: (lifecycle.generation as number | undefined) ?? 0, ...(v2 ? { sid: sid as string } : {}), sessionVersion: (sessionVersion as number) ?? 0,
    ...emailStatus(user), role: (user.role as string) ?? 'user', mustChangePassword: Boolean(user.mustChangePassword),
  };
}

/** JwtAuthGuard after authentication: enforceVerification() then the initial-admin-password gate. */
export function guardUser(user: AccessUser, method: string, path: string, env: Env) {
  const route = path.split('?')[0].replace(/^\/api\/(?:v1\/)?/i, '').replace(/\/+$/, '').toLowerCase();
  if (env.EMAIL_VERIFICATION_ENFORCED === 'true' && !user.emailVerified) {
    const open = /^auth\/(?:me|verification\/(?:request|confirm)|session\/(?:refresh|migrate)|logout(?:-all)?|sessions(?:\/[^/]+)?)$/.test(route) || route === 'profile';
    const sensitive = route.startsWith('auth/password-change/') || route === 'account/delete' || route === 'account/email';
    if (!open && !(user.legacyEmailAccess && !sensitive)) {
      throw httpErrorBody(403, { statusCode: 403, code: 'EMAIL_VERIFICATION_REQUIRED', message: 'Verify your email to continue.', verificationRequired: true, verificationPath: '/verify-email' });
    }
  }
  if (user.mustChangePassword) {
    const allowed = (method === 'GET' && route === 'auth/me') || (method === 'POST' && /^auth\/(?:logout|admin-initial-password)$/.test(route));
    if (!allowed) throw httpError(403, 'Change the initial admin password before continuing.');
  }
}

/** Hono middleware: sets c.var.user from the Bearer token and applies JwtAuthGuard, answering like the API does. */
export function requireUser(db: (env: Env) => Db = getDb): MiddlewareHandler<{ Bindings: Env; Variables: { user: AccessUser } }> {
  return async (c, next) => {
    const header = c.req.header('authorization') ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    try {
      const user = token ? await verifyAccess(token, c.env, db(c.env)) : null;
      if (!user) return c.json(errorEnvelope(401, SESSION_EXPIRED), 401);
      guardUser(user, c.req.method, new URL(c.req.url).pathname, c.env);
      c.set('user', user);
    } catch (error) {
      if (error instanceof HttpError) return c.json(errorEnvelope(error.status, error.body), error.status as 403);
      throw error;
    }
    await next();
  };
}
