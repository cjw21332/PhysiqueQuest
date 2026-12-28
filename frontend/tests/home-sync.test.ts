import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDeviceCache, HOME_KEYS, type HomeKey } from '../lib/deviceCache.mjs';
import { createHomeSync, type HomeSource } from '../lib/homeSync';

const full = (tag = 'server') => Object.fromEntries(HOME_KEYS.map(key => [key, { tag, key }])) as Record<string, any>;

function fixture() {
  const values = new Map<string, string>();
  let user = 'a';
  let now = 1_000;
  const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => void values.set(key, value), removeItem: (key: string) => void values.delete(key) } as Storage;
  const open = () => createDeviceCache({ context: () => ({ scope: user, session: user }), storage: () => storage, now: () => now });
  const cache = open();
  const asked: (string | undefined)[] = [];
  const singles: HomeKey[] = [];
  let answer: (version?: string) => any = () => ({ version: 'v1', resources: full() });
  let blocked: Partial<Record<HomeKey, unknown>> = {};
  const sources = Object.fromEntries(HOME_KEYS.map(key => [key, { single: async () => { singles.push(key); return { tag: 'single', key }; } } as HomeSource])) as Record<HomeKey, HomeSource>;
  const home = createHomeSync({ cache, account: () => user, sources, before: async () => blocked, request: async version => { asked.push(version); return answer(version); } });
  const load = (key: HomeKey, force = false) => cache.fetch<any>(key, () => home.load(key), force);
  const settle = () => new Promise(resolve => setTimeout(resolve, 0));
  return { cache, open, home, load, settle, asked, singles, sources, advance: () => { now += 61_000; }, serve: (next: typeof answer) => { answer = next; }, block: (value: typeof blocked) => { blocked = value; }, switchTo: (next: string) => { user = next; } };
}

