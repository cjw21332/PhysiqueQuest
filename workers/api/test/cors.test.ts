import { afterEach, describe, expect, it, vi } from 'vitest';
import app from '../src/app';
import type { Env } from '../src/env';

const APP = 'https://appassets.androidplatform.net';
const env = { ORIGIN_URL: 'https://origin.test', MOVED_ROUTES: 'auth-session', JWT_SECRET: 's', GOOGLE_WEB_CLIENT_ID: 'c', NODE_ENV: 'production', CORS_ALLOWED_ORIGINS: APP } as Env;

afterEach(() => vi.restoreAllMocks());

describe('CORS like Render (the app runs in a WebView that enforces it)', () => {
  it('answers an allowed preflight at the edge with Render’s headers, without waking Render', async () => {
    const origin = vi.spyOn(globalThis, 'fetch');
    const res = await app.request('/api/auth/session/google/login', { method: 'OPTIONS', headers: { Origin: APP, 'Access-Control-Request-Method': 'POST' } }, env);
    expect(res.status).toBe(204);
    expect(res.headers.get('access-control-allow-origin')).toBe(APP);
    expect(res.headers.get('access-control-allow-credentials')).toBe('true');
    expect(res.headers.get('access-control-allow-methods')).toBe('GET,POST,PUT,PATCH,DELETE,OPTIONS');
    expect(res.headers.get('access-control-allow-headers')).toBe('Content-Type,Authorization,X-Request-ID,X-App-Version');
    expect(origin).not.toHaveBeenCalled();
  });

  it('adds CORS headers to responses the Worker makes itself', async () => {
    const res = await app.request('/health', { headers: { Origin: APP } }, env);
    expect(res.headers.get('access-control-allow-origin')).toBe(APP);
    expect(res.headers.get('access-control-allow-credentials')).toBe('true');
    expect(res.headers.get('access-control-expose-headers')).toBe('X-Request-ID,Retry-After');
    expect(res.headers.get('vary')).toContain('Origin');
  });

  it('gives no CORS headers to an origin that is not allowed', async () => {
    const res = await app.request('/health', { headers: { Origin: 'https://evil.example' } }, env);
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('keeps Render’s own CORS headers on passed-through responses (no duplicates)', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { headers: { 'access-control-allow-origin': APP } }));
    const res = await app.request('/api/config', { headers: { Origin: APP } }, env);
    expect(res.headers.get('access-control-allow-origin')).toBe(APP);
  });
});
