import { SignJWT } from 'jose';
import { ObjectId } from 'bson';
import type { Env } from '../env';
import type { Db, Doc } from '../db';
import { httpError } from './http';
import { newRefreshToken, nextRefreshToken, sha256Hex } from './tokens';

const invalid = () => httpError(401, 'Session expired. Sign in again.');
const unavailable = () => httpError(403, 'Account data is unavailable.');
const DAY_MS = 86_400_000;
// A phone switching networks can resend a refresh the server already handled; within this window it gets the same answer.
const RETRY_GRACE_MS = 10_000;
const afterDays = (date: Date, days: number) => new Date(date.getTime() + days * DAY_MS);

function bufferDays(env: Env): number {
  const v = env.REFRESH_TOKEN_RECORD_BUFFER_DAYS;
  if (v === undefined || v === '') return 30;
  if (!/^\d+$/.test(v) || Number(v) < 1 || Number(v) > 3650) throw new Error('Invalid REFRESH_TOKEN_RECORD_BUFFER_DAYS');
  return Number(v);
}

/** emailStatus() from backend/src/auth/email-verification.ts. */
export const emailStatus = (user: Doc) => ({ emailVerified: user.emailVerified === true, legacyEmailAccess: (user.legacyEmailAccess as boolean | undefined) ?? user.authPolicyVersion !== 2 });

/** AccountLifecycleFence.generation(): the account's generation, or 403 when the account isn't active. */
export async function lifecycleGeneration(db: Db, userId: string): Promise<number> {
  return activeGeneration(await db.collection('account_lifecycle').findOne({ _id: new ObjectId(userId), status: 'active' }, { projection: { generation: 1 } }));
}
function activeGeneration(record: Doc | null | undefined): number {
  const g = record?.generation as number | undefined;
  if (!record || (g !== undefined && (!Number.isSafeInteger(g) || g < 0))) throw unavailable();
  return g ?? 0;
}

/** AuthService.validateUser(): active user plus the lifecycle check. */
export async function validateUser(db: Db, userId: string): Promise<Doc> {
  await lifecycleGeneration(db, userId);
  const user = await db.collection('users').findOne({ _id: new ObjectId(userId) });
  if (!user || !user.isActive) throw httpError(401, 'Invalid user');
  return user;
}

const sessionVersionFilter = (v: number) => (v === 0 ? { $or: [{ sessionVersion: 0 }, { sessionVersion: { $exists: false } }] } : { sessionVersion: v });

async function response(env: Env, user: Doc, sessionId: string, refreshToken: string) {
  const access_token = await new SignJWT({ sub: String(user._id), sessionVersion: (user.sessionVersion as number) ?? 0, sid: sessionId, tokenVersion: 2 })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' }).setIssuedAt().setExpirationTime('15m')
    .sign(new TextEncoder().encode(env.JWT_SECRET));
  return { access_token, refresh_token: refreshToken, expires_in: 900, user: { id: String(user._id), email: user.email as string, name: user.name as string, ...emailStatus(user) } };
}
export type SessionResult = Awaited<ReturnType<typeof response>>;

/** SessionService.issue(): a new 30-day session row, fenced on the account staying active and unchanged. */
export async function issueSession(env: Env, db: Db, user: Doc, now = new Date()): Promise<SessionResult> {
  const userId = String(user._id);
  const generation = await lifecycleGeneration(db, userId);
  const { id, token } = newRefreshToken();
  const expiresAt = afterDays(now, 30);
  const version = (user.sessionVersion as number) ?? 0;
  const result = await db.fenced(userId, generation, [
    { op: 'findOne', coll: 'users', filter: { _id: new ObjectId(userId), isActive: true, deletedAt: null, ...sessionVersionFilter(version) }, require: true },
    { op: 'insertOne', coll: 'auth_sessions', doc: { _id: id, userId: new ObjectId(userId), sessionVersion: version, tokenHash: await sha256Hex(token), usedHashes: [], expiresAt, purgeAt: afterDays(expiresAt, bufferDays(env)), revokedAt: null, lastUsedAt: now, createdAt: now, updatedAt: now } },
  ]);
  if (!result.ok) throw result.reason === 'fence' ? unavailable() : invalid();
  return response(env, user, id, token);
}

