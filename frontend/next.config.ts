import type { NextConfig } from 'next';
import { PHASE_DEVELOPMENT_SERVER } from 'next/constants';
import { withSentryConfig } from '@sentry/nextjs/config';
import { securityHeaders } from './lib/securityHeaders.mjs';
// Keep a running dev server's output isolated from `next build` artifacts.
const mobileExport = process.env.PQ_MOBILE_EXPORT === '1';
const nextConfig = (phase: string): NextConfig => ({
  output: mobileExport ? 'export' : 'standalone',
  outputFileTracingRoot: process.cwd().replace(/[\\/]frontend$/, ''),
  allowedDevOrigins: ['localhost', '*.*.*.*', ...(process.env.DEV_ALLOWED_ORIGINS || '').split(',').map(value => value.trim()).filter(Boolean)],
  distDir: mobileExport ? (process.env.PQ_EXPORT_DIR || '.next-mobile-export') : phase === PHASE_DEVELOPMENT_SERVER ? (process.env.NEXT_DEV_DIST_DIR || '.next-dev') : '.next',
  devIndicators: false,
  turbopack: { resolveAlias: { 'react-native': './lib/reactNativeStub.mjs' } },
  // proxyTimeout has to outlast the longest client deadline it carries:
  // a meal scan gives up at SCAN_TIMEOUT_MS (110s), and a shorter proxy
  // window turned that into a gateway error before the retry UI could run.
  experimental: { proxyClientMaxBodySize: '28mb', proxyTimeout: 120_000 },
  ...(mobileExport ? {} : { async headers() {
    const shared = securityHeaders(phase === PHASE_DEVELOPMENT_SERVER);
    const worker = shared.map(header => header.key === 'Content-Security-Policy' ? { ...header, value: header.value.replace("connect-src 'self'", "connect-src 'self' https://static.exercisedb.dev") } : header);
    return [{ source: '/((?!api/|exercise-worker\\.js).*)', headers: shared }, { source: '/exercise-worker.js', headers: [...worker, { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' }] }];
  },
  async rewrites() {
    const backend = (process.env.BACKEND_URL || 'http://127.0.0.1:4000').replace(/\/$/, '');
    const coach = (process.env.COACH_BACKEND_URL || 'http://127.0.0.1:4050').replace(/\/$/, '');
    return [{ source: '/api/coach-service/:path*', destination: `${coach}/api/:path*` }, { source: '/api/:path*', destination: `${backend}/api/:path*` }, ...['health', 'ready'].map(path => ({ source: `/${path}`, destination: `${backend}/${path}` }))];
  } }),
});
export default process.env.SENTRY_UPLOAD_SOURCEMAPS === 'true'
  ? withSentryConfig(nextConfig, { authToken: process.env.SENTRY_AUTH_TOKEN, org: process.env.SENTRY_ORG, project: process.env.SENTRY_PROJECT, silent: true })
  : nextConfig;
