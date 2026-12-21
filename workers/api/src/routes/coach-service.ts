// The standalone coach service (backend coach-main.ts, Render "physiquequest-coach") behind the Worker at /api/coach-service/*,
// the web app's existing proxy path (frontend/next.config.ts): /api/coach-service/X and /api/coach-service/api/X both mean coach /api/X.
// Key 'coach-service': catalog reads come from Atlas `exercisedb_catalog`, ported from exercises/catalog-sync.service.ts
// (status, filters, list, detail) and exercisedb.service.ts (normalizeExercise). Everything else, including POST /coach/plan
// (live ExerciseDB pages), goes to COACH_ORIGIN_URL unchanged.
import { Hono, type Context } from 'hono';
import { getDb, type Db, type Doc } from '../db';
import { isMoved, type Env } from '../env';
import { proxyToOrigin } from '../proxy';
import { PULL_UP_BAR_MOVES } from '../coach/movement-curation';

const SOURCE = 'ExerciseDB V1';
const CATALOG = 'exercisedb_catalog';
const COACH_ORIGIN = 'https://physiquequest-coach.onrender.com';
const PARTS: Record<string, string[]> = { Chest: ['chest'], Back: ['back'], Legs: ['upper legs', 'lower legs'], Core: ['waist'], Shoulders: ['shoulders'], Arms: ['upper arms', 'lower arms'], Cardio: ['cardio'] };
const EQUIPMENT: Record<string, string[]> = {
  Barbell: ['barbell', 'olympic barbell'], 'EZ bar': ['EZ bar'], 'Trap bar': ['trap bar'],
  Dumbbells: ['dumbbell'], Kettlebell: ['kettlebell'], 'Weight plate': ['weighted'], 'Medicine ball': ['medicine ball'],
  Cable: ['cable'], 'Smith machine': ['smith machine'], Machine: ['leverage machine'], Sled: ['sled machine'], 'Assisted machine': ['assisted'], 'Suspension trainer': ['suspension trainer'],
  'Stationary bike': ['stationary bike'], Elliptical: ['elliptical machine'], 'Stair climber': ['stepmill machine'], SkiErg: ['ski ergometer'], 'Arm bike': ['upper body ergometer'],
  Bodyweight: ['bodyweight'], 'Resistance bands': ['resistance band'], 'Stability ball': ['stability ball'], 'BOSU ball': ['bosu ball'], 'Foam roller': ['roller'], 'Ab wheel': ['ab wheel'],
  'Battle rope': ['rope'], Towel: ['towel'], 'Massage ball': ['tennis ball'], Tire: ['tire'], Sledgehammer: ['hammer'],
};
const LIST_PARTS: Record<string, string[]> = { Chest: ['chest'], Back: ['back'], Legs: ['upper legs', 'lower legs'], Core: ['waist'], Shoulders: ['shoulders'], Arms: ['upper arms', 'lower arms'] };
const QUERY_KEYS = new Set(['search', 'muscle', 'equipment', 'bodyPart', 'target', 'secondary', 'sort', 'page', 'limit']);
const SORTS = new Set(['name-asc', 'name-desc', 'body-part', 'equipment', 'recent']);

/** exercisedb.service.ts normalizeExercise: same output shape. */
export function normalizeExercise(row: Doc) {
  const strings = (value: unknown): string[] => Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
  const name = row.name as string, gifUrl = typeof row.gifUrl === 'string' ? row.gifUrl : '';
  const bodyParts = strings(row.bodyParts), equipments = strings(row.equipments), targetMuscles = strings(row.targetMuscles), secondaryMuscles = strings(row.secondaryMuscles);
  const targetMuscle = Object.entries(PARTS).find(([, parts]) => bodyParts.some(part => parts.includes(part)))?.[0] ?? bodyParts[0] ?? 'General';
  const equipment = Object.entries(EQUIPMENT).find(([, names]) => equipments.some(n => names.includes(n)))?.[0] ?? equipments.join(' + ');
  const instructions = strings(row.instructions).map(step => step.replace(/^Step\s*:\s*\d+\s*/i, '').trim()).filter(Boolean);
  return { _id: row.exerciseId, slug: row.exerciseId, name, group: targetMuscle, targetMuscle, equipment, bodyParts, targetMuscles, secondaryMuscles, gifUrl, instructions, description: `${targetMuscles.join(', ')} · ${equipments.join(', ')}`, checks: instructions.filter(step => /keep|avoid|maintain/i.test(step)), recommended: /plank|hold|wall sit/i.test(name) ? '3 × 45 s' : '3 × 12', trackingStatus: 'Manual', pose: 'missing', source: SOURCE };
}

