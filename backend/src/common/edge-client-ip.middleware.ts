import { createHash, timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';
import type { NextFunction, Request, Response } from 'express';

/**
 * Requests that come through the Cloudflare Worker reach Render from one shared Worker address,
 * so every per-IP limit and audit ipHash would collapse onto it. The Worker forwards the real
 * client IP with a shared key; only then is it trusted. Direct clients keep Express's req.ip.
 */
export function edgeClientIpMiddleware(env: Record<string, string | undefined>) {
  const secret = env.EDGE_PROXY_SECRET;
  const expected = secret && secret.length >= 32 ? createHash('sha256').update(secret).digest() : undefined;
  return (req: Request, _res: Response, next: NextFunction) => {
    const key = req.headers['x-pq-edge-key'], ip = req.headers['x-pq-client-ip'];
    if (expected && typeof key === 'string' && typeof ip === 'string' && isIP(ip)
      && timingSafeEqual(createHash('sha256').update(key).digest(), expected)) {
      Object.defineProperty(req, 'ip', { value: ip, configurable: true, enumerable: true });
    }
    next();
  };
}