describe('home sync', () => {
  it('answers many loads with one request and fills every home key', async () => {
    const f = fixture();
    await Promise.all([f.load('profile'), f.load('settings'), f.load('profile', true)]);
    await f.settle();
    expect(f.asked).toEqual([undefined]);
    for (const key of HOME_KEYS) expect(f.cache.get(key).data).toEqual({ tag: 'server', key });
    expect(f.cache.homeVersion()).toBe('v1');
    expect(f.open().homeVersion()).toBe('v1');
    expect(f.singles).toEqual([]);
  });

  it('refreshes held keys singly once /home has broken three times in a row', async () => {
    const f = fixture();
    await f.load('profile'); await f.settle();
    f.serve(() => { throw Object.assign(new Error('down'), { statusCode: 500 }); });
    for (let run = 0; run < 3; run++) { f.advance(); await f.load('profile').catch(() => {}); await f.settle(); }
    expect(f.singles).toEqual([]);
    f.advance(); await f.load('profile');
    expect(f.asked).toHaveLength(4);
    expect(f.cache.get('profile').data.tag).toBe('single');
  });

  it('confirms held keys on unchanged, and asks at most once a minute', async () => {
    const f = fixture();
    await f.load('profile'); await f.settle();
    await f.load('nutrition');
    expect(f.asked).toHaveLength(1);
    f.advance();
    f.serve(version => ({ version, unchanged: true }));
    await f.load('profile'); await f.settle();
    await f.load('nutrition');
    expect(f.asked).toEqual([undefined, 'v1']);
    expect(f.cache.get('nutrition').data.tag).toBe('server');
    expect(f.cache.homeVersion()).toBe('v1');
    expect(f.singles).toEqual([]);
  });

  it('asks singly for a missing or over-full key only', async () => {
    const f = fixture();
    f.sources.workouts.full = raw => raw.tag === 'server';
    f.serve(() => { const resources = full(); delete resources.settings; return { version: 'v1', resources }; });
    await f.load('profile'); await f.settle();
    expect(f.singles.sort()).toEqual(['settings', 'workouts']);
    expect(f.cache.get('settings').data.tag).toBe('single');
  });

  it('does not save the version when a key could not be loaded', async () => {
    const f = fixture();
    f.sources.settings.single = async () => { throw new Error('down'); };
    f.serve(() => { const resources = full(); delete resources.settings; return { version: 'v1', resources }; });
    await f.load('profile'); await f.settle();
    expect(f.cache.homeVersion()).toBeUndefined();
  });

  it('retries a key that failed on its own, without another home request', async () => {
    const f = fixture();
    let attempts = 0;
    f.sources.settings.single = async () => { if (!attempts++) throw new Error('down'); return { tag: 'single' }; };
    f.serve(() => { const resources = full(); delete resources.settings; return { version: 'v1', resources }; });
    await f.load('profile'); await f.settle();
    expect((await f.load('settings')).tag).toBe('single');
    expect(f.asked).toHaveLength(1);
  });

  it('falls back on 404', async () => {
    const f = fixture();
    f.serve(() => { throw Object.assign(new Error('missing'), { statusCode: 404 }); });
    expect((await f.load('profile')).tag).toBe('single');
    await f.settle(); f.advance();
    await f.load('profile');
    expect(f.asked).toHaveLength(1);
  });

  it('waits ten minutes after a 400, 403 or 404 before asking /home again', async () => {
    for (const statusCode of [400, 403, 404]) {
      let time = 1_000_000;
      vi.spyOn(Date, 'now').mockImplementation(() => time);
      const f = fixture();
      f.serve(() => { throw Object.assign(new Error('refused'), { statusCode }); });
      expect((await f.load('profile')).tag).toBe('single');
      await f.settle(); f.advance(); time += 61_000;
      await f.load('profile');
      expect(f.asked).toHaveLength(1);
      f.advance(); time += 600_000;
      await f.load('profile');
      expect(f.asked).toHaveLength(2);
    }
  });

  it('never shows one account the other account, and drops the version', async () => {
    const f = fixture();
    await f.load('profile'); await f.settle();
    f.switchTo('b');
    expect(f.cache.get('profile').data).toBeUndefined();
    expect(f.cache.homeVersion()).toBeUndefined();
    await f.load('profile');
    expect(f.asked).toEqual([undefined, undefined]);
  });

  it('gives an answer that arrives after an account switch to nobody', async () => {
    const f = fixture();
    let finish!: (value: any) => void;
    let used = 0;
    f.sources.workouts.use = raw => { used++; return raw; };
    f.serve(() => new Promise(resolve => { finish = resolve; }));
    const first = f.load('profile').catch(error => error.message);
    await f.settle();
    f.switchTo('b');
    finish({ version: 'v1', resources: full() });
    expect(await first).toBe('Account changed.');
    await f.settle();
    expect(used).toBe(0);
    expect(f.singles).toEqual([]);
  });

  it('keeps a save made while the home request is in flight', async () => {
    const f = fixture();
    let finish!: (value: any) => void;
    f.serve(() => new Promise(resolve => { finish = resolve; }));
    const first = f.load('profile');
    await f.settle();
    f.cache.publish('nutrition', { tag: 'saved' });
    f.cache.invalidate('activity');
    f.home.written();
    // The screen that saved reloads: it must not be handed the older answer.
    expect((await f.load('activity', true)).tag).toBe('single');
    finish({ version: 'v1', resources: full() });
    await first; await f.settle();
    expect(f.cache.get('nutrition').data.tag).toBe('saved');
    expect(f.cache.get('activity').data.tag).toBe('single');
    expect(f.cache.homeVersion()).toBeUndefined();
  });

  it('leaves a key alone while its offline changes cannot be sent', async () => {
    const f = fixture();
    f.cache.publish('saved-programs', { tag: 'offline edit' });
    f.block({ 'saved-programs': new Error('offline') });
    await f.load('profile'); await f.settle();
    expect(f.cache.get('saved-programs').data.tag).toBe('offline edit');
  });
});

