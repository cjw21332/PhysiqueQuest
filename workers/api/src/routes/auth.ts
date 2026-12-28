import { Hono, type Context } from 'hono';
import type { JWTVerifyGetKey } from 'jose';
import { ObjectId } from 'bson';
import { isMoved, type Env } from '../env';
import { getDb, type Db, type Doc } from '../db';
import { writeAudit } from '../audit';
import { holderUnavailable, passThrough } from '../http/edge';
import { proxyToOrigin } from '../proxy';
import { guardUser, verifyAccess } from '../auth/jwt';
import { verifyPassword } from '../auth/password';
import { verifyGoogleIdToken } from '../auth/google';
import { sha256Hex } from '../auth/tokens';
import { HttpError, errorEnvelope, assertDeviceRequest, assertSessionRequest, clearSessionCookie, clientIp, httpError, httpErrorBody, httpException, readRefreshCookie, sessionCookie } from '../auth/http';
import { issueSession, lifecycleGeneration, refreshSession, revokeAll, revokeSession, revokeToken, validateUser, type SessionResult } from '../auth/session';

export type AuthDeps = { db?: (env: Env) => Db; googleKeys?: JWTVerifyGetKey; now?: () => Date };
type Vars = { actor?: string; requestId: string };
type C = Context<{ Bindings: Env; Variables: Vars }>;

const EARLY_ACCESS_REVOKED = 'early-access-revoked';
const EARLY_ACCESS_ENDED_MESSAGE = 'Your PhysiqueQuest early access has been paused, so this account is turned off for now. Contact the PhysiqueQuest team if you think this is a mistake.';
const LOCKOUT_MINUTES = 15;
const lockedOut = () => httpException(429, `Sign-in is paused for ${LOCKOUT_MINUTES} minutes after too many failed attempts.`);
const DEVICE_TOKEN = /^[a-f0-9]{64}\.[a-f0-9]{64}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const NOT_REGISTERED = { code: 'GOOGLE_REGISTRATION_REQUIRED', message: 'This Google account is not registered. Go to Register and choose Register with Google.' };

async function body(c: C): Promise<Record<string, unknown>> {
  try {
    const value: unknown = await c.req.json();
    return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  } catch { throw httpException(400, 'Request body is not valid JSON'); }
}

/** Port of AuthThrottleGuard for the moved routes: 150 (refresh: 120) per IP and 10 per email, per minute. */
async function throttle(c: C, db: Db, kind: 'login' | 'refresh', email?: unknown) {
  const keys: Array<[string, number]> = [[`ip:${clientIp(c)}`, kind === 'refresh' ? 120 : 150]];
  if (typeof email === 'string') keys.push([`email:${email.trim().toLowerCase()}`, 10]);
  const limits = db.collection('auth_rate_limits');
  for (const [identity, maximum] of keys) {
    const bucket = Math.floor(Date.now() / 60_000);
    const filter = { _id: await sha256Hex(`auth:${kind}:${identity}:${bucket}`) };
    const update = { $inc: { hits: 1 }, $setOnInsert: { expiresAt: new Date((bucket + 2) * 60_000) } };
    const result = await limits.findOneAndUpdate(filter, update, { upsert: true, returnDocument: 'after' })
      .catch(() => limits.findOneAndUpdate(filter, update, { returnDocument: 'after' }));
    if (!result || (result.hits as number) > maximum) {
      c.header('Retry-After', '60');
      throw httpException(429, 'Too many attempts. Try again later.');
    }
  }
}

/** Best-effort analytics row, like AuthService.recordSignIn: never blocks a sign-in. */
async function recordSignIn(db: Db, userId: string, source: 'login' | 'register', generation?: number) {
  await db.fenced(userId, generation, [{ op: 'insertOne', coll: 'sign_in_events', doc: { userId: new ObjectId(userId), occurredAt: new Date(), source } }]).catch(() => undefined);
}

function validateLogin(input: Record<string, unknown>) {
  const messages: string[] = [];
  const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : input.email;
  if (typeof email !== 'string' || !EMAIL.test(email)) messages.push('email must be an email');
  else if (email.length > 254) messages.push('email must be shorter than or equal to 254 characters');
  if (typeof input.password !== 'string') messages.push('password must be a string');
  else if (!input.password.length) messages.push('password must be longer than or equal to 1 characters');
  else if (input.password.length > 128) messages.push('password must be shorter than or equal to 128 characters');
  if (messages.length) throw new HttpError(400, { statusCode: 400, message: messages, error: 'Bad Request' });
  return { email: email as string, password: input.password as string };
}

