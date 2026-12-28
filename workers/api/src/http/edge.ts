import { Hono, type Context } from 'hono';
import { routePath } from 'hono/route';
import type { Env } from '../env';
import { isMoved } from '../env';
import { getDb, type Db, type FencedOp } from '../db';
import { proxyToOrigin } from '../proxy';
import { writeAudit } from '../audit';
import { HttpError, errorEnvelope, httpError } from '../auth/http';
import { guardUser, verifyAccess, type AccessUser } from '../auth/jwt';

export type DataEnv = { Bindings: Env; Variables: { user: AccessUser; requestId: string; actor?: string; body?: unknown; passthrough?: true } };
type C = Context<DataEnv>;

/** backend common/query-validation.middleware.ts: GET may carry only these keys (single string values); other methods none. */
const ALLOWED_QUERIES: Record<string, string[]> = {
  '/api/sync': ['resource', 'since', 'cursor', 'limit'], '/api/home': ['timezone', 'version'],
  '/api/workouts': ['limit', 'before', 'date', 'timezone'], '/api/workouts/summary': ['timezone'],
  '/api/analytics/strength': ['range', 'timezone'], '/api/analytics/training': ['range', 'timezone'], '/api/analytics/nutrition': ['range', 'timezone'],
  '/api/activity/state': ['timezone'], '/api/progress': ['metric', 'limit', 'skip'], '/api/leaderboard': ['period'],
  '/api/leaderboard/strength': ['exerciseId', 'metric'], '/api/leaderboard/photos': ['ids'], '/api/nutrition/foods/search': ['q', 'page'], '/api/nutrition/foods/learned': ['since'],
};
const BODY_LIMIT = 128 * 1024; // useBodyParser('json', { limit: '128kb' })
const SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
  'Referrer-Policy': 'no-referrer', 'Permissions-Policy': 'camera=(), microphone=(), geolocation=()', 'Cache-Control': 'no-store',
};

const fail = (c: C, status: number, body: Record<string, unknown>) => c.json(errorEnvelope(status, body, c.get('requestId')), status as 400);

/** One user-owned write inside AccountLifecycleFence.withActiveWrite, pinned to the token's lifecycle generation. */
export async function fencedWrite(c: C, db: Db, op: FencedOp, missing?: () => Error): Promise<unknown> {
  const result = await db.fenced(c.var.user.userId, c.var.user.generation, [op]);
  // A required step that matched nothing rolls the whole transaction back, as a throw inside withActiveWrite does.
  if (!result.ok && result.reason === 'required' && missing) throw missing();
  if (!result.ok) throw httpError(403, 'Account data is unavailable.');
  return result.results[0];
}

/** Nest answers 201 to every POST in these controllers (no @HttpCode), 200 otherwise. */
export const ok = (c: C, body: unknown) => c.json(body as object, c.req.method === 'POST' ? 201 : 200);

/**
 * Hand an owned request to Render after all (e.g. a coach plan the edge has no saved copy of): the original method,
 * headers and body, and none of the edge's headers or audit row, since Render adds its own.
 */
/**
 * The holder could not answer (e.g. Cloudflare's Durable Objects free-tier allowance ran out): hand the request to Render.
 * Any GET/HEAD may go; a write only on the limit error, which is raised before the holder runs anything. Any other write
 * failure stays a 500, because a fenced write may already have committed and Render would apply it a second time.
 */
export function holderUnavailable(error: unknown, method: string): boolean {
  if (error instanceof HttpError) return false;
  return method === 'GET' || method === 'HEAD' || String((error as Error)?.message ?? error).includes('Exceeded allowed duration');
}

export async function passThrough(c: Context<any>): Promise<Response> { // eslint-disable-line @typescript-eslint/no-explicit-any
  c.set('passthrough', true);
  const raw = c.req.raw;
  // The body may already have been read by the JSON layer; Hono keeps a copy.
  return proxyToOrigin(raw.method === 'GET' || raw.method === 'HEAD' ? raw : new Request(raw, { body: await c.req.arrayBuffer() }), c.env);
}

/** The parsed JSON body (express.json: JSON objects/arrays only; a non-JSON request has an empty body). */
export const readBody = async (c: C): Promise<Record<string, unknown>> => (c.get('body') ?? {}) as Record<string, unknown>;

/**
 * A group of moved data routes, mounted at /api and /api/v1, with Nest's global behaviour in Express order:
 * request id → security headers → app-version gate → query allowlist → JSON body (413/400) → JwtAuthGuard → handler → audit.
 * Anything the group doesn't match (case variants, unported routes) falls through to Render.
 */