// The real client and personal exercise sync over a small fake server; only the phone's storage is replaced.
type Call = { id: string; method: string; path: string };
const rows = (count: number) => Array.from({ length: count }, (_, i) => ({ _id: `w${i}`, startedAt: new Date(Date.UTC(2026, 0, 1) + (count - i) * 1000).toISOString(), status: 'completed' }));
const program = (id: string, name = id) => ({ id, name, source: 'custom' as const, days: [] });
const exercise = { _id: 'personal-1', name: 'My lift', targetMuscle: 'Back', equipment: 'Cable', pose: 'missing' as const };
const tick = (ms = 15) => new Promise(resolve => setTimeout(resolve, ms));
const deferred = () => { let resolve!: () => void; const promise = new Promise<void>(done => { resolve = done; }); return { promise, resolve }; };
const offline = () => { throw new TypeError('Failed to fetch'); };
const userB = { id: 'b', token: 'tb', sessionKey: 2, expiresAt: Number.MAX_SAFE_INTEGER };
const queueKey = 'physiquequest-program-queue:http://localhost:3000/api:a';

async function phone(shared: { stored?: Map<string, string>; db?: any; journal?: any[] } = {}) {
  vi.resetModules();
  const stored = shared.stored ?? new Map<string, string>();
  const db: any = shared.db ?? {};
  const account = (id: string) => db[id] ??= { v: 1, programs: [] as any[], workouts: rows(3), exercises: [] as any[] };
  const history = new Map<string, any>();
  let user: any = { id: 'a', token: 'ta', sessionKey: 1, expiresAt: Number.MAX_SAFE_INTEGER };
  const log: string[] = [];
  const server = { hook: null as null | ((call: Call & { run: () => any; fail: (status: number, message?: string) => any; signal?: AbortSignal }) => any) };
  const reply = (status: number, body: unknown) => ({ ok: status < 400, status, json: async () => JSON.parse(JSON.stringify(body)) });
  const read = (id: string, path: string, query: URLSearchParams): any => {
    const data = account(id);
    if (path === '/workouts') { const before = query.get('before'); const from = before ? data.workouts.findIndex((row: any) => `${row.startedAt}|${row._id}` === before) + 1 : 0; return data.workouts.slice(from, from + 100); }
    if (path === '/progress') return [];
    return ({ '/profile': { name: id }, '/settings': { values: {} }, '/nutrition': { meals: [], water: [] }, '/notifications': { items: [] }, '/activity/state': { state: {}, dailyMissions: [] }, '/workouts/summary': { trainingDates: [], personalRecords: [] }, '/workouts/active': null, '/coach/programs': { items: data.programs }, '/coach/personal-exercises': { items: data.exercises }, '/coach/plan': { days: [] } } as any)[path];
  };
  const handle = (id: string, method: string, path: string, query: URLSearchParams, body: any): any => {
    const data = account(id);
    if (path === '/home') {
      const version = `v${data.v}`;
      if (query.get('version') === version) return { version, unchanged: true };
      const one = (at: string) => read(id, at, new URLSearchParams());
      return { version, resources: { profile: one('/profile'), settings: one('/settings'), nutrition: one('/nutrition'), notifications: one('/notifications'), activity: one('/activity/state'), 'workout-summary': one('/workouts/summary'), workouts: one('/workouts'), 'saved-programs': one('/coach/programs'), 'personal-exercises': one('/coach/personal-exercises'), 'active-workout': null, 'progress:weight': [], 'progress:chest': [], 'progress:waist': [], 'progress:arms': [], 'progress:benchPress': [] } };
    }
    if (method === 'GET') return read(id, path, query);
    data.v++;
    if (path.startsWith('/coach/programs/')) { const pid = path.split('/').pop(); data.programs = data.programs.filter((row: any) => row.id !== pid); if (method === 'PUT') data.programs.unshift(body); return { items: data.programs }; }
    if (path.startsWith('/coach/personal-exercises/')) { data.exercises = [...data.exercises, body]; return { saved: true }; }
    if (path === '/workouts') { const workout = { _id: 'new', startedAt: '2026-06-01T00:00:00.000Z', status: 'active' }; data.workouts = [workout, ...data.workouts]; return workout; }
    return {};
  };
  const localStorage = { getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => void stored.set(key, value), removeItem: (key: string) => void stored.delete(key) };
  const nav = { onLine: true };
  vi.stubGlobal('localStorage', localStorage);
  vi.stubGlobal('navigator', nav);
  vi.stubGlobal('indexedDB', {});
  vi.stubGlobal('window', { localStorage, location: { protocol: 'http:', hostname: 'localhost', port: '3000' }, dispatchEvent: () => true });
  vi.stubGlobal('fetch', async (url: string, init: any = {}) => {
    const target = new URL(url), path = target.pathname.replace('/api', ''), method = init.method ?? 'GET';
    const id = String(init.headers?.Authorization ?? '').slice(-1);
    log.push(`${id} ${method} ${path}`);
    const run = () => reply(200, handle(id, method, path, target.searchParams, init.body ? JSON.parse(init.body) : undefined));
    const aborted = new Promise<never>((_, no) => init.signal?.addEventListener('abort', () => no(Object.assign(new Error('aborted'), { name: 'AbortError' }))));
    aborted.catch(() => {});
    return Promise.race([aborted, (async () => await server.hook?.({ id, method, path, run, signal: init.signal, fail: (status, message = 'x') => reply(status, { message }) }) ?? run())()]);
  });
  vi.doMock('../lib/session', () => ({ appVersionHeaders: () => ({}), clearAuthSession: () => { user = null; }, session: { current: () => user, refresh: async () => user } }));
  vi.doMock('../lib/auth', () => ({ getCurrentUser: () => user }));
  vi.doMock('../lib/workoutJournal', () => ({ journals: async () => shared.journal ?? [], workoutHistorySnapshot: async (owner: string, next?: any) => { if (next !== undefined) history.set(owner, next); return next ?? history.get(owner) ?? []; }, changeJournal: async () => null, recordAction: async () => null }));
  const { api, deviceCache: cache } = await import('../lib/api');
  const exercises = await import('../lib/personalExercises');
  return { api, cache, exercises, stored, db, account, history, log, server, nav, setUser: (next: any) => { user = next; } };
}

