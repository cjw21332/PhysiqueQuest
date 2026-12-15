import type { Context } from 'hono';
import type { Env } from '../env';

/** NestJS-shaped error, so the apps parse Worker and Render errors the same way. */
export class HttpError extends Error {
  constructor(readonly status: number, readonly body: Record<string, unknown>) { super(String(body.message)); }
}
const NAMES: Record<number, string> = { 400: 'Bad Request', 401: 'Unauthorized', 403: 'Forbidden', 404: 'Not Found', 409: 'Conflict', 415: 'Unsupported Media Type', 429: 'Too Many Requests', 503: 'Service Unavailable' };
/** Like `new XxxException(message)` in Nest: { statusCode, message, error }. */
export const httpError = (status: number, message: string) => new HttpError(status, { statusCode: status, message, error: NAMES[status] });
/** Like `new XxxException({ code, message })` in Nest: the object is the body as is. */
export const httpErrorBody = (status: number, body: Record<string, unknown>) => new HttpError(status, body);
/** Like `new HttpException(message, status)` in Nest: { statusCode, message }. */
export const httpException = (status: number, message: string) => new HttpError(status, { statusCode: status, message });

/**
 * The JSON body backend SafeExceptionFilter sends: { statusCode, code: HTTP_<status> | INTERNAL, ...body, request_id }.
 * A body's own `code` (e.g. GOOGLE_REGISTRATION_REQUIRED) wins over the default, as it does there.
 */
export function errorEnvelope(status: number, body: Record<string, unknown>, requestId: string = crypto.randomUUID()): Record<string, unknown> {
  const response = status >= 500 ? { message: 'Internal server error' } : body;
  return { statusCode: status, code: status >= 500 ? 'INTERNAL' : `HTTP_${status}`, ...response, request_id: requestId };
}

export const SESSION_COOKIE = 'pq_refresh';
const SESSION_MAX_AGE_S = 30 * 86_400;

function toOrigin(value: string): string | null {
  try {
    const url = new URL(value);
    if ((url.protocol !== 'http:' && url.protocol !== 'https:') || !url.hostname || url.username || url.password) return null;
    return url.origin;
  } catch { return null; }
}

/** Port of backend common/cors-policy.ts isAllowedFrontendOrigin. */
export function isAllowedFrontendOrigin(origin: string | undefined, configured: string[], nodeEnv: string | undefined): boolean {
  if (!origin) return true;
  const requestOrigin = toOrigin(origin);
  if (!requestOrigin) return false;
  if (configured.some(value => toOrigin(value) === requestOrigin)) return true;
  if (nodeEnv === 'production') return false;
  try {
    const url = new URL(origin);
    const octets = url.hostname.split('.').map(Number);
    const privateIpv4 = octets.length === 4 && octets.every(p => Number.isInteger(p) && p >= 0 && p <= 255)
      && (octets[0] === 10 || (octets[0] === 192 && octets[1] === 168) || (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31));
    return url.protocol === 'http:' && url.port === '3000' && (privateIpv4 || url.hostname === '127.0.0.1');
  } catch { return false; }
}

const isJson = (c: Context) => (c.req.header('content-type') ?? '').split(';')[0].trim().toLowerCase() === 'application/json';

/** Port of assertSessionRequest: JSON body from an allowed frontend origin. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- any Variables shape
export function assertSessionRequest(c: Context<{ Bindings: Env; Variables: any }>) {
  if (!isJson(c)) throw httpError(415, 'Use application/json');
  if (!originAllowed(c.env, c.req.header('origin'))) throw httpError(403, 'Origin is not allowed');
}

/** Render adds these in code (application.ts) for CORS only; they may not use session routes. */
const STATIC_SITES = ['https://physiquequest.vercel.app', 'https://physiquequest-download.vercel.app'];
export const corsAllowed = (env: Env, origin: string | undefined) => (origin !== undefined && STATIC_SITES.includes(origin)) || originAllowed(env, origin);

/** The backend's session-origin rule: CORS_ALLOWED_ORIGINS, else FRONTEND_URL, else localhost. */
export function originAllowed(env: Env, origin: string | undefined): boolean {
  const origins = (env.CORS_ALLOWED_ORIGINS || env.FRONTEND_URL || 'http://localhost:3000').split(',').map(v => v.trim());
  return isAllowedFrontendOrigin(origin, origins, env.NODE_ENV);
}

/** Port of assertDeviceRequest: native app shell only (no Origin, X-PQ-Device: 1). */
export function assertDeviceRequest(c: Context) {
  if (!isJson(c)) throw httpError(415, 'Use application/json');
  if (c.req.header('origin') || c.req.header('x-pq-device') !== '1') throw httpError(403, 'Device sessions are only available in the PhysiqueQuest app.');
}

export function readRefreshCookie(c: Context): string {
  return (c.req.header('cookie') ?? '').split(';').map(v => v.trim()).find(v => v.startsWith(`${SESSION_COOKIE}=`))?.slice(SESSION_COOKIE.length + 1) ?? '';
}

/** Attribute order Express's res.cookie writes: Max-Age, Domain, Path, Expires, HttpOnly, Secure, SameSite. */
function cookie(env: Env, value: string, lifetime: { maxAge: number; expires: string } | { expires: string }): string {
  const secure = env.COOKIE_SECURE ? env.COOKIE_SECURE === 'true' : env.NODE_ENV === 'production';
  const sameSite = (env.COOKIE_SAMESITE || 'lax').toLowerCase();
  return [
    `${SESSION_COOKIE}=${value}`,
    ...('maxAge' in lifetime ? [`Max-Age=${lifetime.maxAge}`] : []),
    ...(env.COOKIE_DOMAIN ? [`Domain=${env.COOKIE_DOMAIN}`] : []),
    'Path=/api',
    `Expires=${lifetime.expires}`,
    'HttpOnly',
    ...(secure ? ['Secure'] : []),
    `SameSite=${sameSite[0].toUpperCase()}${sameSite.slice(1)}`,
  ].join('; ');
}

export const sessionCookie = (env: Env, token: string, now = new Date()) =>
  cookie(env, token, { maxAge: SESSION_MAX_AGE_S, expires: new Date(now.getTime() + SESSION_MAX_AGE_S * 1000).toUTCString() });
export const clearSessionCookie = (env: Env) => cookie(env, '', { expires: 'Thu, 01 Jan 1970 00:00:00 GMT' });

/** Cloudflare's client address (Render uses req.ip behind its proxy). */
export const clientIp = (c: Context) => c.req.header('cf-connecting-ip') ?? 'unknown';
