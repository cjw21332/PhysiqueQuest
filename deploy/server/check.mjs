// Checks the local trial from the outside, then measures it. Only talks to localhost and the throwaway database.
//   node deploy/server/check.mjs            routes only
//   node deploy/server/check.mjs load 10    routes, then 10 s of load
//   node deploy/server/check.mjs kill 20    routes, then load while one API copy is stopped and started again
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createRequire } from 'node:module';
import { promisify } from 'node:util';

process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0'; // Caddy's own certificate, localhost only
process.removeAllListeners('warning');
const require = createRequire(new URL('../../backend/package.json', import.meta.url));
const mongoose = require('mongoose'), bcrypt = require('bcryptjs');
const run = promisify(execFile), SITE = 'https://localhost:8443', [mode = '', seconds = '10'] = process.argv.slice(2);
const db = (await mongoose.createConnection('mongodb://127.0.0.1:27118/physiquequest_local?directConnection=true').asPromise()).db;
await db.collection('auth_rate_limits').deleteMany({}); // sign-in limits from the last trial
const _id = new mongoose.Types.ObjectId(), email = `trial-${_id}@example.test`, password = 'Trial-only-1234';
await db.collection('users').insertOne({ _id, email, name: 'Trial', passwordHash: await bcrypt.hash(password, 10), role: 'user', isActive: true, emailVerified: true, authPolicyVersion: 2, sessionVersion: 0, failedLoginAttempts: 0, deletedAt: null, createdAt: new Date() });
await db.collection('account_lifecycle').insertOne({ _id, status: 'active', generation: 0, writeVersion: 0 });
await db.collection('learned_foods').updateOne({ _id: 100000000001 }, { $set: { key: 'kare', name: 'Kare-kare', words: ['kare'], status: 'estimate', kcal: 125.5, protein: 8.5, carbs: 6.5, fat: 7.3, fiber: 2, urls: [], rejectedUrls: [], version: 1, history: [], createdAt: new Date(), updatedAt: new Date() } }, { upsert: true });
await db.collection('food_names').updateOne({ _id: 'kare' }, { $set: { food: 100000000001, name: 'Kare-kare' } }, { upsert: true });