export function dataRoutes(key: string, build: (r: Hono<DataEnv>) => void, deps: { db?: (env: Env) => Db; /** Paths whose handler reads and limits the body itself (photos). */ rawBody?: (path: string) => boolean } = {}) {
  const dbFor = deps.db ?? getDb;
  const r = new Hono<DataEnv>();
  // Mounted at /api, `use('*')` sees every /api path. A group answers only the method + route pairs it registered;
  // everything else (unported routes under the same prefix, case variants, `x/`) goes on untouched, body unread,
  // to the next group or the pass-through, and Render answers it.
  let owned: Array<[string, RegExp]> | undefined;
  const mine = (c: C) => {
    owned ??= r.routes.filter(route => route.method !== 'ALL')
      .map(route => [route.method, new RegExp(`^/api(?:/v1)?${route.path.replace(/:[^/]+/g, '[^/]+')}$`)] as [string, RegExp]);
    const path = new URL(c.req.url).pathname;
    // Hono answers HEAD with the GET handler, so a HEAD must take the same key check and guards as GET.
    const method = c.req.method === 'HEAD' ? 'GET' : c.req.method;
    return owned.some(([m, pattern]) => m === method && pattern.test(path));
  };

  r.use('*', async (c, next) => {
    if (!mine(c)) return next();
    if (!isMoved(c.env, key)) return proxyToOrigin(c.req.raw, c.env);
    const incoming = c.req.header('x-request-id');
    const requestId = incoming && /^[\w-]{1,64}$/.test(incoming) ? incoming : crypto.randomUUID();
    c.set('requestId', requestId);
    await next();
    if (c.get('passthrough')) return;
    c.res = new Response(c.res.body, c.res);
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) c.res.headers.set(name, value);
    if (c.env.NODE_ENV === 'production') c.res.headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    c.res.headers.set('X-Request-ID', requestId);
    if (c.req.method === 'GET' || c.req.method === 'OPTIONS') return;
    const audit = writeAudit(dbFor(c.env), c.env, { actorUserId: c.get('actor'), action: `${c.req.method} ${routePath(c, -1)}`, requestId, status: c.res.status, ip: c.req.header('cf-connecting-ip') })
      .catch(() => console.warn('audit_persistence_failed', requestId));
    try { c.executionCtx.waitUntil(audit); } catch { await audit; } // no execution context in tests
  });

  r.use('*', async (c, next) => {
    if (!mine(c)) return next();
    const env = c.env;
    // securityMiddleware app-version gate
    const version = c.req.header('x-app-version');
    if (env.MIN_APP_VERSION && (version !== undefined || env.REQUIRE_APP_VERSION === 'true')) {
      const valid = typeof version === 'string' && /^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(version);
      const minimum = env.MIN_APP_VERSION.split('.').map(Number);
      const comparison = valid ? version.split('.').map(Number).reduce((result, part, i) => result || Math.sign(part - minimum[i]), 0) : -1;
      if (comparison < 0) return c.json({ statusCode: 426, code: 'APP_UPDATE_REQUIRED', message: 'Update the app to continue.', minimumVersion: env.MIN_APP_VERSION, request_id: c.get('requestId') }, 426);
    }
    // queryValidationMiddleware
    const url = new URL(c.req.url);
    const path = url.pathname.replace(/^\/api\/v1(?=\/|$)/i, '/api').replace(/\/+$/, '').toLowerCase();
    const allowed = c.req.method === 'GET' ? ALLOWED_QUERIES[path] ?? [] : [];
    const keys = [...url.searchParams.keys()];
    if (keys.some(k => !allowed.includes(k) || url.searchParams.getAll(k).length !== 1)) {
      return c.json({ statusCode: 400, code: 'INVALID_REQUEST', message: 'Unknown or invalid query parameter', request_id: c.get('requestId') }, 400);
    }
    // express.json({ limit: '128kb' })
    if (c.req.method !== 'GET' && c.req.method !== 'HEAD' && !deps.rawBody?.(path)) {
      const type = (c.req.header('content-type') ?? '').split(';')[0].trim().toLowerCase();
      if (Number(c.req.header('content-length') ?? 0) > BODY_LIMIT) return fail(c, 413, { message: 'Request body is too large' });
      if (type === 'application/json') {
        const bytes = await c.req.arrayBuffer();
        if (bytes.byteLength > BODY_LIMIT) return fail(c, 413, { message: 'Request body is too large' });
        const text = new TextDecoder().decode(bytes);
        if (text.trim() !== '') {
          let parsed: unknown;
          try { parsed = JSON.parse(text); } catch { return fail(c, 400, { message: 'Request body is not valid JSON' }); }
          if (parsed === null || typeof parsed !== 'object') return fail(c, 400, { message: 'Request body is not valid JSON' }); // strict mode
          c.set('body', parsed);
        }
      }
    }
    // JwtAuthGuard
    const header = c.req.header('authorization') ?? '';
    const user = header.startsWith('Bearer ') ? await verifyAccess(header.slice(7), env, dbFor(env)) : null;
    if (!user) return fail(c, 401, { statusCode: 401, message: 'Session expired. Sign in again.', error: 'Unauthorized' });
    guardUser(user, c.req.method, url.pathname, env);
    c.set('user', user);
    c.set('actor', user.userId);
    await next();
  });

  r.onError(async (error, c) => {
    if (error instanceof HttpError) return fail(c, error.status, error.body);
    if (holderUnavailable(error, c.req.method)) { console.warn('holder unavailable, passing to Render', error instanceof Error ? error.message.slice(0, 80) : ''); return passThrough(c); }
    // Only our own fixed messages are logged; driver/other errors log their name alone (they can quote stored values).
    const known = error instanceof Error && error.message === 'Health data encryption unavailable';
    console.error('data route failed', error instanceof Error ? error.name : 'unknown', known ? error.message : '');
    return fail(c, 500, {});
  });

  build(r);
  return new Hono<{ Bindings: Env }>().route('/api', r).route('/api/v1', r);
}

