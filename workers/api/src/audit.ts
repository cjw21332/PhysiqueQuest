import type { Db } from './db';
import type { Env } from './env';
import { hmacHex } from './auth/tokens';

const DAY_MS = 86_400_000;
const days = (env: Env, name: 'AUDIT_LOG_HOT_DAYS' | 'AUDIT_LOG_RETENTION_MONTHS', fallback: number) => {
  const value = env[name];
  return value && /^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= 3650 ? Number(value) : fallback;
};

/** PrivacyService.audit() as securityMiddleware calls it: one row per non-GET request, missing fields stored as null. */
export async function writeAudit(db: Db, env: Env, event: { actorUserId?: string; action: string; requestId: string; status: number; ip?: string }) {
  const now = new Date();
  const purgeAt = new Date(now);
  purgeAt.setUTCMonth(purgeAt.getUTCMonth() + days(env, 'AUDIT_LOG_RETENTION_MONTHS', 12));
  const pseudonym = (value: string) => hmacHex(env.JWT_SECRET, value);
  await db.collection('audit_logs').insertOne({
    actorId: event.actorUserId ? `actor:${await pseudonym(event.actorUserId)}` : null, targetId: null,
    action: event.action.slice(0, 160), requestId: event.requestId, status: event.status,
    ipHash: event.ip ? await pseudonym(event.ip) : null, counts: null,
    occurredAt: now, hotUntil: new Date(now.getTime() + days(env, 'AUDIT_LOG_HOT_DAYS', 90) * DAY_MS), cold: false, purgeAt,
  });
}
