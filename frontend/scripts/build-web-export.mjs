// Static web build served by the pq-api Worker (workers/api wrangler.toml [assets]): same origin as the API, so /api and
// /api/coach-service need no CORS or cross-site cookies. Writes to .next-web-export, never the mobile shell's directory.
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { securityHeaders } from '../lib/securityHeaders.mjs';

const require = createRequire(import.meta.url);
const dir = '.next-web-export';
const env = { ...process.env, PQ_MOBILE_EXPORT: '1', PQ_EXPORT_DIR: dir, NEXT_PUBLIC_API_URL: '', NEXT_PUBLIC_COACH_API_URL: '' };
const result = spawnSync(process.execPath, [require.resolve('next/dist/bin/next'), 'build'], { cwd: new URL('..', import.meta.url), env, stdio: 'inherit' });
if (result.status !== 0) process.exit(result.status ?? 1);

// next.config.ts headers() don't apply to an export: Workers static assets read them from _headers instead.
const lines = headers => headers.map(({ key, value }) => `  ${key}: ${value}`).join('\n');
const shared = securityHeaders(false, env);
const workerCsp = shared.find(h => h.key === 'Content-Security-Policy').value.replace("connect-src 'self'", "connect-src 'self' https://static.exercisedb.dev");
writeFileSync(new URL(`../${dir}/_headers`, import.meta.url),
  `/*\n${lines(shared)}\n\n/exercise-worker.js\n  ! Content-Security-Policy\n  Content-Security-Policy: ${workerCsp}\n  Cache-Control: no-cache, no-store, must-revalidate\n`);
