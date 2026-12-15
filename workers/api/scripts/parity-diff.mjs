// Compares Render and the Worker for the signed-in owner, route by route (GET only, nothing is changed).
// Prints PASS or the differing JSON paths — never values, so health fields never reach the screen.
// Run through scripts/parity.ps1, which signs in and passes the access token as PQ_TOKEN.
const RENDER = 'https://physiquequest-api.onrender.com';
const WORKER = process.env.PQ_WORKER ?? 'https://pq-api-staging.waletcharlesjames3-ba3.workers.dev';
const token = process.env.PQ_TOKEN;
if (!token) { console.error('PQ_TOKEN missing: run scripts/parity.ps1'); process.exit(2); }
const routes = process.argv.slice(2);

// request_id is per request; sync's at/watermark/nextCursor are stamped with the time of each call.
const IGNORED = new Set(['request_id', 'at', 'watermark', 'nextCursor']);
// $group output order is not guaranteed by MongoDB (Render's own answers vary), so compare these lists by key.
const UNORDERED = { personalRecords: 'exerciseId' };
const byKey = (list, key) => [...list].sort((x, y) => String(x?.[key]).localeCompare(String(y?.[key])));
function diff(a, b, path = '$', out = []) {
  const field = path.split('.').at(-1);
  if (UNORDERED[field] && Array.isArray(a) && Array.isArray(b)) { a = byKey(a, UNORDERED[field]); b = byKey(b, UNORDERED[field]); }
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) out.push(`${path} (length ${a.length} vs ${b.length})`);
    for (let i = 0; i < Math.min(a.length, b.length); i++) diff(a[i], b[i], `${path}[${i}]`, out);
  } else if (a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(a) && !Array.isArray(b)) {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (IGNORED.has(k)) continue;
      if (!(k in a)) out.push(`${path}.${k} (only on Worker)`);
      else if (!(k in b)) out.push(`${path}.${k} (only on Render)`);
      else diff(a[k], b[k], `${path}.${k}`, out);
    }
  } else if (a !== b) out.push(`${path} (${typeof a} vs ${typeof b}${typeof a === typeof b ? ', different value' : ''})`);
  return out;
}

async function get(base, route) {
  const res = await fetch(base + route, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(120_000) });
  const text = await res.text();
  let body; try { body = JSON.parse(text); } catch { body = text; }
  // Render's platform stamps x-render-* headers; a Worker answer has none. A matching body from a pass-through proves nothing.
  return { status: res.status, body, render: [...res.headers.keys()].some(k => k.startsWith('x-render')) };
}

let failed = 0;
for (const route of routes) {
  // These GETs write (snapshots, the weekly ranker pass, the quest chain): call Render first, then the Worker.
  const sequential = /^\/api\/(leaderboard|activity)/.test(route);
  const [render, worker] = sequential ? [await get(RENDER, route), await get(WORKER, route)] : await Promise.all([get(RENDER, route), get(WORKER, route)]);
  const paths = worker.render ? ['answered by Render (passed through), not the Worker']
    : render.status === worker.status ? diff(render.body, worker.body) : [`status ${render.status} vs ${worker.status}`];
  if (paths.length) { failed++; console.log(`DIFF  ${route}`); for (const p of paths.slice(0, 15)) console.log(`        ${p}`); if (paths.length > 15) console.log(`        … ${paths.length - 15} more`); }
  else console.log(`PASS  ${route}  (${render.status})`);
}
console.log(failed ? `${failed} route(s) differ.` : 'All routes match.');
process.exit(failed ? 1 : 0);
