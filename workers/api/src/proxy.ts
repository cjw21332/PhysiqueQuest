import type { Env } from './env';

/** Matches AUTH_TIMEOUT_MS in frontend/lib/api.ts: long enough for Render to wake from sleep. */
export const ORIGIN_TIMEOUT_MS = 90_000;

/** Sends the request to Render unchanged (method, path, query, headers, streamed body) and returns its answer as is. */
export async function proxyToOrigin(req: Request, env: Env, timeoutMs = ORIGIN_TIMEOUT_MS): Promise<Response> {
  const incoming = new URL(req.url);
  const target = new URL(incoming.pathname + incoming.search, env.ORIGIN_URL);
  try {
    const outgoing = new Request(target, req);
    // Render sees one shared Worker address; send the real client IP with a shared key (backend edge-client-ip.middleware.ts).
    outgoing.headers.delete('x-pq-client-ip');
    outgoing.headers.delete('x-pq-edge-key');
    // The web app served from this Worker is same-origin; Render only knows the site it replaces (WEB_ORIGIN_ALIAS).
    // Only a browser-set Origin equal to this Worker's own origin is rewritten, so cross-site requests keep Render's check.
    if (env.WEB_ORIGIN_ALIAS && req.headers.get('origin') === incoming.origin) outgoing.headers.set('origin', env.WEB_ORIGIN_ALIAS);
    const ip = req.headers.get('cf-connecting-ip');
    if (env.EDGE_PROXY_SECRET && ip) {
      outgoing.headers.set('x-pq-client-ip', ip);
      outgoing.headers.set('x-pq-edge-key', env.EDGE_PROXY_SECRET);
    }
    const res = await fetch(outgoing, { redirect: 'manual', signal: AbortSignal.timeout(timeoutMs) });
    // Render's own edge refused to wake the sleeping service: the API never saw the request, so this is not the person's limit.
    if (res.status === 429 && (res.headers.get('x-render-routing')?.startsWith('hibernate') || res.headers.get('content-type')?.includes('text/html'))) {
      await res.body?.cancel();
      console.warn('render refused to wake', target.pathname);
      return Response.json({ statusCode: 503, message: 'The server is asleep and could not start yet. Please try again in a few minutes.' }, { status: 503, headers: { 'Retry-After': '120' } });
    }
    return res;
  } catch (error) {
    const timedOut = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
    return Response.json(
      timedOut
        ? { statusCode: 504, message: 'The server is waking up. Please try again.' }
        : { statusCode: 502, message: 'We couldn’t reach the server. Please try again.' },
      { status: timedOut ? 504 : 502 },
    );
  }
}
