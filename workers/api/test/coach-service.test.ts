// /coach-service/api/* at the edge: catalog reads from exercisedb_catalog with Render's shapes; the rest goes to the coach service.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { coachPath, coachServiceRoutes, normalizeExercise, parseCatalogQuery } from '../src/routes/coach-service';
import type { Env } from '../src/env';
import { memoryDb } from './memory-db';

const env = (moved = 'coach-service') => ({ ORIGIN_URL: 'https://api.test', COACH_ORIGIN_URL: 'https://coach.test', MOVED_ROUTES: moved, JWT_SECRET: 's', GOOGLE_WEB_CLIENT_ID: 'c' }) as Env;
const row = (id: string, name: string, order: number, extra: Record<string, unknown> = {}) => ({
  exerciseId: id, name, gifUrl: `https://gif/${id}.gif`, bodyParts: ['chest'], equipments: ['dumbbell'], targetMuscles: ['pectorals'], secondaryMuscles: ['triceps'],
  instructions: ['Step:1 Keep your back flat.', 'Step:2 Press up.'], order, syncedAt: new Date(2026, 0, order), ...extra });
const seed = () => memoryDb({
  exercisedb_catalog: [row('b1', 'Dumbbell Bench Press', 2), row('a1', 'Push-up', 1, { equipments: ['bodyweight'] }), row('c1', 'Pull-up', 3, { bodyParts: ['back'], equipments: ['bodyweight'] })],
  exercisedb_sync: [{ _id: 'catalog', status: 'complete', total: 3, failures: 0, lastSuccessfulSync: new Date('2026-12-01T00:00:00Z') }],
}, { exercisedb_catalog: () => [{ _id: null, bodyParts: [['chest'], ['back']], equipments: [['dumbbell'], ['bodyweight']], targetMuscles: [['pectorals']], secondaryMuscles: [['triceps']] }] });

const fetchMock = vi.fn(async (req: Request | string) => Response.json({ proxied: typeof req === 'string' ? req : req.url }));
vi.stubGlobal('fetch', fetchMock);
afterEach(() => fetchMock.mockClear());
const call = (db: ReturnType<typeof seed>, path: string, init?: RequestInit, moved?: string) =>
  coachServiceRoutes({ db: () => db }).fetch(new Request(`https://w.test${path}`, init), env(moved));

