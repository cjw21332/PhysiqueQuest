import { afterEach, describe, expect, it, vi } from 'vitest';
import app from '../src/app';
import type { Env } from '../src/env';

const env = { ORIGIN_URL: 'https://origin.test', MOVED_ROUTES: '', JWT_SECRET: 'test-secret', GOOGLE_WEB_CLIENT_ID: 'client' } as Env;

afterEach(() => vi.restoreAllMocks());

function mockOrigin(handler: (req: Request) => Response | Promise<Response>) {
  const seen: Request[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = new Request(input, init);
    seen.push(req);
    return handler(req);
  });
  return seen;
}

describe('pass-through to Render', () => {
  it('passes unmoved auth routes through untouched while auth-session is moved', async () => {
    // A real fetch() response has immutable headers; the auth middleware must not try to change them.
    const seen = mockOrigin(() => {
      const res = Response.json({ statusCode: 401 }, { status: 401, headers: { 'x-request-id': 'render-id' } });
      for (const m of ['set', 'append', 'delete'] as const) Object.defineProperty(res.headers, m, { value() { throw new TypeError('immutable'); } });
      return res;
    });
    const res = await app.request('/api/auth/sessions', { headers: { authorization: 'Bearer x' } }, { ...env, MOVED_ROUTES: 'auth-session' });
    expect(seen).toHaveLength(1);
    expect(res.status).toBe(401);
    expect(res.headers.get('x-request-id')).toBe('render-id');
  });

  it('passes unknown routes to origin unchanged', async () => {
    const seen = mockOrigin(() => Response.json({ ok: true }, { status: 201 }));
    const res = await app.request('/api/workouts?page=2', { method: 'POST', body: '{"a":1}', headers: { 'content-type': 'application/json', authorization: 'Bearer abc' } }, env);
    expect(res.status).toBe(201);
    expect(seen).toHaveLength(1);
    const req = seen[0];
    expect(req.method).toBe('POST');
    expect(req.url).toBe('https://origin.test/api/workouts?page=2');
    expect(req.headers.get('authorization')).toBe('Bearer abc');
    expect(await req.text()).toBe('{"a":1}');
  });

  it('forwards every Set-Cookie', async () => {
    mockOrigin(() => {
      const headers = new Headers();
      headers.append('set-cookie', 'a=1; Path=/');
      headers.append('set-cookie', 'b=2; Path=/');
      return new Response('{}', { headers });
    });
    const res = await app.request('/api/auth/session/refresh', { method: 'POST' }, env);
    expect(res.headers.getSetCookie()).toEqual(['a=1; Path=/', 'b=2; Path=/']);
  });

  it('streams a 6 MB body', async () => {
    let received = 0;
    mockOrigin(async req => { received = (await req.arrayBuffer()).byteLength; return new Response('{}'); });
    await app.request('/api/progress/photo', { method: 'POST', body: new Uint8Array(6 * 1024 * 1024) }, env);
    expect(received).toBe(6 * 1024 * 1024);
  });

  it('answers 504 JSON when origin hangs', async () => {
    mockOrigin(req => new Promise<Response>((_, reject) => req.signal.addEventListener('abort', () => reject(req.signal.reason))));
    const { proxyToOrigin } = await import('../src/proxy');
    const res = await proxyToOrigin(new Request('https://edge.test/api/profile'), env, 50);
    expect(res.status).toBe(504);
    expect(await res.json()).toEqual({ statusCode: 504, message: 'The server is waking up. Please try again.' });
  });

  it('reports a refused wake-up as 503, and leaves the API\'s own 429 alone', async () => {
    for (const headers of <Record<string, string>[]>[{ 'x-render-routing': 'hibernate-rate-limited' }, { 'content-type': 'text/html; charset=UTF-8' }]) {
      mockOrigin(() => new Response('', { status: 429, headers }));
      const res = await app.request('/api/nutrition/scan', { method: 'POST', body: '{}' }, env);
      expect(res.status).toBe(503);
      expect(await res.json()).toMatchObject({ statusCode: 503, message: expect.stringContaining('asleep') });
      vi.restoreAllMocks();
    }
    mockOrigin(() => Response.json({ message: 'limit' }, { status: 429 }));
    expect((await app.request('/api/nutrition/scan', { method: 'POST', body: '{}' }, env)).status).toBe(429);
  });

  it('health is local', async () => {
    const seen = mockOrigin(() => new Response('should not be called'));
    const res = await app.request('/health', {}, env);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'ok' });
    expect(seen).toHaveLength(0);
  });

  it('config passes through, which also wakes Render', async () => {
    const seen = mockOrigin(() => Response.json({ apiVersion: 1 }));
    const res = await app.request('/api/config', {}, env);
    expect(await res.json()).toEqual({ apiVersion: 1 });
    expect(seen[0].url).toBe('https://origin.test/api/config');
  });
});

describe('client IP forwarding (Render rate limits and audit ipHash)', () => {
  const EDGE = 'k'.repeat(48);
  it('sends the real client IP with the shared key, replacing anything the client sent', async () => {
    const seen = mockOrigin(() => new Response('{}'));
    await app.request('/api/storage/uploads', { method: 'POST', body: '{}', headers: { 'cf-connecting-ip': '203.0.113.9', 'x-pq-client-ip': '6.6.6.6', 'x-pq-edge-key': 'forged' } }, { ...env, EDGE_PROXY_SECRET: EDGE } as Env);
    expect(seen[0].headers.get('x-pq-client-ip')).toBe('203.0.113.9');
    expect(seen[0].headers.get('x-pq-edge-key')).toBe(EDGE);
  });
  it('sends WEB_ORIGIN_ALIAS for same-origin pages only', async () => {
    const seen = mockOrigin(() => Response.json({}));
    const aliased = { ...env, WEB_ORIGIN_ALIAS: 'https://web.test' };
    await app.request('https://w.test/api/chat', { method: 'POST', headers: { origin: 'https://w.test' } }, aliased);
    await app.request('https://w.test/api/chat', { method: 'POST', headers: { origin: 'https://evil.test' } }, aliased);
    await app.request('https://w.test/api/chat', { method: 'POST', headers: { origin: 'https://w.test' } }, env);
    expect(seen.map(r => r.headers.get('origin'))).toEqual(['https://web.test', 'https://evil.test', 'https://w.test']);
  });

  it('without a secret configured, strips both headers so nothing forged reaches Render', async () => {
    const seen = mockOrigin(() => new Response('{}'));
    await app.request('/api/storage/uploads', { method: 'POST', body: '{}', headers: { 'cf-connecting-ip': '203.0.113.9', 'x-pq-client-ip': '6.6.6.6', 'x-pq-edge-key': 'forged' } }, env);
    expect(seen[0].headers.get('x-pq-client-ip')).toBeNull();
    expect(seen[0].headers.get('x-pq-edge-key')).toBeNull();
  });
});
