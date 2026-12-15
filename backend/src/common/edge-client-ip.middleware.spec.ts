import { describe, expect, it, vi } from 'vitest';
import type { Request, Response } from 'express';
import { edgeClientIpMiddleware } from './edge-client-ip.middleware.js';

const SECRET = 'e'.repeat(48);
function run(headers: Record<string, string>, env: Record<string, string | undefined> = { EDGE_PROXY_SECRET: SECRET }) {
  // Express defines req.ip as a prototype getter; this stands in for it.
  const req = Object.create({ get ip() { return '2a06:98c0:3600::103'; } }) as Request;
  Object.assign(req, { headers });
  const next = vi.fn();
  edgeClientIpMiddleware(env)(req, {} as Response, next);
  expect(next).toHaveBeenCalledOnce();
  return req.ip;
}

describe('edgeClientIpMiddleware (Cloudflare Worker in front of Render)', () => {
  it('uses the client IP the Worker forwards when the shared key matches', () => {
    expect(run({ 'x-pq-client-ip': '203.0.113.9', 'x-pq-edge-key': SECRET })).toBe('203.0.113.9');
  });
  it('accepts an IPv6 client address', () => {
    expect(run({ 'x-pq-client-ip': '2001:db8::7', 'x-pq-edge-key': SECRET })).toBe('2001:db8::7');
  });
  it('ignores the header when the key is wrong, so a direct client cannot pick its own IP', () => {
    expect(run({ 'x-pq-client-ip': '203.0.113.9', 'x-pq-edge-key': 'f'.repeat(48) })).toBe('2a06:98c0:3600::103');
  });
  it('ignores the header when no secret is configured', () => {
    expect(run({ 'x-pq-client-ip': '203.0.113.9', 'x-pq-edge-key': SECRET }, {})).toBe('2a06:98c0:3600::103');
  });
  it('ignores a forwarded value that is not an IP address', () => {
    expect(run({ 'x-pq-client-ip': 'not-an-ip', 'x-pq-edge-key': SECRET })).toBe('2a06:98c0:3600::103');
  });
  it('refuses a secret shorter than 32 characters', () => {
    expect(run({ 'x-pq-client-ip': '203.0.113.9', 'x-pq-edge-key': 'short' }, { EDGE_PROXY_SECRET: 'short' })).toBe('2a06:98c0:3600::103');
  });
});