/** Port of AuthService.login(): lockout after 5 failures, failure counting, reset on success. */
async function passwordLogin(db: Db, email: string, password: string): Promise<string> {
  const users = db.collection('users');
  const user = await users.findOne({ email });
  if (!user) throw httpError(401, 'Invalid email or password');
  if (!user.isActive) throw httpError(401, user.deactivatedReason === EARLY_ACCESS_REVOKED ? EARLY_ACCESS_ENDED_MESSAGE : 'Account is disabled');
  const userId = String(user._id);
  const generation = await lifecycleGeneration(db, userId);
  const now = new Date();
  const lockoutUntil = user.lockoutUntil ? new Date(user.lockoutUntil as Date) : null;
  if (lockoutUntil && lockoutUntil > now) throw lockedOut();
  const reset = { op: 'updateOne' as const, coll: 'users', filter: { _id: user._id as Doc }, update: { $set: { failedLoginAttempts: 0, lockoutUntil: null } } };
  if (lockoutUntil) await db.fenced(userId, generation, [reset]);
  // Phase 1 keeps the bcrypt hash (no rehash) so Render can still verify this password; see the plan's Task 4 ruling.
  const { ok } = await verifyPassword(password, String(user.passwordHash ?? ''));
  if (!ok) {
    const failed = await db.fenced(userId, generation, [{ op: 'findOneAndUpdate', coll: 'users', filter: { _id: user._id as Doc }, update: { $inc: { failedLoginAttempts: 1 } }, returnDocument: 'after' }]);
    const attempts = failed.ok ? ((failed.results[0] as Doc | null)?.failedLoginAttempts as number) ?? 0 : 0;
    if (attempts >= 5) {
      await db.fenced(userId, generation, [{ op: 'updateOne', coll: 'users', filter: { _id: user._id as Doc }, update: { $set: { lockoutUntil: new Date(Date.now() + LOCKOUT_MINUTES * 60_000) } } }]);
      throw lockedOut();
    }
    throw httpError(401, 'Invalid email or password');
  }
  await db.fenced(userId, generation, [reset]);
  await recordSignIn(db, userId, 'login', generation);
  return userId;
}

/** Port of GoogleAuthService.login(): find by Google uid, else email; bind the uid on first Google sign-in. */
async function googleLogin(env: Env, db: Db, idToken: unknown, keys?: JWTVerifyGetKey): Promise<Doc> {
  const identity = await verifyGoogleIdToken(idToken, env, keys);
  const users = db.collection('users');
  let user = await users.findOne({ googleUid: identity.uid }) ?? await users.findOne({ email: identity.email });
  if (!user) throw httpErrorBody(404, NOT_REGISTERED);
  if (!user.isActive || user.deletedAt) throw httpError(401, user.deactivatedReason === EARLY_ACCESS_REVOKED ? EARLY_ACCESS_ENDED_MESSAGE : 'Account is disabled.');
  const userId = String(user._id);
  const generation = await lifecycleGeneration(db, userId);
  if (user.googleUid && user.googleUid !== identity.uid) throw httpError(401, 'This account is connected to a different Google identity.');
  if (!user.googleUid) {
    const bound = await db.fenced(userId, generation, [{
      op: 'findOneAndUpdate', coll: 'users', returnDocument: 'after', require: true,
      filter: { _id: user._id as Doc, email: identity.email, isActive: true, googleUid: { $exists: false } },
      update: { $set: { googleUid: identity.uid, emailVerified: true, emailVerifiedAt: new Date(), legacyEmailAccess: false } },
    }]);
    if (!bound.ok) throw bound.reason === 'fence' ? httpError(403, 'Account data is unavailable.') : httpError(409, 'Account changed. Choose your Google account again.');
    user = bound.results[0] as Doc;
  }
  await recordSignIn(db, userId, 'login', generation);
  return user;
}

/** AuthController.deliver(): refresh token goes in the httpOnly cookie, never in JSON. */
function deliver(c: C, result: SessionResult) {
  const { refresh_token, ...rest } = result;
  c.header('Set-Cookie', sessionCookie(c.env, refresh_token), { append: true });
  c.header('Cache-Control', 'no-store');
  return c.json(rest);
}

async function bearerUser(c: C, db: Db) {
  const header = c.req.header('authorization') ?? '';
  const user = header.startsWith('Bearer ') ? await verifyAccess(header.slice(7), c.env, db) : null;
  if (!user) throw httpError(401, 'Session expired. Sign in again.');
  guardUser(user, c.req.method, new URL(c.req.url).pathname, c.env);
  c.set('actor', user.userId);
  return user;
}