/** catalog-query.ts: strict keys, strings ≤ 100 chars, page/limit positive integers. null = invalid (Render answers its own 400). */
type CatalogQuery = { search?: string; muscle?: string; equipment?: string; bodyPart?: string; target?: string; secondary?: string; sort?: string; page: number; limit: number };
export function parseCatalogQuery(params: URLSearchParams): CatalogQuery | null {
  const q: Record<string, string> = {};
  for (const [k, v] of params) { if (!QUERY_KEYS.has(k) || k in q) return null; q[k] = v; }
  for (const k of ['search', 'muscle', 'equipment', 'bodyPart', 'target', 'secondary']) if (q[k] !== undefined && q[k].length > 100) return null;
  if (q.sort !== undefined && !SORTS.has(q.sort)) return null;
  const int = (v: string) => /^\s*\d+\s*$/.test(v) && Number(v) >= 1 ? Number(v) : NaN;
  const page = q.page === undefined ? 1 : int(q.page), limit = q.limit === undefined ? 12 : int(q.limit);
  if (!Number.isSafeInteger(page) || !Number.isSafeInteger(limit)) return null;
  return { ...q, page, limit: Math.min(100, limit) };
}

async function syncStatus(db: Db) {
  const [state, count] = await Promise.all([db.collection('exercisedb_sync').findOne({ _id: 'catalog' }), db.collection(CATALOG).countDocuments({})]);
  const last = state?.lastSuccessfulSync;
  return { status: state?.status ?? 'pending', total: state?.total ?? null, count, failures: state?.failures ?? 0, lastSuccessfulSync: last instanceof Date ? last.toISOString() : last ?? null };
}

/** catalog-sync.service.ts list(); null = no local answer (empty catalog, or a sort that needs Render's collation). */
async function list(db: Db, q: CatalogQuery) {
  // Name/body-part/equipment sorts use a case-insensitive collation the holder can't pass; the default and 'recent' don't need it.
  if (q.sort && q.sort !== 'recent') return null;
  const filter: Doc = {};
  if (q.search?.trim()) {
    const safe = q.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.$or = ['name', 'bodyParts', 'equipments', 'targetMuscles', 'secondaryMuscles', 'instructions'].map(field => ({ [field]: { $regex: safe, $options: 'i' } }));
  }
  if (q.muscle && q.muscle !== 'All') filter.bodyParts = { $in: LIST_PARTS[q.muscle] ?? [q.muscle.toLowerCase()] };
  if (q.equipment === 'Pull-up bar') Object.assign(filter, { equipments: { $in: ['bodyweight', 'assisted'] }, name: { $regex: PULL_UP_BAR_MOVES.source, $options: 'i' } });
  else if (q.equipment && !['Any equipment', 'All'].includes(q.equipment)) filter.equipments = { $in: EQUIPMENT[q.equipment] ?? [q.equipment] };
  if (q.bodyPart) filter.$and = [{ bodyParts: q.bodyPart }];
  if (q.target) filter.targetMuscles = q.target;
  if (q.secondary) filter.secondaryMuscles = q.secondary;
  const sort: Record<string, 1 | -1> = q.sort === 'recent' ? { syncedAt: -1, exerciseId: 1 } : { order: 1, exerciseId: 1 };
  const records = db.collection(CATALOG);
  const [total, rows, status] = await Promise.all([records.countDocuments(filter), records.find(filter, { sort, skip: (q.page - 1) * q.limit, limit: q.limit }), syncStatus(db)]);
  if (!status.count) return null;
  return { items: rows.map(normalizeExercise), total, page: q.page, limit: q.limit, pages: Math.ceil(total / q.limit), source: SOURCE, sync: status, coverageNote: status.status !== 'complete' ? 'Results include exercises synchronized so far.' : undefined };
}

async function filters(db: Db) {
  const [row] = await db.collection(CATALOG).aggregate([{ $group: { _id: null,
    bodyParts: { $addToSet: '$bodyParts' }, equipments: { $addToSet: '$equipments' }, targetMuscles: { $addToSet: '$targetMuscles' }, secondaryMuscles: { $addToSet: '$secondaryMuscles' } } }]);
  // distinct() on an array field returns its elements: flatten the per-document arrays.
  const clean = (values: unknown) => [...new Set((Array.isArray(values) ? values : []).flat())].filter((v): v is string => typeof v === 'string').sort((a, b) => a.localeCompare(b));
  return { bodyParts: clean(row?.bodyParts), equipments: clean(row?.equipments), targetMuscles: clean(row?.targetMuscles), secondaryMuscles: clean(row?.secondaryMuscles) };
}

