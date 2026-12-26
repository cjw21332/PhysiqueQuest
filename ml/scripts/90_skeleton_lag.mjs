// How far the drawn skeleton sits from the body on a phone with slow pose results.
//   node ml/scripts/90_skeleton_lag.mjs pushup_lite    development clips, may be tuned on
//   node ml/scripts/90_skeleton_lag.mjs repval_lite    confirmation, report only
// Replays recorded landmarks (80_extract_raw.py) as late, sparse results through the app's own code and compares
// what is drawn 30 times a second with where the body is at that moment. Percent of torso length.
import { execFileSync } from 'node:child_process';
import { registerHooks } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
registerHooks({ resolve: (name, context, next) => next(/^\.\.?\/[^.]+$/.test(name) ? `${name}.ts` : name, context) });
const load = file => import(pathToFileURL(join(root, file)));
const { createLandmarkFilter } = await load('shared/landmarkFilter.ts');
const { createPoseMotion, jointSlot, poseJoint } = await load('mobile/poseMotion.ts');

const JOINTS = [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];
const SCENARIOS = [4, 6, 10, 15].flatMap(rate => [120, 200, 350].map(latency => ({ rate, latency })));
const CLIPS = 40, SECONDS = 20, STEP = 1000 / 30;

const DUMP = `
import sys, json, glob, numpy as np
files = sorted(glob.glob(sys.argv[1] + '/*.npz')); n = int(sys.argv[2])
out = []
for f in [files[i] for i in np.unique(np.linspace(0, len(files) - 1, n).astype(int))]:
    z = np.load(f); t = z['timestamps_ms']; k = t < float(sys.argv[3]) * 1000
    lm = z['landmarks'][k].astype(float); lm[:, :, 0] *= float(z['aspect'])
    out.append(dict(t=t[k].tolist(), ok=z['detection_mask'][k].tolist(), p=np.round(lm[:, :, [0, 1, 3]], 5).tolist()))
print(json.dumps(out))`;
const clips = dataset => JSON.parse(execFileSync('python', ['-I', '-c', DUMP, join(root, 'ml/data/kp_raw', dataset), String(CLIPS), String(SECONDS)], { maxBuffer: 1 << 29 })).map(prepare);

const median = list => list.length ? [...list].sort((a, b) => a - b)[list.length >> 1] : NaN;
const quantile = (list, q) => { const s = Float64Array.from(list).sort(); return s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))] : NaN; };

/** The recording is only 15 fps and has the detector's own noise, so the reference is lightly smoothed without delay. */
function prepare(clip) {
  const n = clip.t.length;
  clip.ref = clip.p.map((points, i) => points.map((point, j) => i && i < n - 1 && clip.ok[i - 1] && clip.ok[i + 1]
    ? [0, 1].map(a => (clip.p[i - 1][j][a] + 2 * point[a] + clip.p[i + 1][j][a]) / 4) : point));
  clip.torso = median(clip.p.filter((_, i) => clip.ok[i]).map(p => Math.hypot((p[11][0] + p[12][0] - p[23][0] - p[24][0]) / 2, (p[11][1] + p[12][1] - p[23][1] - p[24][1]) / 2)));
  return clip;
}
const at = (clip, rows, time) => {
  let i = Math.min(clip.t.length - 2, Math.max(0, Math.floor(time / (clip.t[1] - clip.t[0]))));
  while (i > 0 && clip.t[i] > time) i--;
  while (i < clip.t.length - 2 && clip.t[i + 1] <= time) i++;
  if (!clip.ok[i] || !clip.ok[i + 1]) return null;
  const u = Math.min(1, Math.max(0, (time - clip.t[i]) / (clip.t[i + 1] - clip.t[i])));
  return JOINTS.map(j => rows[i][j].map((v, a) => v + (rows[i + 1][j][a] - v) * u));
};
const random = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

