// Survey rehearsal: how many phones can the Worker + Atlas Free design carry? Local only, made-up data and keys.
//   docker compose -f deploy/rehearsal/compose.yaml up -d --wait
//   node deploy/rehearsal/run.mjs --people 25 --window 10
// Options: --people N  --window seconds (arrivals spread evenly)  --style today|combined  --source head|<commit>|worktree
//          --think seconds (longest human pause, default 5)  --rate ops/s (100)  --latency ms per op (36)
//          --pool N (connections the holder keeps open; default as deployed, 5)
//          --max seconds of measuring (window + 40, keeps a run under 2 minutes; an app open unfinished by then fails)
//          --warm (everyone has opened the app before, so --style combined can answer "nothing changed")
//          --trace (one person: database operations behind each request, then stop)
//          --arrive K (only the first K of the N people open, at the same spacing: a real-speed slice of a long window)
// Exit code: 0 pass, 1 more than 1% of requests failed or the 95th percentile app open took over 3 s, 2 the run is not valid.
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn, execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, rmSync, rmdirSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { pbkdf2Sync, randomBytes } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { startLimiter } from './limiter.mjs';
import { APP_OPEN, SCREENS, AFTER_SAVE, TIMEOUT_MS } from './scenario.mjs';

const { values: opt } = parseArgs({ options: {
  people: { type: 'string', default: '10' }, window: { type: 'string', default: '10' }, style: { type: 'string', default: 'today' },
  source: { type: 'string', default: 'head' }, think: { type: 'string', default: '5' }, rate: { type: 'string', default: '100' },
  latency: { type: 'string', default: '36' }, max: { type: 'string' }, pool: { type: 'string' }, arrive: { type: 'string' }, warm: { type: 'boolean', default: false }, trace: { type: 'boolean', default: false },
} });
const PEOPLE = Number(opt.people), WINDOW = Number(opt.window), MAX = Number(opt.max ?? WINDOW * Number(opt.arrive ?? PEOPLE) / PEOPLE + 40), THINK = Number(opt.think), STYLE = opt.style;
const ARRIVE = Number(opt.arrive ?? PEOPLE);
assert(PEOPLE >= 1 && PEOPLE <= 500 && WINDOW >= 0 && APP_OPEN[STYLE] && Number(opt.arrive ?? 1) >= 1 && Number(opt.arrive ?? 1) <= PEOPLE && /^(head|worktree|[0-9a-f]{7,40})$/.test(opt.source), 'Bad option; see the top of run.mjs');

const here = dirname(fileURLToPath(import.meta.url)), repo = resolve(here, '../..'), tmp = join(here, '.tmp');
const api = join(repo, 'workers/api');
const need = createRequire(join(api, 'package.json'));
const { MongoClient, ObjectId } = need('mongodb');
const esbuild = need('esbuild');
const [DB_PORT, LIMIT_PORT, STUB_PORT, API_PORT, INSPECT_PORT] = [27218, 27219, 8792, 8791, 9293];
const BASE = `http://127.0.0.1:${API_PORT}`, DB = 'pq_rehearsal', ORIGIN = 'https://appassets.androidplatform.net';
const SECRET = 'rehearsal-only-0123456789abcdef0123456789abcdef', HEALTH_KEY = Buffer.alloc(32, 7).toString('base64');
const PASSWORD = 'Rehearsal123!';
const sleep = ms => new Promise(done => setTimeout(done, ms));
const posix = path => path.replaceAll('\\', '/');

/* ---------- the Worker: one frozen bundle, so edits to workers/api during a run change nothing ---------- */

