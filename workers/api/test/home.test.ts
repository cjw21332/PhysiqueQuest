// GET /api/home: one holder call answering what the app's opening requests answer.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EJSON, ObjectId } from 'bson';
import { SignJWT } from 'jose';
import app from '../src/app';
import type { Db, Doc } from '../src/db';
import type { Env } from '../src/env';
import { homeAnswer } from '../src/home/service';
import { activityState } from '../src/activity/service';
import { memoryDb } from './memory-db';
import { transformProfile } from '../src/health-crypto';

const SECRET = 'home-secret', sid = 'f'.repeat(64);
const userId = new ObjectId('64b7f0c2a1b2c3d4e5f60718'), other = new ObjectId('64b7f0c2a1b2c3d4e5f60719');
const METRICS = ['weight', 'chest', 'waist', 'arms', 'benchPress'];
afterEach(() => vi.restoreAllMocks());

const at = new Date(Date.now() - 3_600_000);
const owned = (owner: ObjectId, mark: string) => ({
  profiles: { _id: new ObjectId(), userId: owner, name: mark, age: 30, weight: 70 },
  settings: { _id: new ObjectId(), userId: owner, values: { mark } },
  nutrition: { _id: new ObjectId(), userId: owner, meals: [{ id: mark, date: at.toISOString().slice(0, 10), name: mark }], water: [] },
  notifications: { _id: new ObjectId(), userId: owner, items: [{ id: mark, title: mark }] },
  workout_sessions: { _id: new ObjectId(), userId: owner, status: 'active', routineName: mark, startedAt: at, exercises: [], sets: [] },
  saved_programs: { _id: new ObjectId(), userId: owner, programId: mark, program: { id: mark }, updatedAt: at },
  personal_exercises: { _id: new ObjectId(), userId: owner, exerciseId: mark, name: mark, createdAt: at },
  progress_entries: METRICS.map(metric => ({ _id: new ObjectId(), userId: owner, metric, value: mark === 'mine' ? 10 : 99, unit: 'kg', measuredAt: at })),
});

function setup(options: { healthKey?: string; failSummary?: () => boolean; onFind?: (db: ReturnType<typeof memoryDb>, name: string) => void } = {}) {
  const seed: Record<string, Doc[]> = {
    users: [userId, other].map(_id => ({ _id, email: `${_id}@b.co`, name: 'A', isActive: true, sessionVersion: 0, emailVerified: true, authPolicyVersion: 2 })),
    account_lifecycle: [userId, other].map(_id => ({ _id, status: 'active', generation: 3, writeVersion: 0 })),
    auth_sessions: [{ _id: sid, userId, sessionVersion: 0, revokedAt: null, expiresAt: new Date(Date.now() + 86_400_000) }],
  };
  for (const data of [owned(other, 'theirs'), owned(userId, 'mine')]) for (const [name, rows] of Object.entries(data)) seed[name] = [...(seed[name] ?? []), ...[rows].flat()];
  const memory = memoryDb(seed, { workout_sessions: pipeline => {
    if (options.failSummary?.()) throw new Error('aggregate down');
    return JSON.stringify(pipeline).includes('$facet') ? [{ dates: [{ _id: '2026-01-01' }], personalRecords: [], volumes: [] }] : [];
  } });
  const calls = { total: 0 };
  const db: Db = {
    collection: name => new Proxy(memory.collection(name), { get: (target, method: string) => async (...args: unknown[]) => {
      calls.total++;
      // findOne calls find inside memoryDb, so call through the target to count it once.
      const result = await ((target as unknown as Record<string, (...a: unknown[]) => Promise<unknown>>)[method]).apply(target, args);
      if (method === 'find') options.onFind?.(memory, name);
      if (method === 'aggregate' && name === 'users') options.onFind?.(memory, 'small documents');
      return result;
    } }),
    fenced: (...args) => { calls.total++; return memory.fenced(...args); },
  };
  const rpc = { total: 0 };
  const holder = {
    op: async (name: string, method: string, args: string) => {
      rpc.total++;
      return EJSON.stringify((await (memory.collection(name) as any)[method](...(EJSON.parse(args, { relaxed: true }) as unknown[]))) ?? null, { relaxed: false });
    },
    fenced: async (id: string, generation: number | null, ops: string) => { rpc.total++; return EJSON.stringify(await memory.fenced(id, generation ?? undefined, EJSON.parse(ops, { relaxed: true }) as never), { relaxed: false }); },
    home: (id: string, timezone: string | null, generation: number, version: string | null) => { rpc.total++; return homeAnswer(db, env, id, timezone, generation, version); },
    activityState: async (id: string, timezone: string | null, generation: number) => EJSON.stringify(await activityState(db, id, timezone ?? undefined, generation), { relaxed: false }),
  };
  const env = {
    ORIGIN_URL: 'https://origin.test', JWT_SECRET: SECRET, GOOGLE_WEB_CLIENT_ID: 'c', NODE_ENV: 'production', MONGO_SHARDS: '1', HEALTH_DATA_ENCRYPTION_KEY: options.healthKey,
    MOVED_ROUTES: 'home,profile,settings,nutrition,notifications,activity,workouts,coach-data,progress',
    MONGO_HOLDER: { idFromName: (name: string) => name, get: () => holder },
  } as unknown as Env;
  const get = async (path: string, signed = true) => {
    const token = await new SignJWT({ sub: String(userId), sessionVersion: 0, sid, tokenVersion: 2 }).setProtectedHeader({ alg: 'HS256' }).setExpirationTime('15m').sign(new TextEncoder().encode(SECRET));
    return app.request(path, { headers: signed ? { authorization: `Bearer ${token}` } : {} }, env);
  };
  const home = async (version?: string) => (await get(`/api/home?timezone=Asia/Manila${version ? `&version=${encodeURIComponent(version)}` : ''}`)).json() as Promise<{ version: string; unchanged?: true; resources?: Record<string, unknown> }>;
  return { env, memory, get, home, calls, rpc };
}