/** A method gets (points, receivedAt, latencyMs) per result and returns (joint, receipt age) => [x, y]. */
function score(data, scenarios, method) {
  const moving = [], all = [], still = [], jump = [], over = [];
  for (const { rate, latency } of scenarios) for (const [c, clip] of data.entries()) {
    if (!(clip.torso > 0.05)) continue;
    const rnd = random(1 + c), end = clip.t[clip.t.length - 1], results = [];
    for (let capture = 0, last = -1; capture < end; capture += 1000 / rate * (0.8 + 0.4 * rnd())) {
      const age = latency * (0.7 + 0.6 * rnd()), received = Math.max(last + 5, capture + age);
      last = received;
      const row = at(clip, clip.p, capture);
      if (row) results.push({ received, latency: received - capture, row });
    }
    const model = method(), track = JOINTS.map(() => []);
    let next = 0, draw = null, since = 0;
    for (let now = 0; now < end; now += STEP) {
      while (next < results.length && results[next].received <= now) {
        const { received, latency: late, row } = results[next++];
        const points = Array.from({ length: 33 }, () => ({ x: 0, y: 0, visibility: 0 }));
        JOINTS.forEach((j, k) => { points[j] = { x: row[k][0], y: row[k][1], visibility: row[k][2] }; });
        draw = model(points, received, late); since = received;
      }
      const ref = at(clip, clip.ref, now), raw = at(clip, clip.p, now);
      JOINTS.forEach((j, k) => track[k].push(draw && ref && now - since < 600 && raw[k][2] >= 0.55 ? { d: draw(j, now - since), r: ref[k] } : null));
    }
    for (const line of track) for (let i = 15; i < line.length - 15; i++) {
      const here = line[i], before = line[i - 1];
      if (!here || !before) continue;
      const error = Math.hypot(here.d[0] - here.r[0], here.d[1] - here.r[1]) / clip.torso * 100;
      // Cuts between shots are not movement.
      const window = line.slice(i - 15, i + 16);
      if (window.some(p => !p)) continue;
      const span = Math.max(...[0, 1].map(a => Math.max(...window.map(p => p.r[a])) - Math.min(...window.map(p => p.r[a])))) / clip.torso;
      if (span > 3) continue;
      all.push(error);
      const step = Math.hypot(here.d[0] - before.d[0] - here.r[0] + before.r[0], here.d[1] - before.d[1] - here.r[1] + before.r[1]) / clip.torso * 100;
      if (span < 0.05) still.push(step);
      if (span > 0.2) { moving.push(error); jump.push(step); }
      for (const a of [0, 1]) for (const sign of [1, -1]) {
        const r = window.map(p => p.r[a] * sign);
        if (Math.max(...r) === r[15] && r[15] - Math.max(Math.min(...r.slice(0, 15)), Math.min(...r.slice(16))) > 0.2 * clip.torso && r[15] > r[14])
          over.push(Math.max(0, Math.max(...window.map(p => p.d[a] * sign)) - r[15]) / clip.torso * 100);
      }
    }
  }
  const q = (list, p) => +quantile(list, p).toFixed(1);
  return { moving50: q(moving, .5), moving95: q(moving, .95), all50: q(all, .5), all95: q(all, .95), jump95: q(jump, .95), still50: +quantile(still, .5).toFixed(2), still95: +quantile(still, .95).toFixed(2), still99: +quantile(still, .99).toFixed(2), over50: q(over, .5), over95: q(over, .95) };
}
const today = () => {
  const filter = createLandmarkFilter();
  return (points, received) => { const held = filter.update(points, received); return j => [held[j].x, held[j].y]; };
};
const held = () => points => j => [points[j].x, points[j].y];
const moved = knowsLatency => () => {
  const motion = createPoseMotion();
  return (points, received, late) => { const pose = motion.update(points, received, knowsLatency ? late : undefined); return (j, age) => { const p = poseJoint(pose, jointSlot(j), age); return [p.x, p.y]; }; };
};

const dataset = process.argv[2] ?? 'pushup_lite', data = clips(dataset);
const METHODS = { 'before (filtered, held)': today, 'raw, held': held, 'new, latency unknown': moved(false), 'new': moved(true) };
console.log(`${dataset}: ${data.length} clips, percent of torso length\n${''.padEnd(12)}${''.padEnd(24)}` + ['move p50', 'move p95', 'all p50', 'all p95', 'jump p95', 'still p50', 'still p95', 'still p99', 'over p50', 'over p95'].map(v => v.padStart(10)).join(''));
const line = (label, name, scenarios) => console.log(label.padEnd(12) + name.padEnd(24) + Object.values(score(data, scenarios, METHODS[name])).map(v => String(v).padStart(10)).join(''));
for (const s of SCENARIOS) for (const name of ['before (filtered, held)', 'new']) line(`${s.rate}/s ${s.latency}ms`, name, [s]);
for (const name of Object.keys(METHODS)) line('ALL', name, SCENARIOS);