function sourceRoot() {
  if (opt.source === 'worktree') return repo;
  // A copy of HEAD; node_modules are linked, not copied or installed.
  const root = join(tmp, 'head');
  unlinkModules(root);
  rmSync(root, { recursive: true, force: true });
  mkdirSync(root, { recursive: true });
  execFileSync('git', ['-C', repo, 'archive', '-o', join(tmp, 'head.tar'), opt.source === 'head' ? 'HEAD' : opt.source, 'workers/api/src', 'workers/api/wrangler.toml', 'workers/api/tsconfig.json', 'backend/src', 'backend/tsconfig.json']);
  // Relative names: GNU tar reads "C:" as a remote host.
  execFileSync('tar', ['-xf', '../head.tar'], { cwd: root });
  for (const dir of ['workers/api', 'backend']) symlinkSync(join(repo, dir, 'node_modules'), join(root, dir, 'node_modules'), 'junction');
  return root;
}
/** Removes the links themselves first, so deleting the copy can never follow one into the real node_modules. */
function unlinkModules(root) {
  for (const dir of ['workers/api', 'backend']) {
    const link = join(root, dir, 'node_modules');
    if (!existsSync(link)) continue;
    try { unlinkSync(link); } catch { rmdirSync(link); }
  }
}

const wrangler = join(api, 'node_modules/wrangler/bin/wrangler.js');
const wranglerEnv = { ...process.env, WRANGLER_SEND_METRICS: 'false', CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV: 'false', CI: 'true' };