/** Coach path for an /api/coach-service request: '/api/coach-service/exercises' and '/api/coach-service/api/exercises' → '/api/exercises'. */
export function coachPath(pathname: string): string {
  const rest = pathname.slice('/api/coach-service'.length) || '/';
  return /^\/api(\/|$)/.test(rest) ? rest : `/api${rest}`;
}

/** Sends the request to the coach service unchanged apart from the path. */
export function proxyToCoach(req: Request, env: Env) {
  const url = new URL(req.url);
  url.pathname = coachPath(url.pathname);
  return proxyToOrigin(new Request(url, req), { ...env, ORIGIN_URL: env.COACH_ORIGIN_URL ?? COACH_ORIGIN });
}

// shortcut: per-isolate timestamp, so several isolates may each send a wake ping; fine for ~11 users.
let lastWake = 0;
/** Starts the Render coach waking while the user is in the catalog, so a later "generate plan" doesn't wait ~1 min. */
function wakeCoach(c: Context<{ Bindings: Env }>) {
  if (Date.now() - lastWake < 5 * 60_000) return;
  lastWake = Date.now();
  const ping = fetch(`${(c.env.COACH_ORIGIN_URL ?? COACH_ORIGIN).replace(/\/$/, '')}/api/coach/status`, { signal: AbortSignal.timeout(90_000) }).then(() => undefined, () => undefined);
  try { c.executionCtx.waitUntil(ping); } catch { /* no execution context in unit tests */ }
}

export function coachServiceRoutes(deps: { db?: (env: Env) => Db } = {}) {
  const dbOf = (env: Env) => (deps.db ?? getDb)(env);
  const r = new Hono<{ Bindings: Env }>();
  const cached = (body: unknown) => new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=30' } });
  // Answers here when the key is on; with no local answer, or the holder failing, the coach service answers (reads only).
  const local = (answer: (c: Context<{ Bindings: Env }>, db: Db) => Promise<Response | null>) => async (c: Context<{ Bindings: Env }>) => {
    if (!isMoved(c.env, 'coach-service')) return proxyToCoach(c.req.raw, c.env);
    wakeCoach(c);
    try {
      const res = await answer(c, dbOf(c.env));
      if (!res) return proxyToCoach(c.req.raw, c.env);
      res.headers.set('x-pq-edge', 'coach-service'); // parity checks tell a local answer from a fallback
      return res;
    }
    catch (error) {
      console.error('coach-service failed', error instanceof Error ? `${error.name}: ${error.message}` : 'unknown');
      return proxyToCoach(c.req.raw, c.env);
    }
  };
  const routes: Array<[RegExp, (c: Context<{ Bindings: Env }>, db: Db, match: RegExpMatchArray) => Promise<Response | null>]> = [
    [/^\/api\/coach\/status$/, async () => Response.json({ status: 'ready', source: SOURCE, persistence: 'stateless', media: 'GIF', attribution: 'ExerciseDB by AscendAPI — https://oss.exercisedb.dev', coverageNote: 'Plans use a bounded live catalog selection. Availability depends on ExerciseDB.' })],
    [/^\/api\/exercises\/sync-status$/, async (_c, db) => Response.json(await syncStatus(db))],
    [/^\/api\/exercises\/filters$/, async (_c, db) => Response.json(await filters(db))],
    [/^\/api\/exercises$/, async (c, db) => {
      const q = parseCatalogQuery(new URL(c.req.url).searchParams);
      const body = q && await list(db, q);
      return body ? cached(body) : null;
    }],
    [/^\/api\/exercises\/([^/]+)$/, async (_c, db, m) => {
      const id = decodeURIComponent(m[1]).trim();
      if (!/^[a-zA-Z0-9_-]{1,80}$/.test(id)) return null;
      const row = await db.collection(CATALOG).findOne({ exerciseId: id });
      return row ? cached(normalizeExercise(row)) : null; // not synced yet: Render asks ExerciseDB live
    }],
  ];
  r.all('/api/coach-service/*', async c => {
    const path = coachPath(new URL(c.req.url).pathname);
    for (const [pattern, answer] of c.req.method === 'GET' ? routes : []) {
      const m = path.match(pattern);
      if (m) return local((cc, db) => answer(cc, db, m))(c);
    }
    return proxyToCoach(c.req.raw, c.env); // POST /api/coach/plan (live ExerciseDB) and anything unported
  });
  return r;
}
