/**
 * Calls `close` once nothing has run for `idleMs`. The holder uses it to close its MongoDB client: on the Workers Free
 * plan a Durable Object with an open outbound connection can't hibernate and is billed for duration the whole time
 * (the daily allowance ran out on 2026-12-16 with clients held open all day). The next call reconnects (~370 ms).
 */
export function idleCloser(idleMs: number, close: () => void) {
  let inFlight = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stop = () => { if (timer !== undefined) clearTimeout(timer); timer = undefined; };
  const arm = () => { stop(); timer = setTimeout(() => { timer = undefined; if (inFlight === 0) close(); }, idleMs); };
  const run = async <T>(work: () => Promise<T>): Promise<T> => {
    inFlight++;
    stop();
    try { return await work(); } finally { if (--inFlight === 0) arm(); }
  };
  /** Keeps the client open until a background write (e.g. a snapshot capture) settles. */
  const track = (pending: Promise<unknown>) => { void run(() => pending.catch(() => undefined)); };
  return { run, track };
}