describe('coach-service', () => {
  it('passes everything to the coach service, prefix removed, when the key is off', async () => {
    const res = await call(seed(), '/api/coach-service/api/exercises?page=1&limit=100', undefined, '');
    expect(await res.json()).toEqual({ proxied: 'https://coach.test/api/exercises?page=1&limit=100' });
  });

  it('always passes POST /coach/plan through (live ExerciseDB)', async () => {
    const res = await call(seed(), '/api/coach-service/api/coach/plan', { method: 'POST', body: '{}', headers: { 'content-type': 'application/json' } });
    expect(await res.json()).toEqual({ proxied: 'https://coach.test/api/coach/plan' });
  });

  it('answers sync-status like CatalogSyncService.status()', async () => {
    const res = await call(seed(), '/api/coach-service/api/exercises/sync-status');
    expect(await res.json()).toEqual({ status: 'complete', total: 3, count: 3, failures: 0, lastSuccessfulSync: '2026-12-01T00:00:00.000Z' });
  });

  it('pages the catalog in order with normalized rows', async () => {
    const res = await call(seed(), '/api/coach-service/api/exercises?page=1&limit=2');
    const body = await res.json() as { items: { _id: string }[]; total: number; pages: number };
    expect(body.items.map(i => i._id)).toEqual(['a1', 'b1']);
    expect(body.total).toBe(3);
    expect(body.pages).toBe(2);
    expect(res.headers.get('cache-control')).toBe('public, max-age=30');
    expect(res.headers.get('x-pq-edge')).toBe('coach-service');
    const page2 = await (await call(seed(), '/api/coach-service/api/exercises?page=2&limit=2')).json() as { items: { _id: string }[] };
    expect(page2.items.map(i => i._id)).toEqual(['c1']);
  });

  it('filters by search, muscle and equipment like Render', async () => {
    const ids = async (qs: string) => ((await (await call(seed(), `/api/coach-service/api/exercises?${qs}`)).json()) as { items: { _id: string }[] }).items.map(i => i._id);
    expect(await ids('search=bench')).toEqual(['b1']);
    expect(await ids('search=TRICEPS')).toEqual(['a1', 'b1', 'c1']);
    expect(await ids('muscle=Back')).toEqual(['c1']);
    expect(await ids('equipment=Pull-up%20bar')).toEqual(['c1']);
    expect(await ids('equipment=Dumbbells')).toEqual(['b1']);
  });

  it('leaves invalid queries and collation sorts to Render', async () => {
    expect(await (await call(seed(), '/api/coach-service/api/exercises?bogus=1')).json()).toEqual({ proxied: 'https://coach.test/api/exercises?bogus=1' });
    expect(await (await call(seed(), '/api/coach-service/api/exercises?sort=name-asc')).json()).toEqual({ proxied: 'https://coach.test/api/exercises?sort=name-asc' });
  });

  it('answers detail from the catalog and sends unknown ids to Render', async () => {
    expect(await (await call(seed(), '/api/coach-service/api/exercises/b1')).json()).toMatchObject({ _id: 'b1', slug: 'b1', name: 'Dumbbell Bench Press', equipment: 'Dumbbells', group: 'Chest' });
    expect(await (await call(seed(), '/api/coach-service/api/exercises/zz')).json()).toEqual({ proxied: 'https://coach.test/api/exercises/zz' });
    expect((await call(seed(), '/api/coach-service/api/exercises/zz')).headers.get('x-pq-edge')).toBeNull();
  });

  it('answers filters as sorted distinct elements', async () => {
    expect(await (await call(seed(), '/api/coach-service/api/exercises/filters')).json()).toEqual({ bodyParts: ['back', 'chest'], equipments: ['bodyweight', 'dumbbell'], targetMuscles: ['pectorals'], secondaryMuscles: ['triceps'] });
  });

  it('falls back to Render when the holder fails', async () => {
    const broken = { collection: () => { throw new Error('Exceeded allowed duration'); } } as unknown as ReturnType<typeof seed>;
    expect(await (await call(broken, '/api/coach-service/api/exercises/sync-status')).json()).toEqual({ proxied: 'https://coach.test/api/exercises/sync-status' });
  });
});

describe('normalizeExercise / parseCatalogQuery', () => {
  it('strips step prefixes and keeps checks', () => {
    const n = normalizeExercise(row('x', 'Plank hold', 1));
    expect(n.instructions).toEqual(['Keep your back flat.', 'Press up.']);
    expect(n.checks).toEqual(['Keep your back flat.']);
    expect(n.recommended).toBe('3 × 45 s');
  });
  it('maps both the web and the mobile path forms to the coach /api path', async () => {
    expect(coachPath('/api/coach-service/exercises')).toBe('/api/exercises');
    expect(coachPath('/api/coach-service/api/exercises')).toBe('/api/exercises');
    expect(coachPath('/api/coach-service')).toBe('/api/');
    const body = await (await call(seed(), '/api/coach-service/exercises/sync-status')).json() as { count: number };
    expect(body.count).toBe(3);
  });
  it('validates like catalog-query.ts', () => {
    expect(parseCatalogQuery(new URLSearchParams('page=2&limit=500'))).toMatchObject({ page: 2, limit: 100 });
    expect(parseCatalogQuery(new URLSearchParams('page=0'))).toBeNull();
    expect(parseCatalogQuery(new URLSearchParams('sort=bad'))).toBeNull();
  });
});