const PATHS: Record<string, string> = {
  profile: '/profile', settings: '/settings', nutrition: '/nutrition', notifications: '/notifications', activity: '/activity/state?timezone=Asia/Manila',
  'workout-summary': '/workouts/summary?timezone=Asia/Manila', workouts: '/workouts?limit=100', 'saved-programs': '/coach/programs',
  'personal-exercises': '/coach/personal-exercises', 'active-workout': '/workouts/active',
  ...Object.fromEntries(METRICS.map(metric => [`progress:${metric}`, `/progress?metric=${metric}&limit=365&skip=0`])),
};

describe('GET /api/home', () => {
  it('answers each resource exactly as its own route does, with only the caller\'s data', async () => {
    const t = setup(), body = await t.home();
    expect(Object.keys(body.resources!).sort()).toEqual(Object.keys(PATHS).sort());
    for (const [key, path] of Object.entries(PATHS)) {
      const res = await t.get(`/api${path}`);
      expect(res.status, key).toBe(200);
      expect(JSON.stringify(body.resources![key]), key).toBe(await res.text());
    }
    expect(JSON.stringify(body)).toContain('mine');
    expect(JSON.stringify(body)).not.toContain('theirs');
    expect(JSON.stringify(body)).not.toContain(String(other));
  });

  it('answers unchanged right after a full answer, and full again after a write', async () => {
    const t = setup();
    delete (t.memory.data as Record<string, unknown>).notifications; // first visit: building writes through the fence
    const first = await t.home();
    expect(t.memory.data.account_lifecycle[0].writeVersion).toBeGreaterThan(0);
    t.calls.total = 0; t.rpc.total = 0;
    expect(await t.home(first.version)).toEqual({ version: first.version, unchanged: true });
    console.log(`unchanged: ${t.rpc.total} billed holder calls, ${t.calls.total} query inside home`);
    await t.memory.fenced(String(userId), 3, []);
    t.calls.total = 0; t.rpc.total = 0;
    const next = await t.home(first.version);
    console.log(`full: ${t.rpc.total} billed holder calls, ${t.calls.total} queries inside home`);
    expect(next.resources).toBeDefined();
    expect(next.version).not.toBe(first.version);
  });

  it('stays unchanged when only the sign-in was renewed or a limit was counted', async () => {
    const t = setup(), first = await t.home();
    const touch = (coll: string) => t.memory.fenced(String(userId), 3, [{ op: 'findOneAndUpdate', coll, filter: { _id: sid }, update: { $set: { touched: 1 } }, upsert: true }]);
    await touch('auth_sessions'); await touch('auth_rate_limits');
    expect(await t.home(first.version)).toEqual({ version: first.version, unchanged: true });
    await touch('settings');
    expect((await t.home(first.version)).resources).toBeDefined();
  });

  it('reads each thing once: a full answer stays under 16 queries', async () => {
    const t = setup();
    await t.home(); // the first visit also writes the quest chain
    t.calls.total = 0;
    await t.home();
    expect(t.calls.total).toBeLessThanOrEqual(15);
  });

  it('answers in full when someone else\'s save moves the caller\'s all-time rank', async () => {
    const t = setup(), first = await t.home();
    expect(await t.home(first.version)).toEqual({ version: first.version, unchanged: true });
    const rank = (body: { resources?: Record<string, unknown> }) => JSON.stringify(body.resources!.activity).match(/Current all-time rank: #\d+/)?.[0];
    t.memory.data.nutrition.find(row => String(row.userId) === String(userId))!.water = [{ date: '2026-01-01', glasses: 8 }];
    await t.memory.fenced(String(userId), 3, []);
    const leading = await t.home(first.version);
    expect(rank(leading)).toBe('Current all-time rank: #1');
    t.memory.data.nutrition.find(row => String(row.userId) === String(other))!.water = [{ date: '2026-01-01', glasses: 8 }, { date: '2026-01-02', glasses: 8 }];
    expect(rank(await t.home(leading.version))).toBe('Current all-time rank: #2');
  });

  it('serves history, active session, records and measurements from the shared reads exactly as the routes do', async () => {
    const t = setup(), day = 86_400_000, rows = t.memory.data.workout_sessions;
    rows.length = 0;
    for (let i = 0; i < 120; i++) rows.push({ _id: new ObjectId(), userId, status: 'completed', origin: i % 5 ? 'standalone' : 'recorded-set', routineName: 'Push', startedAt: new Date(+at - i * day), endedAt: new Date(+at - i * day + 1000), timezone: 'UTC', exercises: [{ exerciseId: 'a', name: 'A' }], sets: [{ setId: 'a:0', exerciseId: 'a', status: 'completed', reps: 8, loadKg: 200 - i }] });
    rows.push({ _id: new ObjectId(), userId, status: 'active', startedAt: new Date(+at + 1000), exercises: [], sets: [] });
    for (let i = 0; i < 400; i++) t.memory.data.progress_entries.push({ _id: new ObjectId(), userId, metric: 'weight', value: i, unit: 'kg', measuredAt: new Date(+at - i * 1000) });
    for (let i = 0; i < 30; i++) {
      t.memory.data.saved_programs.push({ _id: new ObjectId(), userId, programId: `p${i}`, program: { id: `p${i}` }, updatedAt: new Date(+at + (i * 7 % 30) * 1000) });
      t.memory.data.personal_exercises.push({ _id: new ObjectId(), userId, exerciseId: `e${i}`, name: `e${i}`, createdAt: new Date(+at + (i * 7 % 30) * 1000) });
    }
    await t.get(`/api${PATHS.activity}`); // writes the quest chain, so both answers below read the same one
    const { resources } = await t.home();
    expect(resources!.workouts).toHaveLength(100);
    expect(resources!['progress:weight']).toHaveLength(365);
    expect(resources!['active-workout']).toMatchObject({ status: 'active' });
    for (const [key, path] of Object.entries(PATHS)) expect(JSON.stringify(resources![key]), key).toBe(await (await t.get(`/api${path}`)).text());
  });

  it('does not hide a write that lands while the answer is being built', async () => {
    let write = true;
    const t = setup({ onFind: (db, name) => { if (name === 'small documents' && write) { write = false; void db.fenced(String(userId), 3, []); } } });
    const first = await t.home();
    expect((await t.home(first.version)).resources).toBeDefined();
  });

  it('leaves out a failing resource, asks for it again, and omits a missing profile', async () => {
    let down = true;
    const t = setup({ failSummary: () => down });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const first = await t.home();
    expect(first.resources).not.toHaveProperty('workout-summary');
    expect(first.resources).toHaveProperty('settings');
    down = false;
    expect((await t.home(first.version)).resources).toHaveProperty('workout-summary');
    t.memory.data.profiles.length = 0;
    const bare = await t.home();
    expect(bare.resources).not.toHaveProperty('profile');
    expect((await t.home(bare.version)).unchanged).toBe(true);
  });

  it('asks again when the activity answer swallowed a failed read', async () => {
    const t = setup();
    const collection = t.memory.collection.bind(t.memory);
    vi.spyOn(t.memory, 'collection').mockImplementation(name => {
      const real = collection(name);
      // find on settings is the leaderboard's hidden-users read; readSettings uses findOne.
      return name === 'settings' ? { ...real, findOne: real.findOne.bind({ ...real }), find: async () => { throw new Error('down'); } } : real;
    });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const first = await t.home();
    expect(first.resources).toHaveProperty('activity');
    expect((await t.home(first.version)).resources).toBeDefined();
  });

  it('decrypts health fields as GET /profile does', async () => {
    const t = setup({ healthKey: Buffer.alloc(32, 7).toString('base64') });
    const stored = await transformProfile({ userId, healthNotes: 'bad knee', injuries: ['knee'] }, true, t.env);
    Object.assign(t.memory.data.profiles.find(row => String(row.userId) === String(userId))!, { healthNotes: stored.healthNotes, injuries: stored.injuries });
    expect(JSON.stringify(t.memory.data.profiles)).not.toContain('bad knee');
    const profile = JSON.stringify((await t.home()).resources!.profile);
    expect(profile).toContain('bad knee');
    expect(profile).toBe(await (await t.get('/api/profile')).text());
  });

  it('refuses no sign-in and unknown queries', async () => {
    const t = setup();
    expect((await t.get('/api/home?timezone=UTC', false)).status).toBe(401);
    expect((await t.get('/api/home?timezone=UTC&userId=x')).status).toBe(400);
  });
});