const call = async (path, { method = 'GET', body, token } = {}) => {
  const response = await fetch(SITE + path, { method, headers: { origin: SITE, ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body && JSON.stringify(body) });
  const text = await response.text(); let json; try { json = JSON.parse(text); } catch { /* a page */ }
  return { status: response.status, json, text };
};
const check = (name, ok, detail) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`, ok ? '' : JSON.stringify(detail ?? '').slice(0, 300)); if (!ok) process.exitCode = 1; };

check('ready, with the database', (await call('/ready')).status === 200);
check('website', (await call('/login')).text.includes('PhysiqueQuest'));
check('no entry without signing in', (await call('/api/nutrition')).status === 401);
const login = await call('/api/auth/login', { method: 'POST', body: { email, password } }), token = login.json?.access_token;
check('sign in', Boolean(token), login);
const signed = (path, options) => call(path, { token, ...options });
const day = new Date().toISOString().slice(0, 10);
const meal = await signed('/api/nutrition/meals', { method: 'POST', body: { name: 'Nilagang baboy', meal: 'Lunch', calories: 291, detail: '', time: '12:00', protein: 20.7, carbs: 11.7, fat: 17.7, date: day } });
check('save a meal', meal.status === 201, meal);
check('read it back', (await signed('/api/nutrition')).json?.meals?.some(row => row.name === 'Nilagang baboy'));
const nilaga = await signed('/api/nutrition/foods/900000044');
check('our own food', nilaga.json?.per_100g?.kcal === 97, nilaga);
const learned = await signed('/api/nutrition/foods/learned');
check('learned foods for phones', learned.json?.foods?.[0]?.name === 'Kare-kare', learned);
check('only what changed since', (await signed(`/api/nutrition/foods/learned?since=${new Date(Date.now() + 60_000).toISOString()}`)).json?.foods?.length === 0);
const report = await signed('/api/nutrition/foods/100000000001/report', { method: 'POST' });
check('report wrong numbers', report.status === 201, report);
const web = await signed('/api/nutrition/foods/web', { method: 'POST', body: { name: 'kare kare' } });
check('web search route, food already known', web.json?.food?.fdc_id === 100000000001, web);
check('coach service', [200, 503].includes((await call('/api/coach-service/exercises?limit=1')).status), await call('/api/coach-service/exercises?limit=1'));

if (mode) {
  // 25 accounts reading what the app reads when it opens. Request-limited routes are left out: a limit is not a slow server.
  const PATHS = process.env.ONLY ? [process.env.ONLY] : ['/api/nutrition', '/api/workouts?limit=20', '/api/settings', '/api/activity/state?timezone=UTC', '/api/nutrition/foods/900000044'], rows = [], people = [];
  const passwordHash = await bcrypt.hash(password, 10);
  for (let i = 0; i < Number(process.env.PEOPLE ?? 25); i++) {
    const id = new mongoose.Types.ObjectId(), address = `trial-${id}@example.test`;
    await db.collection('users').insertOne({ _id: id, email: address, name: 'Trial', passwordHash, role: 'user', isActive: true, emailVerified: true, authPolicyVersion: 2, sessionVersion: 0, failedLoginAttempts: 0, deletedAt: null, createdAt: new Date() });
    await db.collection('account_lifecycle').insertOne({ _id: id, status: 'active', generation: 0, writeVersion: 0 });
    const signedIn = await call('/api/auth/login', { method: 'POST', body: { email: address, password } });
    if (signedIn.json?.access_token) people.push(signedIn.json.access_token);
  }
  console.log(`${people.length} accounts signed in`);
  assert(people.length, 'Nobody could sign in');
  const end = Date.now() + Number(seconds) * 1000;
  // The food route allows 60 a minute per person, so it is asked once in a while only.
  const user = async index => { for (let i = index, foods = 0; Date.now() < end; i++) { let path = PATHS[i % PATHS.length]; if (path.includes('/foods/') && foods++ >= 40) path = PATHS[0]; const at = performance.now(); let status; try { const response = await fetch(SITE + path, { signal: AbortSignal.timeout(15_000), headers: { authorization: `Bearer ${people[index % people.length]}` } }); await response.arrayBuffer(); status = response.status; } catch (error) { status = error.name === 'TimeoutError' ? 'hung 15 s' : 'no answer'; } rows.push({ path, status, ms: performance.now() - at }); } };
  const outage = mode === 'kill' ? (async () => {
    const { stdout } = await run('docker', ['ps', '-q', '--filter', 'name=physiquequest-api-1']); const id = stdout.trim(); assert(id, 'No API copy to stop');
    await new Promise(done => setTimeout(done, Number(seconds) * 250)); console.log('killing one copy'); await run('docker', ['kill', id]);
    await new Promise(done => setTimeout(done, Number(seconds) * 250)); console.log('starting it again'); await run('docker', ['start', id]);
  })() : null;
  await Promise.all(Array.from({ length: Number(process.env.PEOPLE ?? 25) }, (_, index) => user(index))); await outage;
  const at = (list, share) => Math.round(list.map(row => row.ms).sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * share))]);
  const statuses = Object.fromEntries([...new Set(rows.map(row => row.status))].map(status => [status, rows.filter(row => row.status === status).length]));
  console.log(`${process.env.PEOPLE ?? 25} people at once, ${seconds} s: ${Math.round(rows.length / Number(seconds))} answers a second, half within ${at(rows, 0.5)} ms, 95% within ${at(rows, 0.95)} ms, results ${JSON.stringify(statuses)}`);
  for (const path of PATHS) { const list = rows.filter(row => row.path === path); console.log(`  ${path}: half ${at(list, 0.5)} ms, 95% ${at(list, 0.95)} ms, slowest ${at(list, 1)} ms, over 1 s: ${list.filter(row => row.ms > 1000).length} of ${list.length}`); }
}
process.exit();