/** SessionService.revoke() */
export async function revokeSession(db: Db, id: string, userId: string, generation?: number) {
  const result = await db.fenced(userId, generation, [{ op: 'updateOne', coll: 'auth_sessions', filter: { _id: id, userId: new ObjectId(userId) }, update: { $set: { revokedAt: new Date(), updatedAt: new Date() } } }]);
  if (!result.ok) throw unavailable();
}

/** AuthService.revokeAll(): sign out everywhere by bumping sessionVersion (legacy-token logout). */
export async function revokeAll(db: Db, userId: string) {
  const result = await db.fenced(userId, undefined, [{ op: 'updateOne', coll: 'users', filter: { _id: new ObjectId(userId) }, update: { $inc: { sessionVersion: 1 } } }]);
  if (!result.ok) throw unavailable();
}

/** SessionService.revokeToken(): revoke the session a device still holds the current token for. */
export async function revokeToken(db: Db, token: string) {
  if (!/^[a-f0-9]{64}\.[a-f0-9]{64}$/.test(token)) return;
  const session = await db.collection('auth_sessions').findOne({ _id: token.slice(0, 64) });
  if (!session || session.revokedAt || session.tokenHash !== await sha256Hex(token)) return;
  await revokeSession(db, session._id as string, String(session.userId));
}

/** SessionService.refresh(): rotate the token; a resent copy within 10 s gets the same answer; replaying a used token revokes the session. */
export async function refreshSession(env: Env, db: Db, token: string): Promise<SessionResult> {
  if (!/^[a-f0-9]{64}\.[a-f0-9]{64}$/.test(token)) throw invalid();
  const id = token.slice(0, 64);
  const sessions = db.collection('auth_sessions');
  // One operation for the session, its account and its user: every app open pays for this.
  const [session] = await sessions.aggregate([
    { $match: { _id: id } },
    { $lookup: { from: 'account_lifecycle', localField: 'userId', foreignField: '_id', pipeline: [{ $match: { status: 'active' } }, { $project: { generation: 1 } }], as: 'lifecycle' } },
    { $lookup: { from: 'users', localField: 'userId', foreignField: '_id', pipeline: [], as: 'user' } },
  ]);
  const now = new Date();
  if (!session || session.revokedAt || !(new Date(session.expiresAt as Date) > now)) throw invalid();
  const userId = String(session.userId);
  const generation = activeGeneration((session.lifecycle as Doc[])[0]);
  if (((session.usedHashes as string[] | undefined) ?? []).length >= 10_000) { await revokeSession(db, id, userId, generation); throw invalid(); }
  const [user] = session.user as Doc[];
  if (!user || !user.isActive || ((user.sessionVersion as number) ?? 0) !== session.sessionVersion) throw invalid();
  const digest = await sha256Hex(token);
  const next = await nextRefreshToken(token, env.JWT_SECRET);
  const nextExpiry = afterDays(now, 30);
  const result = await db.fenced(userId, generation, [{
    op: 'findOneAndUpdate', coll: 'auth_sessions', returnDocument: 'before',
    filter: { _id: id, tokenHash: digest, revokedAt: null, expiresAt: { $gt: now } },
    // Sliding expiry: an app that keeps opening stays signed in; 30 idle days still end the session.
    update: { $set: { tokenHash: await sha256Hex(next), lastUsedAt: now, updatedAt: now, expiresAt: nextExpiry, purgeAt: afterDays(nextExpiry, bufferDays(env)) }, $push: { usedHashes: digest } },
  }]);
  if (!result.ok) throw unavailable();
  if (!result.results[0]) {
    const latest = await sessions.findOne({ _id: id });
    const used = (latest?.usedHashes as string[] | undefined) ?? [];
    const resent = latest && !latest.revokedAt && latest.tokenHash === await sha256Hex(next) && used.at(-1) === digest
      && Date.now() - new Date(latest.lastUsedAt as Date).getTime() < RETRY_GRACE_MS;
    if (resent) return response(env, user, id, next);
    if (used.includes(digest)) await revokeSession(db, id, userId, generation);
    throw invalid();
  }
  return response(env, user, id, next);
}
