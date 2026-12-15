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
    const ip = req.headers.get('cf-connecting-ip');
    if (env.EDGE_PROXY_SECRET && ip) {
      outgoing.headers.set('x-pq-client-ip', ip);
      outgoing.headers.set('x-pq-edge-key', env.EDGE_PROXY_SECRET);
    }
    return await fetch(outgoing, { redirect: 'manual', signal: AbortSignal.timeout(timeoutMs) });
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