/** The session routes the Worker answers itself once MOVED_ROUTES includes "auth-session"; otherwise they pass through to Render. */
export function authRoutes(deps: AuthDeps = {}) {
  const dbFor = deps.db ?? getDb;
  const routes = new Hono<{ Bindings: Env; Variables: Vars }>();

  routes.use('*', async (c, next) => {
    if (!isMoved(c.env, 'auth-session')) return proxyToOrigin(c.req.raw, c.env);
    // securityMiddleware: reuse a well-formed X-Request-ID, echo it, and audit every non-GET request without delaying it.
    const incoming = c.req.header('x-request-id');
    const requestId = incoming && /^[\w-]{1,64}$/.test(incoming) ? incoming : crypto.randomUUID();
    c.set('requestId', requestId);
    await next();
    // Passed through: Render set its own request id and audits the request itself; fetched headers are immutable.
    if (c.res.headers.has('x-request-id')) return;
    c.res = new Response(c.res.body, c.res);
    c.res.headers.set('X-Request-ID', requestId);
    if (c.req.method === 'GET' || c.req.method === 'OPTIONS') return;
    const audit = writeAudit(dbFor(c.env), c.env, { actorUserId: c.get('actor'), action: `${c.req.method} ${new URL(c.req.url).pathname}`, requestId, status: c.res.status, ip: c.req.header('cf-connecting-ip') })
      .catch(() => console.warn('audit_persistence_failed', requestId));
    try { c.executionCtx.waitUntil(audit); } catch { await audit; } // no execution context in tests
  });
  routes.onError(async (error, c) => {
    if (error instanceof HttpError) return c.json(errorEnvelope(error.status, error.body, c.get('requestId')), error.status as 400);
    if (holderUnavailable(error, c.req.method)) return passThrough(c);
    console.error('auth route failed', error instanceof Error ? error.name : 'unknown');
    return c.json(errorEnvelope(500, {}, c.get('requestId')), 500);
  });

  routes.post('/session/login', async c => {
    const db = dbFor(c.env);
    const input = await body(c);
    await throttle(c, db, 'login', input.email);
    assertSessionRequest(c);
    const { email, password } = validateLogin(input);
    if (email === 'admin@localhost.invalid') throw httpError(403, 'Local development account is only available on this computer.');
    const userId = await passwordLogin(db, email, password);
    return deliver(c, await issueSession(c.env, db, await validateUser(db, userId), deps.now?.()));
  });

  routes.post('/session/google/login', async c => {
    const db = dbFor(c.env);
    const input = await body(c);
    await throttle(c, db, 'login', input.email);
    assertSessionRequest(c);
    const user = await googleLogin(c.env, db, input.idToken, deps.googleKeys);
    return deliver(c, await issueSession(c.env, db, user, deps.now?.()));
  });

  routes.post('/session/refresh', async c => {
    const db = dbFor(c.env);
    await throttle(c, db, 'refresh');
    assertSessionRequest(c);
    try {
      return deliver(c, await refreshSession(c.env, db, readRefreshCookie(c)));
    } catch (error) {
      if (error instanceof HttpError && error.status === 401) c.header('Set-Cookie', clearSessionCookie(c.env), { append: true });
      throw error;
    }
  });

  routes.post('/session/device', async c => {
    const db = dbFor(c.env);
    const access = await bearerUser(c, db);
    assertDeviceRequest(c);
    if (access.tokenVersion !== 2) throw httpError(403, 'Sign in again to link this device.');
    const { refresh_token, user } = await issueSession(c.env, db, await validateUser(db, access.userId), deps.now?.());
    c.header('Cache-Control', 'no-store');
    return c.json({ device_token: refresh_token, user_id: user.id });
  });

  routes.post('/session/device/refresh', async c => {
    assertDeviceRequest(c);
    const token = (await body(c)).token;
    if (typeof token !== 'string' || !DEVICE_TOKEN.test(token)) throw httpError(401, 'Session expired. Sign in again.');
    const { refresh_token, ...result } = await refreshSession(c.env, dbFor(c.env), token);
    c.header('Cache-Control', 'no-store');
    return c.json({ ...result, device_token: refresh_token });
  });

  routes.post('/session/device/logout', async c => {
    assertDeviceRequest(c);
    const token = (await body(c)).token;
    if (typeof token === 'string' && DEVICE_TOKEN.test(token)) await revokeToken(dbFor(c.env), token);
    return c.json({ loggedOut: true });
  });

  // AuthController.me(): the app checks this on start, so it must not wait for Render to wake.
  routes.get('/me', async c => {
    const user = await bearerUser(c, dbFor(c.env));
    return c.json({ id: user.userId, email: user.email, role: user.role, emailVerified: user.emailVerified, legacyEmailAccess: user.legacyEmailAccess, mustChangePassword: user.mustChangePassword });
  });

  routes.post('/logout', async c => {
    const db = dbFor(c.env);
    const access = await bearerUser(c, db);
    assertSessionRequest(c);
    if (access.sid) await revokeSession(db, access.sid, access.userId);
    else await revokeAll(db, access.userId);
    // In the app the access token belongs to the device session, so also end the cookie's own session.
    const cookie = readRefreshCookie(c);
    if (DEVICE_TOKEN.test(cookie)) await revokeToken(db, cookie);
    c.header('Set-Cookie', clearSessionCookie(c.env), { append: true });
    return c.json({ loggedOut: true });
  });

  return new Hono<{ Bindings: Env }>().route('/api/auth', routes).route('/api/v1/auth', routes);
}