describe('the real client', () => {
  let time = Date.now();
  const clock = () => { time = Date.now(); vi.spyOn(Date, 'now').mockImplementation(() => time); vi.spyOn(console, 'warn').mockImplementation(() => {}); vi.spyOn(console, 'error').mockImplementation(() => {}); };
  const later = () => { time += 61_000; };
  afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('keeps offline workouts and queued exercises over both kinds of home answer', async () => {
    clock();
    const journal = [{ id: 'local-1', serverId: 'w1', operations: [{ kind: 'sets' }], workout: { _id: 'local-1', startedAt: '2026-12-27T03:00:00Z', status: 'completed' } }];
    const f = await phone({ journal });
    const key = 'physiquequest-personal-exercises:http%3A%2F%2Flocalhost%3A3000%2Fapi:a';
    const queued = JSON.stringify({ upserts: ['personal-1'], deletes: [] });
    f.stored.set(key, JSON.stringify([exercise])); f.stored.set(`${key}:pending`, queued);
    const ids = async () => (await f.api.getAllWorkouts(true)).map(row => row._id);
    expect(await ids()).toEqual(['local-1', 'w0', 'w2']);
    await tick();
    expect(await ids()).toEqual(['local-1', 'w0', 'w2']);
    expect((await f.api.getPersonalExercises()).items).toEqual([]);
    expect(f.stored.get(key)).toBe(JSON.stringify([exercise]));
    expect(f.stored.get(`${key}:pending`)).toBe(queued);
  });

  it('never sends one account\'s queued programs as the next account', async () => {
    clock();
    const f = await phone();
    f.stored.set(queueKey, JSON.stringify([{ id: 'p1', program: program('p1') }, { id: 'p2', program: program('p2') }]));
    const held = deferred();
    f.server.hook = async ({ path }) => { if (path.endsWith('/p1')) await held.promise; return undefined; };
    const first = f.api.getProfile().catch(() => {});
    await tick();
    f.setUser(userB); held.resolve(); await first; await tick();
    expect(f.log.filter(line => line.startsWith('b PUT'))).toEqual([]);
    expect(f.account('b').programs).toEqual([]);
    expect(JSON.parse(f.stored.get(queueKey)!).map((row: any) => row.id)).toEqual(['p2']);
    await expect(f.api.getNutrition()).resolves.toEqual({ meals: [], water: [] });
    expect(f.cache.get('nutrition').error).toBe('');
  });

  it('keeps a save that timed out after an account switch in its own account\'s queue', async () => {
    clock();
    const f = await phone();
    const held = deferred();
    f.server.hook = async () => { await held.promise; offline(); };
    const save = f.api.saveProgram(program('p1'));
    await tick();
    f.setUser(userB); held.resolve(); await save;
    expect([...f.stored.keys()].filter(key => key.includes('program-queue'))).toEqual([queueKey]);
  });

  it('never writes one account\'s exercises into the next account\'s list', async () => {
    clock();
    const f = await phone();
    f.account('a').exercises = [exercise];
    const held = deferred();
    f.server.hook = async ({ path, run, fail }) => { if (path === '/home') return fail(404); if (path === '/coach/personal-exercises') { const answer = run(); await held.promise; return answer; } };
    const sync = f.exercises.syncPersonalExercises().catch(() => {});
    await tick();
    f.setUser(userB); held.resolve(); await sync;
    expect(f.exercises.readPersonalExercises()).toEqual([]);
  });

  it('drops a queued program only when the server refuses the program itself', async () => {
    const cases: [number, string, boolean][] = [[401, 'x', true], [403, 'x', true], [408, 'x', true], [409, 'x', true], [429, 'x', true], [400, 'Check the program name, days and exercises, then try again.', false], [409, 'You can keep up to 30 programs. Delete one to save another.', false], [413, 'Request body is too large', false]];
    for (const [status, message, kept] of cases) {
      clock();
      const f = await phone();
      f.stored.set(queueKey, JSON.stringify([{ id: 'p1', program: program('p1') }]));
      f.server.hook = ({ method, fail }) => method === 'PUT' ? fail(status, message) : undefined;
      await f.api.getProfile().catch(() => {}); await tick();
      expect([status, f.stored.has(queueKey)]).toEqual([status, kept]);
    }
  });

  it('sends the other queued programs past one the server refuses for now', async () => {
    clock();
    const f = await phone();
    f.stored.set(queueKey, JSON.stringify([{ id: 'p1', program: program('p1') }, { id: 'p2', program: program('p2') }]));
    f.server.hook = ({ path, method, fail }) => method === 'PUT' && path.endsWith('/p1') ? fail(403, 'x') : undefined;
    await f.api.getProfile().catch(() => {}); await tick();
    expect(f.account('a').programs.map((row: any) => row.id)).toEqual(['p2']);
    expect(JSON.parse(f.stored.get(queueKey)!).map((row: any) => row.id)).toEqual(['p1']);
  });

  it('forgets an older queued row once a newer save or delete reaches the server', async () => {
    clock();
    for (const remove of [false, true]) {
      const f = await phone();
      f.account('a').programs = [program('p1')];
      f.stored.set(queueKey, JSON.stringify([{ id: 'p1', program: program('p1', 'OLD') }]));
      await (remove ? f.api.deleteProgram('p1') : f.api.saveProgram(program('p1', 'NEW')));
      await f.api.getSavedPrograms(true); await tick();
      expect(f.account('a').programs.map((row: any) => row.name)).toEqual(remove ? [] : ['NEW']);
    }
  });

  it('keeps no version while an older single read is still running', async () => {
    clock();
    const f = await phone();
    f.account('a').workouts = rows(120);
    await f.api.preloadAppData(); await tick(); later();
    f.account('a').v++;
    const held = deferred(); let first = true;
    f.server.hook = async ({ path, run }) => { if (path === '/workouts' && first) { first = false; const answer = run(); await held.promise; return answer; } };
    void f.api.getProfile(); await tick();
    const data = f.account('a'); data.workouts = [{ _id: 'WEB', startedAt: '2026-12-01T00:00:00.000Z', status: 'completed' }, ...data.workouts]; data.v++;
    later(); void f.api.getProfile(); await tick(); held.resolve(); await tick(30);
    later(); await f.api.getAllWorkouts(); await tick(30);
    expect(f.cache.get<any[]>('workouts').data!.some(row => row._id === 'WEB')).toBe(true);
  });

  it('keeps no version over the offline copy of the workouts', async () => {
    clock();
    const f = await phone();
    f.account('a').workouts = rows(120);
    await f.api.preloadAppData(); await tick(); later();
    const data = f.account('a'); data.workouts = [{ _id: 'WEB', startedAt: '2026-12-01T00:00:00.000Z', status: 'completed' }, ...data.workouts]; data.v++;
    f.server.hook = ({ path }) => path === '/workouts' ? offline() : undefined;
    await f.api.getAllWorkouts(); await tick(30); f.server.hook = null;
    later(); await f.api.getAllWorkouts(); await tick(30);
    expect(f.cache.get<any[]>('workouts').data!.some(row => row._id === 'WEB')).toBe(true);
  });

  it('loads what the phone does not hold singly when /home is broken', async () => {
    for (const broken of ['500', 'unreadable']) {
      clock();
      const f = await phone();
      f.server.hook = ({ path, fail }) => path !== '/home' ? undefined : broken === '500' ? fail(500) : { ok: true, status: 200, json: async () => { throw new SyntaxError('Unexpected token <'); } };
      const results = await f.api.preloadAppData();
      expect(results.filter(result => result.status === 'rejected')).toEqual([]);
    }
  });

  it('gives up on a /home that hangs and on a queue write that hangs', async () => {
    for (const hung of ['/home', '/coach/programs/p1']) {
      clock();
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      const f = await phone();
      if (hung !== '/home') f.stored.set(queueKey, JSON.stringify([{ id: 'p1', program: program('p1') }]));
      f.server.hook = ({ path }) => path === hung ? new Promise(() => {}) : undefined;
      let name = '';
      void f.api.getProfile().then(profile => { name = profile.name; }, () => {});
      await vi.advanceTimersByTimeAsync(30_000);
      expect([hung, name]).toEqual([hung, 'a']);
      vi.useRealTimers();
    }
  });

  it('does not let a late home answer overwrite newer offline history, or store a non-list', async () => {
    clock();
    const f = await phone();
    const held = deferred(); let first = true;
    f.server.hook = async ({ path, run }) => { if (path === '/home' && first) { first = false; const answer = run(); await held.promise; return answer; } };
    void f.api.getProfile(); await tick();
    await (f.api as any).request('/workouts', { method: 'POST', body: '{}' }); await f.api.getAllWorkouts(true);
    held.resolve(); await tick(30);
    expect([...f.history.values()][0]).toHaveLength(4);
    later(); f.account('a').v++;
    f.server.hook = async ({ path, run }) => { if (path !== '/home') return; const body = await run().json(); body.resources.workouts = { bad: 1 }; return { ok: true, status: 200, json: async () => body }; };
    await f.api.getAllWorkouts().catch(() => {}); await tick(30);
    expect([...f.history.values()][0]).toHaveLength(4);
  });

  it('does not let a second tab drop a just-added exercise', async () => {
    clock();
    const b = await phone();
    await b.exercises.syncPersonalExercises();
    const a = await phone({ stored: b.stored, db: b.db });
    a.exercises.savePersonalExercises([exercise]); await tick(40);
    await b.exercises.syncPersonalExercises();
    expect(b.exercises.readPersonalExercises()).toEqual([exercise]);
  });
});
