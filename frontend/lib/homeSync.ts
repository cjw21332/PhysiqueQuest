import { HOME_KEYS, type CachedResource, type HomeKey } from './deviceCache.mjs';

export type HomeSource = {
  /** The single request for this key, for whatever the home answer cannot give. */
  single: () => Promise<any>;
  /** The work the single request also does on a server answer. `current`: nothing newer has arrived for this key. */
  use?: (raw: any, current: boolean) => any;
  /** The same for a held copy the server called unchanged. */
  held?: (data: any) => any;
  /** A first page with more behind it. */
  full?: (raw: any) => boolean;
  /** The single request can answer from the phone when the server is unreachable. */
  offline?: boolean;
};
/** This server has no /home, or not for this account. An older one answers its unknown query with 400; an unverified account gets 403. */
const refused = (error: any) => [400, 403, 404].includes(error?.statusCode);
/** How long /home is left alone after such an answer, or after breaking this many times in a row. */
const RETRY_AFTER_MS = 600_000;
const BROKEN_LIMIT = 3;
/** /home itself is broken (5xx, timeout, not JSON), as opposed to the phone being offline or signed out. */
const broken = (error: any) => error?.statusCode >= 500 || error?.name === 'ApiTimeoutError' || error?.name === 'SyntaxError';
type HomeAnswer = { version?: string; unchanged?: boolean; resources?: Partial<Record<HomeKey, unknown>> };

/** One GET /home answers every home key; deviceCache keeps its usual revision, account and shape checks. */
export function createHomeSync({ cache, account, request, sources, before, offline }: {
  cache: {
    get(key: CachedResource): { data: any };
    fetch(key: CachedResource, load: () => Promise<any>, force?: boolean): Promise<any>;
    revision(key: CachedResource): number;
    homeVersion(): string | undefined;
    setHomeVersion(version: string): void;
  };
  account: () => string;
  request: (version?: string) => Promise<HomeAnswer>;
  sources: Record<HomeKey, HomeSource>;
  before?: () => Promise<Partial<Record<HomeKey, unknown>>>;
  offline?: (error: unknown) => boolean;
}) {
  type Flight = { owner: string; writes?: number; revisions?: Partial<Record<HomeKey, number>>; answer: Promise<{ answer?: HomeAnswer; error?: any; blocked: Partial<Record<HomeKey, unknown>> }> };
  let current: Flight | null = null;
  let writes = 0;
  let unsupported = { owner: '', until: 0 };
  let brokenRuns = 0;
  // Single requests still out: what they read may be older than the next home version.
  let running = 0;
  const single = (key: HomeKey) => { running++; return sources[key].single().finally(() => { running--; }); };
  // Keys that failed although home answered: they retry alone, not by reloading everything.
  const failed = new Set<HomeKey>();

  const pick = (flight: Flight, key: HomeKey) => flight.answer.then(({ answer, error, blocked }) => {
    const source = sources[key];
    // Before anything touches the phone's storage: this answer belongs to whoever asked for it.
    if (account() !== flight.owner) throw new Error('Account changed.');
    if (blocked[key]) throw blocked[key];
    if (error) {
      if (refused(error) || source.offline && offline?.(error)) return single(key);
      // A broken /home must not take the whole app with it: what the phone lacks is asked for singly.
      if (broken(error) && cache.get(key).data === undefined) return single(key);
      throw error;
    }
    if (answer?.unchanged) {
      const { data } = cache.get(key);
      if (data === undefined) return single(key);
      return source.held ? source.held(data) : data;
    }
    const raw = answer?.resources?.[key];
    if (raw === undefined || source.full?.(raw)) return single(key);
    return source.use ? source.use(raw, cache.revision(key) === flight.revisions![key]) : raw;
  });

  const start = (owner: string) => {
    const flight = { owner } as Flight;
    current = flight;
    failed.clear();
    flight.answer = (async () => {
      const blocked = await before?.() ?? {};
      // Someone else signed in while the queue was sending: ask nothing for them under this flight.
      if (account() !== owner) {
        if (current === flight) current = null;
        return { error: new Error('Account changed.'), blocked };
      }
      const older = running > 0;
      flight.writes = writes;
      flight.revisions = Object.fromEntries(HOME_KEYS.map(key => [key, cache.revision(key)]));
      const version = cache.homeVersion();
      const settled = HOME_KEYS.map(key => cache.fetch(key, () => pick(flight, key), true));
      let answer: HomeAnswer | undefined, error: any;
      try { answer = await request(version); brokenRuns = 0; }
      catch (failure: any) { error = failure; brokenRuns = broken(failure) ? brokenRuns + 1 : 0; if (refused(failure) || brokenRuns >= BROKEN_LIMIT) unsupported = { owner, until: Date.now() + RETRY_AFTER_MS }; }
      finally { if (current === flight) current = null; }
      if (!error) settled.forEach((result, index) => { void result.catch(() => failed.add(HOME_KEYS[index])); });
      // Kept only when every key took this answer (or its own request) and nothing was saved meanwhile.
      void Promise.all(settled).then(() => {
        const next = answer?.version;
        if (next && !older && flight.writes === writes && account() === owner) cache.setHomeVersion(next);
      }).catch(() => {});
      return { answer, error, blocked };
    })();
    return flight;
  };

  return {
    written() { writes++; },
    single,
    load(key: HomeKey): Promise<any> {
      const owner = account();
      if (!owner || unsupported.owner === owner && Date.now() < unsupported.until || failed.has(key)) return single(key);
      const flight = current?.owner === owner ? current : start(owner);
      // Sent before a save or another tab's change: that answer may be older than what this load is for.
      if (flight.writes !== undefined && (flight.writes !== writes || flight.revisions![key] !== cache.revision(key))) return single(key);
      return pick(flight, key);
    },
  };
}
