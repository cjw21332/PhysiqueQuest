// Usage: node scripts/load-test.mjs <baseUrl> <concurrency> <seconds>
// Sends device refreshes with a well-formed unknown token: throttle + DB read, no user data touched.
const [base, conc = '20', secs = '30'] = process.argv.slice(2);
if (!base) { console.error('usage: load-test.mjs <baseUrl> <concurrency> <seconds>'); process.exit(2); }
const token = 'c'.repeat(64) + '.' + 'd'.repeat(64);
const until = Date.now() + Number(secs) * 1000;
const times = []; const statuses = {};
async function client() {
  while (Date.now() < until) {
    const t = performance.now();
    try {
      const res = await fetch(`${base}/api/auth/session/device/refresh`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-pq-device': '1' }, body: JSON.stringify({ token }) });
      await res.arrayBuffer();
      statuses[res.status] = (statuses[res.status] ?? 0) + 1;
    } catch { statuses.network = (statuses.network ?? 0) + 1; }
    times.push(performance.now() - t);
  }
}
await Promise.all(Array.from({ length: Number(conc) }, client));
times.sort((a, b) => a - b);
const pct = p => Math.round(times[Math.min(times.length - 1, Math.floor(times.length * p))]);
console.log(JSON.stringify({ requests: times.length, p50: pct(0.5), p95: pct(0.95), statuses }));