function buildWorker(root) {
  const source = join(root, 'workers/api');
  const toml = readFileSync(join(source, 'wrangler.toml'), 'utf8').split('[env.staging]')[0];
  const overrides = {
    ORIGIN_URL: `http://127.0.0.1:${STUB_PORT}`, COACH_ORIGIN_URL: `http://127.0.0.1:${STUB_PORT}`,
    MONGODB_URI: `mongodb://127.0.0.1:${LIMIT_PORT}/${DB}?directConnection=true`, JWT_SECRET: SECRET,
    HEALTH_DATA_ENCRYPTION_KEY: HEALTH_KEY, ...(opt.pool ? { MONGO_POOL_SIZE: String(Number(opt.pool)) } : {}),
  };
  let config = toml.replace(/^main = .*$/m, `main = "${posix(join(source, 'src/index.ts'))}"`)
    .replace(/"(\.\.?\/[^"]*\.ts)"/g, (_, path) => `"${posix(resolve(source, path))}"`)
    .replace(/^(ORIGIN_URL|COACH_ORIGIN_URL) = .*$/gm, '')
    .replace('[vars]', `[vars]\n${Object.entries(overrides).map(([key, value]) => `${key} = "${value}"`).join('\n')}`);
  assert(!/onrender\.com"\s*$/m.test(config.replace(/^(CORS_ALLOWED_ORIGINS|WEB_ORIGIN_ALIAS).*$/gm, '')), 'A live address is still in the generated config');
  const build = join(tmp, 'build');
  mkdirSync(build, { recursive: true });
  writeFileSync(join(build, 'wrangler.toml'), config);
  execFileSync(process.execPath, [wrangler, 'deploy', '--dry-run', '--outdir', join(tmp, 'bundle'), '-c', join(build, 'wrangler.toml')], { cwd: build, env: wranglerEnv, stdio: 'pipe' });
  config = config.replace(/^main = .*$/m, `main = "${posix(join(tmp, 'bundle/index.js'))}"\nno_bundle = true`).replace(/\[alias\][\s\S]*?(?=\n\[)/, '');
  writeFileSync(join(build, 'run.toml'), config);
  return { build, routes: config.match(/^MOVED_ROUTES = "(.*)"$/m)[1].split(',') };
}

let child;
async function startWorker(build) {
  const log = [];
  child = spawn(process.execPath, [wrangler, 'dev', '-c', join(build, 'run.toml'), '--ip', '127.0.0.1', '--port', String(API_PORT),
    '--inspector-port', String(INSPECT_PORT), '--persist-to', join(tmp, 'state'), '--show-interactive-dev-session=false'], { cwd: build, env: wranglerEnv });
  for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => { log.push(String(chunk)); writeFileSync(join(tmp, 'wrangler.log'), log.join('')); });
  for (let tries = 0; tries < 120; tries++) {
    if (child.exitCode !== null) break;
    if (await fetch(`${BASE}/health`, { signal: AbortSignal.timeout(2000) }).then(r => r.ok, () => false)) return;
    await sleep(500);
  }
  throw new Error(`wrangler dev did not start; see ${join(tmp, 'wrangler.log')}`);
}
function stopWorker() {
  if (!child || child.exitCode !== null) return;
  if (process.platform === 'win32') { try { execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' }); } catch { /* already gone */ } }
  else child.kill();
}

/** Stands in for Render. Anything that arrives here was not answered by the Worker. */
const fellBack = {};
const stub = http.createServer((req, res) => {
  const key = `${req.method} ${req.url.split('?')[0]}`;
  fellBack[key] = (fellBack[key] ?? 0) + 1;
  res.writeHead(key.endsWith('/api/home') ? 404 : 503, { 'content-type': 'application/json' }).end('{"message":"stand-in for Render"}');
});

/* ---------- made-up data ---------- */

const EXERCISES = [['bench-press', 'Bench press', 'barbell'], ['squat', 'Squat', 'barbell'], ['deadlift', 'Deadlift', 'barbell'], ['shoulder-press', 'Shoulder press', 'dumbbell'], ['row', 'Row', 'cable']];
const DAY = 86_400_000;
const dayString = back => new Date(Date.now() - back * DAY).toISOString().slice(0, 10);

async function coachContext(root) {
  const out = join(tmp, 'context.mjs');
  await esbuild.build({ entryPoints: [join(root, 'workers/api/src/coach/context.ts')], bundle: true, format: 'esm', platform: 'node', outfile: out, logLevel: 'error',
    nodePaths: [join(api, 'node_modules')] });
  return (await import(`${pathToFileURL(out)}?${Date.now()}`)).coachProgramContext;
}

async function seed(db, count, coachProgramContext) {
  // A run stopped mid-transaction leaves it open for up to 60 s, which would stall the drop.
  await db.admin().command({ killAllSessions: [] });
  await db.dropDatabase();
  const salt = randomBytes(16);
  const passwordHash = ['pbkdf2', 'sha256', 100000, salt.toString('base64'), pbkdf2Sync(PASSWORD, salt, 100000, 32, 'sha256').toString('base64')].join('$');
  const rows = { users: [], account_lifecycle: [], profiles: [], settings: [], nutrition: [], workout_sessions: [], progress_entries: [], notifications: [], coach_programs: [] };
  for (let i = 0; i < count; i++) {
    const userId = new ObjectId(), now = new Date(), createdAt = new Date(Date.now() - 40 * DAY);
    const stamp = { createdAt, updatedAt: now };
    rows.users.push({ _id: userId, email: `rehearsal${i}@example.invalid`, name: `Rehearsal ${i}`, passwordHash, isActive: true, deletedAt: null, sessionVersion: 0, emailVerified: true, role: 'user', ...stamp });
    rows.account_lifecycle.push({ _id: userId, status: 'active', generation: 0, writeVersion: 0 });
    const profile = { userId, name: `Rehearsal ${i}`, age: 21, height: 170, heightUnit: 'cm', weight: 65, weightUnit: 'kg', gender: 'Male', activity: 'Moderate', goal: 'Hypertrophy', duration: '45 min', equipment: ['Barbell', 'Dumbbells'], days: ['Monday', 'Wednesday', 'Friday'], conditions: [], photo: '' };
    rows.profiles.push({ ...profile, ...stamp });
    rows.settings.push({ userId, values: {}, ...stamp });
    const { schedule, contextHash } = await coachProgramContext(profile, {});
    const days = Array.from({ length: 7 }, (_, index) => ({ index, title: 'Training day', isWorkoutDay: schedule.days.some(d => d.isWorkoutDay && d.index === index), exercises: EXERCISES.slice(0, 4).map(([exerciseId, name, equipment]) => ({ exerciseId, name, equipment, sets: 3, prescription: '8-10' })) }));
    rows.coach_programs.push({ userId, contextHash, plan: { days, sessionCount: 3, libraryReady: true }, ...stamp });
    const meals = [];
    for (let back = 1; back <= 30; back++) for (const meal of ['Breakfast', 'Lunch', 'Dinner']) {
      meals.push({ id: `${i}-${back}-${meal}`, name: 'Chicken adobo with rice', meal, calories: 620, protein: 38, carbs: 70, fat: 18, detail: '1 plate', time: '12:00', source: 'Manual', edited: false, date: dayString(back) });
    }
    rows.nutrition.push({ userId, meals, water: Array.from({ length: 30 }, (_, back) => ({ date: dayString(back + 1), glasses: 6 + back % 3 })), scanSaveReceipts: [], consumedScanEvidence: [], dietaryPlan: null, previousCalorieTarget: null, ...stamp });
    for (let w = 0; w < 12; w++) {
      const startedAt = new Date(Date.now() - (w * 2 + 1) * DAY), endedAt = new Date(startedAt.getTime() + 45 * 60_000);
      const chosen = EXERCISES.slice(w % 2, (w % 2) + 4);
      rows.workout_sessions.push({ userId, exerciseIds: chosen.map(e => e[0]), exercises: chosen.map(([exerciseId, name, equipment]) => ({ exerciseId, name, equipment, sets: 3 })),
        sets: chosen.flatMap(([exerciseId]) => [0, 1, 2].map(setIndex => ({ setId: `${exerciseId}:${setIndex}`, exerciseId, setIndex, reps: 8, loadKg: 40 + w, status: 'completed', source: 'manual' }))),
        exerciseResults: chosen.map(([exerciseId]) => ({ exerciseId, reps: 24, loadKg: 40 + w })), routineName: 'Full body', startedAt, endedAt, durationSeconds: 2700,
        status: 'completed', origin: 'standalone', timezone: 'UTC', activityDate: endedAt.toISOString().slice(0, 10), pausedSeconds: 0, revision: 13, creditPolicyVersion: 2, createdAt: startedAt, updatedAt: endedAt });
    }
    for (const metric of ['weight', 'chest', 'waist', 'arms', 'benchPress']) for (let w = 0; w < 6; w++) {
      rows.progress_entries.push({ userId, metric, value: 40 + w, unit: ['weight', 'benchPress'].includes(metric) ? 'kg' : 'cm', measuredAt: new Date(Date.now() - w * 7 * DAY), ...stamp });
    }
    rows.notifications.push({ userId, items: [], reminder: null, ...stamp });
  }
  for (const [name, docs] of Object.entries(rows)) await db.collection(name).insertMany(docs);
  for (const name of ['profiles', 'settings', 'nutrition', 'workout_sessions', 'progress_entries', 'notifications', 'coach_programs', 'personal_exercises', 'activity']) await db.collection(name).createIndex({ userId: 1 });
  await db.collection('users').createIndex({ email: 1 }, { unique: true });
  return rows.users.map((user, index) => ({ index, email: user.email, userId: String(user._id) }));
}

/* ---------- the phone ---------- */

const results = [];
let recording = false;
async function request(person, method, path, body, headers = {}) {
  const limit = Object.entries(TIMEOUT_MS).find(([prefix]) => path.startsWith(prefix))?.[1] ?? TIMEOUT_MS.default;
  const started = performance.now();
  let status, json;
  try {
    const response = await fetch(BASE + path, { method, signal: AbortSignal.timeout(limit), body: body && JSON.stringify(body),
      headers: { 'cf-connecting-ip': `10.0.${person.index >> 8}.${person.index & 255}`, ...(body ? { 'content-type': 'application/json' } : {}), ...(person.token ? { authorization: `Bearer ${person.token}` } : {}), ...headers } });
    status = response.status;
    json = await response.json().catch(() => null);
  } catch (error) { status = error.name === 'TimeoutError' ? 'timeout' : 'network'; }
  if (recording) results.push({ method, path: path.split('?')[0], status, ms: performance.now() - started, sentAt: started });
  return { ok: typeof status === 'number' && status < 400, status, json };
}
const get = (person, path) => {
  if (!path.startsWith('/api/home')) return request(person, 'GET', path);
  const version = person.version ? `&version=${encodeURIComponent(person.version)}` : '';
  return request(person, 'GET', path + version).then(r => { if (r.ok && r.json?.version) person.version = r.json.version; return r; });
};
const all = (person, paths) => Promise.all(paths.map(path => get(person, path)));

async function signIn(person) {
  const login = await request(person, 'POST', '/api/auth/session/login', { email: person.email, password: PASSWORD }, { origin: ORIGIN });
  assert(login.ok, `Setup sign-in failed: ${login.status} ${JSON.stringify(login.json)}`);
  person.token = login.json.access_token;
  const device = await request(person, 'POST', '/api/auth/session/device', {}, { 'x-pq-device': '1' });
  assert(device.ok, `Setup device link failed: ${device.status}`);
  person.device = device.json.device_token;
  person.token = null;
}

async function open(person) {
  const started = performance.now();
  const refresh = await request({ ...person, token: null }, 'POST', '/api/auth/session/device/refresh', { token: person.device }, { 'x-pq-device': '1' });
  let ok = refresh.ok;
  if (ok) {
    person.token = refresh.json.access_token; person.device = refresh.json.device_token;
    ok = (await all(person, APP_OPEN[STYLE])).every(r => r.ok);
  }
  return { ok, ms: performance.now() - started };
}

const think = () => sleep((0.4 + 0.6 * Math.random()) * THINK * 1000);

async function session(person, opens) {
  const app = await open(person);
  opens.push(app);
  if (!person.token) return;
  for (const screen of SCREENS[STYLE]) { await think(); await all(person, screen); }
  await think();
  await request(person, 'POST', '/api/nutrition/meals', { name: 'Rice and egg', meal: 'Lunch', calories: 420, protein: 18, carbs: 55, fat: 12, date: dayString(0), time: '12:30', source: 'Manual' });
  await all(person, AFTER_SAVE[STYLE]);
  await think();
  const [exerciseId, name, equipment] = EXERCISES[0];
  const created = await request(person, 'POST', '/api/workouts', { exerciseIds: [exerciseId], exercises: [{ exerciseId, name, equipment, sets: 3 }], startedAt: new Date().toISOString(), origin: 'standalone', timezone: 'UTC', requestKey: `rehearsal-${person.userId}-${Date.now()}` });
  if (!created.ok) return;
  const id = created.json._id ?? created.json.id;
  let revision = created.json.revision ?? 0;
  for (let setIndex = 0; setIndex < 3; setIndex++) {
    await think();
    const saved = await request(person, 'PATCH', `/api/workouts/${id}/sets`, { expectedRevision: revision, result: { setId: `${exerciseId}:${setIndex}`, exerciseId, setIndex, reps: 8, loadKg: 50, loadValue: 50, loadUnit: 'kg', status: 'completed', source: 'manual' } });
    if (!saved.ok) return;
    revision = saved.json.revision;
  }
  await think();
  await request(person, 'POST', `/api/workouts/${id}/complete`, { endedAt: new Date().toISOString(), exerciseResults: [], expectedRevision: revision });
  await all(person, AFTER_SAVE[STYLE]);
}

/* ---------- run ---------- */

const percentile = (values, p) => values.length ? [...values].sort((a, b) => a - b)[Math.max(0, Math.ceil(values.length * p) - 1)] : NaN;
const seconds = ms => Number((ms / 1000).toFixed(2));

/** Waits until no operation has started for 1.5 s (background writes included) and returns the count. */
async function quiet(limiter) {
  for (let last = -1; ; await sleep(1500)) {
    if (limiter.stats.ops === last && !limiter.stats.waiting) return last;
    last = limiter.stats.ops;
  }
}

/** The limiter itself: 300 operations at 100 a second cannot finish in under 2 s. */
async function selfCheck(limiter) {
  const client = await new MongoClient(`mongodb://127.0.0.1:${LIMIT_PORT}/${DB}?directConnection=true`, { maxPoolSize: 50 }).connect();
  limiter.state.rate = 100; limiter.state.latency = 0;
  const before = limiter.stats.ops, started = performance.now();
  await Promise.all(Array.from({ length: 300 }, () => client.db().collection('selfcheck').findOne({})));
  const took = performance.now() - started;
  assert(limiter.stats.ops - before >= 300 && took >= 2000, `Limiter self-check failed: ${limiter.stats.ops - before} ops in ${took} ms`);
  await client.close();
}

/** Half and 95th percentile seconds per route. */
function slowest(rows) {
  const byRoute = {};
  for (const r of rows) (byRoute[`${r.method} ${r.path.replace(/[a-f0-9]{24}/, ':id')}`] ??= []).push(r.ms);
  return Object.fromEntries(Object.entries(byRoute).map(([route, ms]) => [route, `${ms.length}x ${seconds(percentile(ms, 0.5))} / ${seconds(percentile(ms, 0.95))}`]));
}

let limiter, mongo, root;
const phase = name => console.error(`[${Math.round(performance.now() / 1000)}s] ${name}`);
async function main() {
  mkdirSync(tmp, { recursive: true });
  mongo = await new MongoClient(`mongodb://127.0.0.1:${DB_PORT}/${DB}?directConnection=true`, { serverSelectionTimeoutMS: 5000 }).connect();
  limiter = await startLimiter({ port: LIMIT_PORT, target: DB_PORT });
  await new Promise((done, reject) => stub.once('error', reject).listen(STUB_PORT, '127.0.0.1', done));
  await selfCheck(limiter);

  phase('build');
  root = sourceRoot();
  const { build, routes } = buildWorker(root);
  const db = mongo.db();
  phase('seed');
  const people = await seed(db, PEOPLE + 1, await coachContext(root));
  rmSync(join(tmp, 'state'), { recursive: true, force: true });
  phase('start worker');
  await startWorker(build);

  // Setup is not measured and not limited.
  phase('sign in');
  limiter.state.rate = 0;
  for (let i = 0; i < people.length; i += 5) await Promise.all(people.slice(i, i + 5).map(signIn));
  if (opt.warm) for (let i = 0; i < people.length; i += 5) assert((await Promise.all(people.slice(i, i + 5).map(open))).every(app => app.ok), 'Warm-up open failed');
  await quiet(limiter);
  limiter.state.rate = Number(opt.rate); limiter.state.latency = Number(opt.latency);
  await sleep(1500);
  limiter.stats.stamps.length = 0;

  phase('one person alone');
  // The extra account opens first: the day's first open pays for leaderboard snapshots. Then one open alone is counted.
  const extra = people.pop();
  recording = true;
  const count = async () => { const before = await quiet(limiter); const app = await open(extra); return { ops: await quiet(limiter) - before, ...app }; };
  const first = await count(), repeat = await count();
  const alone = results.splice(0);
  const singleClean = first.ok && repeat.ok && !Object.keys(fellBack).length;
  if (!singleClean) {
    console.log(JSON.stringify({ invalid: 'One person alone could not open the app cleanly', fellBackToRender: fellBack, failures: alone.filter(r => !(r.status < 400)) }, null, 2));
    return 2;
  }

  // A save must show at once although the board is shared: 8 glasses on a new day are worth 40 points.
  const points = async () => (await get(extra, '/api/leaderboard?period=all')).json.self.points;
  const beforeSave = await points();
  await request(extra, 'PUT', '/api/nutrition/water', { date: dayString(0), glasses: 8 });
  assert.equal(await points(), beforeSave + 40, 'The leaderboard did not show a save right away');
  await quiet(limiter);

  if (opt.trace) {
    const cost = async (name, act) => { await quiet(limiter); limiter.stats.byName = {}; const before = limiter.stats.ops, at = performance.now(); await act(); const ms = Math.round(performance.now() - at); await quiet(limiter); console.log(`${name}: ${limiter.stats.ops - before} ops, ${ms} ms ${JSON.stringify(limiter.stats.byName)}`); };
    if (STYLE === 'combined') await get(extra, '/api/home?timezone=UTC'); // after the save above: the next one can be "unchanged"
    for (const path of new Set([...APP_OPEN[STYLE], ...SCREENS[STYLE].flat()])) await cost(path, () => get(extra, path));
    await cost('save a meal', () => request(extra, 'POST', '/api/nutrition/meals', { name: 'Rice and egg', meal: 'Lunch', calories: 420, protein: 18, carbs: 55, fat: 12, date: dayString(0), time: '12:30', source: 'Manual' }));
    for (const path of AFTER_SAVE[STYLE]) await cost(`${path} after a save`, () => get(extra, path));
    return 0;
  }

  phase('everyone');
  let finished = 0;
  const opens = [], opsBefore = limiter.stats.ops, started = performance.now();
  limiter.stats.maxWaitMs = 0; limiter.stats.byName = {};
  const everyone = Promise.all(people.slice(0, ARRIVE).map(async (person, i) => { await sleep(WINDOW * 1000 * i / PEOPLE); if (recording) { await session(person, opens); if (recording) finished++; } }));
  const cutOff = await Promise.race([everyone.then(() => false), sleep(MAX * 1000).then(() => true)]);
  recording = false;
  const duration = performance.now() - started;
  if (!cutOff) await quiet(limiter);

  const failed = results.filter(r => !(r.status < 400));
  const byStatus = {};
  for (const r of failed) { const key = `${r.status} ${r.method} ${r.path.replace(/[a-f0-9]{24}/, ':id')}`; byStatus[key] = (byStatus[key] ?? 0) + 1; }
  let peakRequests = 0;
  const at = results.map(r => r.sentAt).sort((a, b) => a - b);
  for (let i = 0, j = 0; i < at.length; i++) { while (at[i] - at[j] >= 1000) j++; peakRequests = Math.max(peakRequests, i - j + 1); }
  const times = [...opens.map(o => o.ok ? o.ms : Infinity), ...Array(ARRIVE - opens.length).fill(Infinity)];
  const show = ms => Number.isFinite(ms) ? seconds(ms) : 'incomplete';
  const failRate = failed.length / results.length;
  const pass = failRate <= 0.01 && percentile(times, 0.95) <= 3000;
  console.log(JSON.stringify({
    style: STYLE, openedBefore: opt.warm, source: opt.source, commit: execFileSync('git', ['-C', repo, 'rev-parse', '--short', /^[0-9a-f]+$/.test(opt.source) ? opt.source : 'HEAD']).toString().trim(),
    homeRouteOn: routes.includes('home'), people: PEOPLE, arrived: ARRIVE, arrivalWindowS: WINDOW, ratePerS: Number(opt.rate), latencyMs: Number(opt.latency), pool: Number(opt.pool ?? 5),
    requests: results.length, peakRequestsPerS: peakRequests, failed: failed.length, failedPercent: Number((failRate * 100).toFixed(2)), failuresByStatus: byStatus,
    fellBackToRender: fellBack,
    appOpenSeconds: { half: show(percentile(times, 0.5)), p95: show(percentile(times, 0.95)), worst: show(Math.max(...times)), incomplete: times.filter(ms => ms === Infinity).length, requestsPerOpen: APP_OPEN[STYLE].length + 1 },
    sessionsFinished: finished, stoppedAtTimeLimit: cutOff,
    databaseOps: { firstOpenOfDay: first.ops, oneAppOpen: repeat.ops, wholeRun: limiter.stats.ops - opsBefore, peakPerSecond: limiter.peakPerSecond(started), longestWaitForSlotS: seconds(limiter.stats.maxWaitMs),
      // More updates than commits: transactions that hit the same document at once and ran again.
      byCommand: limiter.stats.byName },
    requestSeconds: slowest(results),
    runSeconds: seconds(duration), verdict: pass ? 'PASS' : 'FAIL',
  }, null, 2));
  return pass ? 0 : 1;
}

let code = 2;
try { code = await main(); }
catch (error) { console.error(error.stderr?.toString() || error); }
finally {
  stopWorker();
  stub.close(); stub.closeAllConnections();
  await limiter?.close();
  await mongo?.close();
  if (root && root !== repo) unlinkModules(root);
}
process.exit(code);
