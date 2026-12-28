// TCP proxy between the Worker and the local MongoDB that imitates Atlas Free: RATE operations a second for all
// connections together (rolling one-second window, first come first served), the rest wait. Each operation also waits
// LATENCY ms, the query time src/holder.ts reports for the live holder. Handshakes and heartbeats are not counted.
import net from 'node:net';

const FREE = new Set(['hello', 'isMaster', 'ismaster', 'ping', 'saslStart', 'saslContinue', 'endSessions', 'buildInfo']);
const OP_MSG = 2013;

/** Command name of an OP_MSG with a body section: the first key of its BSON document. */
function command(message) {
  if (message.readInt32LE(12) !== OP_MSG || message[20] !== 0) return null;
  const start = 26; // header 16, flags 4, section kind 1, document size 4, element type 1
  return message.toString('utf8', start, message.indexOf(0, start));
}

/** Resolves at `at` (performance.now()). A plain timer rounds up to 15.6 ms ticks on Windows, so the end is spun. */
const until = at => new Promise(done => {
  const spin = () => performance.now() >= at ? done() : setImmediate(spin);
  const rest = at - performance.now() - 16;
  if (rest > 1) setTimeout(spin, rest); else spin();
});

export function startLimiter({ port, target, rate = 100, latency = 36 }) {
  const stats = { ops: 0, maxWaitMs: 0, waiting: 0, stamps: [], byName: {} };
  const state = { rate, latency };
  const sockets = new Set();
  function slot() {
    const now = performance.now(), s = stats.stamps;
    const at = s.length >= state.rate ? Math.max(now, s[s.length - state.rate] + 1000) : now;
    s.push(at);
    return at - now;
  }
  const server = net.createServer(client => {
    const upstream = net.connect(target, '127.0.0.1');
    for (const socket of [client, upstream]) {
      sockets.add(socket);
      socket.setNoDelay(true);
      socket.on('error', () => {});
      socket.on('close', () => { sockets.delete(socket); client.destroy(); upstream.destroy(); });
    }
    upstream.pipe(client);
    let buffer = Buffer.alloc(0), chain = Promise.resolve();
    client.on('data', chunk => {
      buffer = Buffer.concat([buffer, chunk]);
      while (buffer.length >= 16 && buffer.length >= buffer.readInt32LE(0)) {
        const message = buffer.subarray(0, buffer.readInt32LE(0));
        buffer = buffer.subarray(message.length);
        const name = command(message);
        let ready = Promise.resolve();
        if (name && !FREE.has(name) && state.rate) {
          const wait = slot();
          stats.ops++; stats.waiting++;
          stats.byName[name] = (stats.byName[name] ?? 0) + 1;
          stats.maxWaitMs = Math.max(stats.maxWaitMs, wait);
          ready = until(performance.now() + wait + state.latency).then(() => { stats.waiting--; });
        }
        chain = Promise.all([chain, ready]).then(() => { if (!upstream.destroyed) upstream.write(message); });
      }
    });
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolve({
      stats, state,
      /** Largest number of operations let through in any one second since `from` (performance.now()). */
      peakPerSecond(from = 0) {
        const s = stats.stamps.filter(at => at >= from);
        let best = 0;
        for (let i = 0, j = 0; i < s.length; i++) { while (s[i] - s[j] >= 1000) j++; best = Math.max(best, i - j + 1); }
        return best;
      },
      close: () => { for (const socket of sockets) socket.destroy(); return new Promise(done => server.close(done)); },
    }));
  });
}
