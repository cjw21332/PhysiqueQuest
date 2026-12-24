/** Rep-by-rep review of any exercise from one phone video: what moved, how far, how fast, and what to fix. Pure; runs on the device. */
import { fullShare, usualRange } from '../../shared/repCycle.ts';
import { SPECS } from '../../shared/poseConfig.ts';
import type { PatternId } from '../../shared/exerciseEngine.ts';

export type Point = { x: number; y: number };
export type Joint = { x: number; y: number; visibility?: number };
/** Coordinates are pixels of the analysed frame. `bar` is the plate centre when one was found. */
export type Sample = { t: number; body: Joint[] | null; bar?: Point | null; /** The picture changed to another scene just before this one. */ cut?: boolean };

/** True where the scene changes. `changes` is how much each small picture differs from the one before, 0 to 255. */
export function sceneCuts(changes: number[]): boolean[] {
  const usual = median(changes);
  // Real sets stay near 20 even up close; a cut to another scene measured 40 to 70.
  return changes.map(change => change > 35 && change > usual * 8);
}
const SEEN = 0.5;
const seen = (joint?: Joint): joint is Joint => Boolean(joint) && (joint!.visibility ?? 1) >= SEEN;
const sorted = (values: number[]) => [...values].sort((a, b) => a - b);
const quantile = (values: number[], share: number) => { const list = sorted(values); return list.length ? list[Math.min(list.length - 1, Math.max(0, Math.round((list.length - 1) * share)))] : 0; };
const median = (values: number[]) => quantile(values, 0.5);
const known = (values: (number | null)[]) => values.filter((value): value is number => value !== null);
const spread = (values: (number | null)[]) => { const list = known(values); return list.length < 6 ? 0 : quantile(list, 0.95) - quantile(list, 0.05); };
const middle = (body: Joint[], a: number, b: number): Point | null => { const pair = [body[a], body[b]].filter(seen); return pair.length ? { x: pair.reduce((s, p) => s + p.x, 0) / pair.length, y: pair.reduce((s, p) => s + p.y, 0) / pair.length } : null; };

function bend(body: Joint[] | null, [a, b, c]: readonly number[]) {
  if (!body || !seen(body[a]) || !seen(body[b]) || !seen(body[c])) return null;
  const ux = body[a].x - body[b].x, uy = body[a].y - body[b].y, vx = body[c].x - body[b].x, vy = body[c].y - body[b].y, size = Math.hypot(ux, uy) * Math.hypot(vx, vy);
  return size ? Math.acos(Math.max(-1, Math.min(1, (ux * vx + uy * vy) / size))) * 180 / Math.PI : null;
}
/** The clearer side's shoulder and hip. */
export function torsoLine(body: Joint[] | null): [Joint, Joint] | null {
  if (!body) return null;
  const clear = (a: number, b: number) => Math.min(body[a]?.visibility ?? 0, body[b]?.visibility ?? 0);
  const [s, h] = clear(11, 23) >= clear(12, 24) ? [11, 23] : [12, 24];
  return seen(body[s]) && seen(body[h]) ? [body[s], body[h]] : null;
}
/** Degrees above horizontal: 90 upright, 0 lying, negative with the head lower than the hips. */
export function torsoAngle(body: Joint[] | null) { const line = torsoLine(body); return line && Math.atan2(line[1].y - line[0].y, Math.abs(line[1].x - line[0].x)) * 180 / Math.PI; }

/** Side-on limbs keep their length, so a segment that suddenly stretches, or sits behind a plate, is a guess. */
export function believable(samples: Sample[], plateRadius = 0): Sample[] {
  const parts = [[11, 23], [23, 25], [25, 27], [12, 24], [24, 26], [26, 28], [11, 13], [13, 15], [12, 14], [14, 16]];
  const length = (body: Joint[], [a, b]: number[]) => Math.hypot(body[a].x - body[b].x, body[a].y - body[b].y);
  const longest = parts.map(part => quantile(samples.flatMap(({ body }) => (body && seen(body[part[0]]) && seen(body[part[1]]) ? [length(body, part)] : [])), 0.9));
  return samples.map(sample => {
    if (!sample.body) return sample;
    const body = sample.body.map(joint => ({ ...joint }));
    // Limbs pointing at the camera look short, so only an impossible stretch is rejected.
    parts.forEach((part, index) => { if (longest[index] && length(body, part) > longest[index] * 1.4) body[part[1]].visibility = 0; });
    if (sample.bar && plateRadius) for (const index of [13, 14, 15, 16, 25, 26, 27, 28]) if (Math.hypot(body[index].x - sample.bar.x, body[index].y - sample.bar.y) < plateRadius) body[index].visibility = 0;
    return { ...sample, body };
  });
}

// ---------- scale ----------
/** Share of standing height for each segment (Drillis and Contini). */
const SHARE: [number, number, number][] = [[11, 23, 0.288], [12, 24, 0.288], [23, 25, 0.245], [24, 26, 0.245], [25, 27, 0.246], [26, 28, 0.246], [11, 13, 0.186], [12, 14, 0.186], [13, 15, 0.146], [14, 16, 0.146]];
/** Centimetres per pixel at the lifter, from their height. The torso counts most because it is the steadiest reading. */
export function bodyScale(samples: Sample[], heightCm: number) {
  const readings = SHARE.flatMap(([a, b, share], index) => {
    const lengths = samples.flatMap(({ body }) => (body && seen(body[a]) && seen(body[b]) ? [Math.hypot(body[a].x - body[b].x, body[a].y - body[b].y)] : []));
    return lengths.length < Math.max(5, samples.length * 0.2) ? [] : Array<number>(index < 2 ? 3 : 1).fill(share * heightCm / quantile(lengths, 0.9));
  });
  return readings.length ? median(readings) : null;
}

/** Body size, spread of each part and which way the camera faces. */
function describe(samples: Sample[]) {
  const size = median(samples.flatMap(({ body }) => { const line = torsoLine(body); return line ? [Math.hypot(line[0].x - line[1].x, line[0].y - line[1].y)] : []; })) || 1;
  const width = median(samples.flatMap(({ body }) => (body && seen(body[11]) && seen(body[12]) ? [Math.abs(body[11].x - body[12].x)] : [])));
  return { travel: (points: (Point | null)[]) => Math.hypot(spread(points.map(p => p && p.x)), spread(points.map(p => p && p.y))) / size, frontal: width / size > 0.5 };
}

// ---------- the review ----------
export type FaultId = 'hitch' | 'depth' | 'range' | 'lockout' | 'hips_first' | 'body_line' | 'swing' | 'pivot' | 'forward' | 'dropped' | 'slowing';
export type Rep = {
  /** Sample indexes: the effort begins and ends. */
  start: number; top: number;
  meanSpeed: number; peakSpeed: number; slowest: number; seconds: number; lowerSeconds: number | null; travelCm: number; /** Null when a plate hides the working joint. */ rangeDeg: number | null;
  /** Distance off the guide line. For curls and raises `driftCm` is how far the anchor joint wandered. */
  forwardCm: number; towardCm: number; driftCm: number; backCm: number; heldSeconds: number;
  startTorso: number | null; endTorso: number | null; swingDeg: number | null; endAngle: number | null; depthCm: number | null;
  faults: FaultId[]; good: boolean;
};
export type Guide = 'vertical' | 'horizontal' | 'anchor';
export type Review = {
  pattern: PatternId; label: string; reps: Rep[]; speed: number[]; path: (Point | null)[]; torso: (number | null)[]; cmPerPx: number;
  guide: Guide; anchor: string | null; facing: -1 | 0 | 1; sideOn: boolean; tracked: string;
  fixFirst: { id: FaultId; title: string; cue: string } | null; notes: string[];
};

/** Effort is straightening out of the bend, not going into it. */
const PUSH_BACK: ReadonlySet<PatternId> = new Set<PatternId>(['squat', 'lunge', 'hinge', 'horizontal_push', 'dip']);
/** Joint that should stay put while the limb swings around it. */
const ANCHOR: Partial<Record<PatternId, [number, number, string]>> = { curl: [13, 14, 'Elbow'], triceps_extension: [13, 14, 'Elbow'], lateral_raise: [11, 12, 'Shoulder'], front_raise: [11, 12, 'Shoulder'], chest_fly: [11, 12, 'Shoulder'], reverse_fly: [11, 12, 'Shoulder'], pullover: [11, 12, 'Shoulder'], leg_extension: [25, 26, 'Knee'], leg_curl: [25, 26, 'Knee'], leg_abduction: [23, 24, 'Hip'], hip_adduction: [23, 24, 'Hip'] };
type Part = 'hands' | 'shoulders' | 'hips' | 'ankles' | 'knees';
const BODY: Record<Part, [number, number, string]> = { hands: [15, 16, 'your hands'], shoulders: [11, 12, 'your shoulders'], hips: [23, 24, 'your hips'], ankles: [27, 28, 'your feet'], knees: [25, 26, 'your knees'] };
const MOVES: Partial<Record<PatternId, Part[]>> = {
  squat: ['shoulders'], lunge: ['shoulders'], hip_thrust: ['hips'], calf_raise: ['hips', 'shoulders'], crunch: ['shoulders'], core_flexion: ['shoulders', 'ankles', 'knees'], hip_extension: ['shoulders', 'ankles'],
  leg_curl: ['ankles'], leg_extension: ['ankles'], leg_abduction: ['ankles', 'knees'], hip_adduction: ['ankles', 'knees'], high_knees: ['knees'], mountain_climber: ['knees'],
};
const NO_SWING: ReadonlySet<PatternId> = new Set<PatternId>(['curl', 'triceps_extension', 'lateral_raise', 'front_raise', 'upright_row', 'horizontal_pull', 'vertical_pull', 'vertical_push', 'reverse_fly']);
const STANDING_LIFTS: ReadonlySet<PatternId> = new Set<PatternId>(['squat', 'hinge', 'lunge']);
/** Straightest the working joint should end the effort, degrees, with what to say when it does not. */
const FINISH: Partial<Record<PatternId, [number, string, string]>> = {
  squat: [158, 'You do not stand all the way up', 'Finish each rep with your knees and hips straight.'], hinge: [158, 'You do not finish standing tall', 'Drive your hips through and stand tall before you lower the weight.'],
  hip_thrust: [155, 'Your hips stop short of the top', 'Lift until your shoulders, hips and knees make a straight line, then squeeze.'],
  horizontal_push: [148, 'Your arms do not straighten', 'Press until your arms are straight at the end of each rep.'], vertical_push: [148, 'Your arms do not straighten', 'Press until your arms are straight overhead.'],
  dip: [148, 'Your arms do not straighten', 'Push up until your arms are straight.'], triceps_extension: [148, 'Your arms do not straighten', 'Straighten your elbows fully and pause.'], leg_extension: [148, 'Your legs do not straighten', 'Straighten your knees fully and pause.'],
};
/** Worst first: a failed or risky rep outranks an inefficient one. */
export const FAULTS: Record<FaultId, { title: string; cue: string }> = {
  hitch: { title: 'The weight dropped partway up', cue: 'Use a lighter weight and keep it moving in one smooth motion.' },
  hips_first: { title: 'Your hips rise before your chest', cue: 'Brace first, then lift your chest and hips together.' },
  body_line: { title: 'Your hips sag or lift', cue: 'Squeeze your glutes and keep a straight line from shoulders to ankles.' },
  depth: { title: 'Your squat is too high', cue: 'Sit lower until your hip crease passes the top of your knee. Use less weight if you cannot.' },
  swing: { title: 'You swing your body to move the weight', cue: 'Brace, stay still and pick a weight you can move without leaning.' },
  range: { title: 'Some reps are cut short', cue: 'Move through the same full range on every rep, even if you need less weight.' },
  lockout: { title: 'You stop before the end of the rep', cue: 'Finish each rep fully, then pause for a moment.' },
  forward: { title: 'The weight drifts away from you', cue: 'Keep it over the middle of your feet and close to your body.' },
  pivot: { title: 'Your upper arm moves too much', cue: 'Pin your elbow in place and let only your forearm swing.' },
  dropped: { title: 'You drop the weight on the way down', cue: 'Take about two seconds to lower each rep.' },
  slowing: { title: 'You slowed down a lot', cue: 'Stop a rep or two earlier, or rest longer before the next set.' },
};
const FAILS: ReadonlySet<FaultId> = new Set<FaultId>(['hitch', 'depth', 'range', 'lockout', 'swing', 'body_line']);

/** Fill gaps, drop single stray readings, then smooth over time. */
function smooth(values: (number | null)[], times: number[], sigma: number) {
  const have = values.flatMap((value, index) => (value === null ? [] : [index]));
  if (!have.length) return [];
  let next = 0;
  const filled = values.map((value, index) => {
    if (value !== null) return value;
    while (next < have.length && have[next] < index) next++;
    const right = have[next], left = have[next - 1];
    if (left === undefined || right === undefined) return values[right ?? left]!;
    return values[left]! + (values[right]! - values[left]!) * (times[index] - times[left]) / (times[right] - times[left]);
  });
  const steady = filled.map((value, index) => (index && index < filled.length - 1 ? sorted([filled[index - 1], value, filled[index + 1]])[1] : value));
  return steady.map((_, index) => {
    let total = 0, weight = 0;
    const add = (k: number) => { const w = Math.exp(-(((times[k] - times[index]) / sigma) ** 2) / 2); total += steady[k] * w; weight += w; };
    for (let k = index; k >= 0 && times[index] - times[k] <= sigma * 3; k--) add(k);
    for (let k = index + 1; k < steady.length && times[k] - times[index] <= sigma * 3; k++) add(k);
    return total / weight;
  });
}

/** Rises of the effort signal that resemble the rest of the set. */
function efforts(signal: number[], smallest: number) {
  if (signal.length < 4) return [];
  const turn = Math.max(smallest, (quantile(signal, 0.97) - quantile(signal, 0.03)) * 0.3), found: { start: number; top: number }[] = [];
  let low = 0, high = 0, rising = false;
  for (let i = 1; i < signal.length; i++) {
    if (!rising) { if (signal[i] <= signal[low]) low = i; else if (signal[i] - signal[low] >= turn) { rising = true; high = i; } }
    else if (signal[i] > signal[high]) high = i;
    else if (signal[high] - signal[i] >= turn) { found.push({ start: low, top: high }); rising = false; low = i; }
  }
  if (rising) found.push({ start: low, top: high });
  const usual = median(found.map(rep => signal[rep.top] - signal[rep.start]));
  return found.filter(rep => signal[rep.top] - signal[rep.start] >= usual * 0.45);
}

/** For exercises without rules of their own: the joint that bends the most, one pattern per joint. */
function busiest(samples: Sample[]): PatternId {
  const swing = (pattern: PatternId) => Math.max(...(['left', 'right'] as const).map(side => { const values = samples.map(sample => bend(sample.body, SPECS[pattern].joints[side])); return known(values).length > samples.length * 0.3 ? spread(values) : 0; }));
  return (['curl', 'squat', 'lateral_raise', 'hinge'] as const).map(pattern => ({ pattern, value: swing(pattern) })).sort((a, b) => b.value - a.value)[0].pattern;
}

/** Pass null for an exercise with no rules of its own: its reps are measured, but no exercise-specific fault is claimed. */
export function reviewMovement(raw: Sample[], rules: PatternId | null, { cmPerPx, plateRadius }: { cmPerPx: number; plateRadius?: number }): Review {
  const pattern = rules ?? busiest(raw), samples = believable(raw, plateRadius), times = samples.map(sample => sample.t), spec = SPECS[pattern], d = describe(samples);
  const hasBar = samples.filter(sample => sample.bar).length > samples.length * 0.5, sideOn = !d.frontal, anchor = rules ? ANCHOR[pattern] : undefined;
  const sides = (['left', 'right'] as const).map(side => samples.map(sample => bend(sample.body, spec.joints[side])));
  const worth = sides.map(values => known(values).length * Math.min(60, spread(values))), lead = worth[0] >= worth[1] ? 0 : 1;
  // Path of the load: the plate when there is one, otherwise the body part that carries it.
  const at = (part: Part) => samples.map(({ body }) => (body ? part === 'shoulders' || part === 'hips' ? middle(body, BODY[part][0], BODY[part][1]) : seen(body[BODY[part][lead]]) ? body[BODY[part][lead]] : null : null));
  const parts = rules ? MOVES[pattern] ?? (d.travel(at('hands')) < d.travel(at('shoulders')) * 0.6 ? ['shoulders' as const] : ['hands' as const]) : (['hands', 'shoulders', 'hips', 'knees', 'ankles'] as const);
  const part = [...parts].sort((a, b) => d.travel(at(b)) - d.travel(at(a)))[0];
  const points: (Point | null)[] = hasBar ? samples.map(sample => sample.bar ?? null) : at(part);
  // With no rules to say which way is the effort, it is the way up.
  const upward = () => { const mid = median(known(sides[lead])), y = (above: boolean) => median(points.flatMap((p, i) => { const bent = sides[lead][i]; return p && bent !== null && bent > mid === above ? [p.y] : []; })); return y(true) <= y(false) ? 1 : -1; };
  const sign = rules ? Math.sign(spec.peakAngle - spec.startAngle) * (PUSH_BACK.has(pattern) ? -1 : 1) : upward();
  const signal = (values: (number | null)[]) => smooth(values.map(value => (value === null ? null : value * sign)), times, 90);
  const angle = signal(sides[lead]), smallest = Math.max(8, spec.minRom * 0.35);
  const xs = smooth(points.map(p => p && p.x), times, 90), ys = smooth(points.map(p => p && p.y), times, 90);
  const path = points.map((p, index) => (p ? { x: xs[index], y: ys[index] } : null));

  const nose = samples.flatMap(({ body }) => { const line = torsoLine(body); return body && seen(body[0]) && line ? [body[0].x - line[0].x] : []; });
  const toes = samples.flatMap(({ body }) => (body ? [[29, 31], [30, 32]].filter(([heel, toe]) => seen(body[heel]) && seen(body[toe])).map(([heel, toe]) => body[toe].x - body[heel].x) : []));
  const facing = (d.frontal ? 0 : Math.sign(median(toes.length > samples.length / 4 ? toes : nose))) as -1 | 0 | 1;
  const torso = samples.map(sample => torsoAngle(sample.body));

  // A plate shows a standing lift more cleanly than a half-hidden joint does.
  let found = hasBar && STANDING_LIFTS.has(pattern) ? efforts(ys.map(y => -y * cmPerPx), 12) : efforts(angle, smallest);
  // Walking a bar out of the rack or back into it travels sideways; it is not a rep.
  if (STANDING_LIFTS.has(pattern)) found = found.filter(({ start, top }) => Math.abs(xs[top] - xs[start]) < Math.max(25 / cmPerPx, Math.abs(ys[top] - ys[start]) * 0.6));
  // No lifter in view, no rep: clips often end on a title card or a cut.
  found = found.filter(({ start, top }) => { const span = samples.slice(start, top + 1); return !samples.slice(start + 1, top + 2).some(sample => sample.cut) && span.filter((sample, k) => sample.body && points[start + k]).length >= span.length * 0.5; });
  if (spec.mode === 'per_side' && !hasBar && known(sides[1 - lead]).length > samples.length * 0.5) {
    // Alternating limbs: add the other side's reps when they fall between this side's.
    const second = efforts(signal(sides[1 - lead]), smallest).filter(rep => !found.some(mine => Math.abs(times[mine.top] - times[rep.top]) < Math.max(200, (times[rep.top] - times[rep.start]) * 0.5)));
    if (second.length >= found.length * 0.6) found = [...found, ...second].sort((a, b) => a.top - b.top);
  }

  /** Median over a stretch of time; null when too few readings agree, so one bad guess cannot decide a rep. */
  const window = (values: (number | null)[], a: number, b: number) => { const list = values.filter((value, index): value is number => value !== null && times[index] >= a && times[index] <= b); if (list.length < 2) return null; const m = median(list); return list.filter(value => Math.abs(value - m) <= 12).length >= list.length * 0.6 ? m : null; };
  const away = (a: number, b: number) => Math.hypot(xs[b] - xs[a], ys[b] - ys[a]) * cmPerPx;
  const speed = times.map((_, index) => { const a = Math.max(0, index - 1), b = Math.min(times.length - 1, index + 1); return xs.length && times[b] > times[a] ? away(a, b) / (times[b] - times[a]) * 10 : 0; });
  const flat = median(found.map(rep => Math.abs(xs[rep.top] - xs[rep.start]))) > median(found.map(rep => Math.abs(ys[rep.top] - ys[rep.start])));
  const guide: Guide = anchor ? 'anchor' : flat ? 'horizontal' : 'vertical';
  // With a plate over the legs, how far the plate went says more than a hidden joint.
  const reach = (rep: { start: number; top: number }) => (hasBar ? away(rep.start, rep.top) : Math.abs(angle[rep.top] - angle[rep.start])), best = usualRange(found.map(reach)), needed = fullShare(found.map(reach));
  const hipDrop = samples.map(({ body }) => { const [hip, knee] = lead ? [24, 26] : [23, 25]; return body && seen(body[hip]) && seen(body[knee]) ? (body[hip].y - body[knee].y) * cmPerPx : null; });

  const reps = !xs.length ? [] : found.map(({ start, top }, order): Rep => {
    const still = Math.max(0.04, Math.max(...speed.slice(start, top + 1)) * 0.12);
    let from = start, to = top, held = top, back = top;
    while (from < top - 1 && speed[from] < still) from++;
    while (to > from + 1 && speed[to] < still) to--;
    while (held + 1 < times.length && away(held + 1, top) < 2) held++;
    while (back > from && away(back - 1, top) < 2) back--;
    const way = guide === 'horizontal' ? Math.sign(xs[top] - xs[start]) || 1 : Math.sign(ys[top] - ys[start]) || -1;
    let forwardCm = 0, towardCm = 0, backCm = 0, furthest = 0, travelCm = 0;
    for (let i = from; i <= to; i++) {
      if (i > from) travelCm += away(i - 1, i);
      const aside = (guide === 'horizontal' ? ys[i] - ys[from] : (xs[i] - xs[from]) * (facing || 1)) * cmPerPx, along = (guide === 'horizontal' ? xs[i] - xs[from] : ys[i] - ys[from]) * way * cmPerPx;
      forwardCm = Math.max(forwardCm, aside); towardCm = Math.max(towardCm, -aside);
      furthest = Math.max(furthest, along); if (!anchor) backCm = Math.max(backCm, furthest - along);
    }
    let driftCm = Math.max(forwardCm, towardCm);
    if (anchor) {
      // Arms are measured against the hip, so stepping or leaning as a whole is not counted twice.
      const own = anchor[2] === 'Knee' || anchor[2] === 'Hip';
      const joint = samples.slice(from, to + 1).flatMap(({ body }) => { const p = body?.[anchor[lead]], hip = torsoLine(body)?.[1]; return seen(p) && hip ? [{ x: p.x - (own ? 0 : hip.x), y: p.y - (own ? 0 : hip.y) }] : []; });
      driftCm = joint.length > 2 ? Math.hypot(spreadOf(joint.map(p => p.x)), spreadOf(joint.map(p => p.y))) * cmPerPx : 0;
      forwardCm = towardCm = 0;
    }
    const seconds = Math.max(0.05, (times[to] - times[from]) / 1000), rangeDeg = angle.length && !hasBar ? Math.abs(angle[top] - angle[start]) : null;
    // Lowering ends once the load is back near where it started and slows down.
    const until = found[order + 1]?.start ?? times.length - 1;
    let settle = held;
    while (settle < until && !(settle > held + 1 && speed[settle] < still && away(settle, from) < Math.max(6, travelCm * 0.3))) settle++;
    const lowerSeconds = settle > held + 1 && away(settle, top) > away(from, top) * 0.6 ? (times[settle] - times[held]) / 1000 : null;
    const edge = Math.floor((to - from) * 0.15), inner = speed.slice(from + edge, Math.max(from + edge + 1, to - edge)), during = known(torso.slice(from, to + 1));
    const startTorso = window(torso, times[from] - 350, times[from] + 60), endTorso = window(torso, times[back] - 40, times[held] + 40), swingDeg = during.length > 3 ? spreadOf(during) : null;
    const endAngle = window(sides[lead], times[back] - 60, times[held] + 60), depthCm = rules === 'squat' && sideOn ? window(hipDrop, times[start] - 150, times[start] + 150) : null;

    const faults: FaultId[] = [], finish = FINISH[pattern];
    if (rules && backCm > Math.max(2.5, travelCm * 0.08)) faults.push('hitch');
    if (depthCm !== null && depthCm < -2) faults.push('depth');
    if (reach({ start, top }) < best * needed) faults.push('range');
    if (sideOn && rules) {
      const early = window(torso, times[from] + seconds * 150, times[from] + seconds * 380);
      if ((pattern === 'hinge' || pattern === 'squat') && startTorso !== null && early !== null && startTorso - early > 12) faults.push('hips_first');
      if (pattern === 'horizontal_push' && part === 'shoulders') { const lines = known(samples.slice(from, to + 1).map(sample => bend(sample.body, lead ? [12, 24, 28] : [11, 23, 27]))); if (lines.length > 3 && median(lines) < 155) faults.push('body_line'); }
      if (NO_SWING.has(pattern) && swingDeg !== null && swingDeg > 14) faults.push('swing');
      // A hinge is finished when the torso is upright; its hip angle depends on a knee the plate often hides.
      if (pattern === 'hinge' ? endTorso !== null && endTorso < 78 : finish && endAngle !== null && endAngle < finish[0]) faults.push('lockout');
      if (guide === 'vertical' && facing && STANDING_LIFTS.has(pattern) && forwardCm > 5) faults.push('forward');
      if ((pattern === 'curl' || pattern === 'triceps_extension') && driftCm > 9) faults.push('pivot');
    }
    if (lowerSeconds !== null && lowerSeconds < 0.75 && lowerSeconds < seconds * 0.7 && rules && pattern !== 'hinge' && spec.minRepMs >= 400) faults.push('dropped');
    return { start: from, top: to, meanSpeed: travelCm / seconds / 100, peakSpeed: Math.max(...speed.slice(from, to + 1)), slowest: Math.min(...inner), seconds, lowerSeconds, travelCm, rangeDeg, forwardCm, towardCm, driftCm, backCm,
      heldSeconds: (times[held] - times[back]) / 1000, startTorso, endTorso, swingDeg, endAngle, depthCm, faults, good: !faults.some(id => FAILS.has(id)) };
  });

  const last = reps.at(-1), fastest = Math.max(0, ...reps.map(rep => rep.meanSpeed)), loss = last && reps.length > 2 && fastest ? Math.round((1 - last.meanSpeed / fastest) * 100) : 0;
  if (last && loss >= 35) last.faults.push('slowing');
  const count = (id: FaultId) => reps.filter(rep => rep.faults.includes(id)).length, of = (id: FaultId) => `${count(id)} of ${reps.length} ${reps.length === 1 ? 'rep' : 'reps'}`;
  const first = (Object.keys(FAULTS) as FaultId[]).find(id => count(id) > 0 && (FAILS.has(id) || id === 'slowing' || count(id) >= reps.length * 0.5)), finish = FINISH[pattern];
  const fixFirst = first ? { id: first, title: first === 'lockout' && finish ? finish[1] : FAULTS[first].title, cue: first === 'lockout' && finish ? finish[2] : FAULTS[first].cue } : null;
  const notes: string[] = [];
  if (last) {
    const most = (pick: (rep: Rep) => number) => Math.round(Math.max(...reps.map(pick))), usual = (pick: (rep: Rep) => number) => median(reps.map(pick));
    if (guide === 'vertical' && facing && STANDING_LIFTS.has(pattern)) notes.push(count('forward') ? `The weight moved up to ${most(rep => rep.forwardCm)} cm away from you.` : most(rep => rep.towardCm) >= 6 ? `${most(rep => rep.forwardCm) < 2 ? 'The weight never drifts forward' : 'The weight barely drifts forward'}. It swings up to ${most(rep => rep.towardCm)} cm back toward you.` : 'The weight travels close to a straight line.');
    else if (anchor) notes.push(usual(rep => rep.driftCm) > 9 ? `Your ${anchor[2].toLowerCase()} moves about ${Math.round(usual(rep => rep.driftCm))} cm during each rep.` : `Your ${anchor[2].toLowerCase()} stays steady.`);
    if (reps.some(rep => rep.depthCm !== null)) notes.push(count('depth') ? `${of('depth')} stopped above parallel.` : 'Every rep reached depth.');
    if (count('range')) notes.push(`${of('range')} covered clearly less range than your best.`);
    if (count('swing')) notes.push(`Your body swung on ${of('swing')}.`);
    if (reps.length > 2) notes.push(loss >= 12 ? `Your last rep was ${loss}% slower than your fastest.` : 'Your speed held up across the set.');
    const lowering = known(reps.map(rep => rep.lowerSeconds));
    if (lowering.length && pattern !== 'hinge') notes.push(`You lower the weight in about ${median(lowering).toFixed(1)} seconds.${count('dropped') >= reps.length * 0.3 ? ' Slow it down.' : ''}`);
    if (d.frontal && (spec.camera === 'side' || NO_SWING.has(pattern))) notes.push('Film from the side next time. Depth and body lean cannot be judged from the front.');
    if (STANDING_LIFTS.has(pattern)) notes.push('The camera cannot see a rounding back. Ask someone to check that.');
  }
  return { pattern, label: spec.label, reps, speed, path, torso, cmPerPx, guide, anchor: anchor?.[2] ?? null, facing, sideOn, tracked: hasBar ? 'the plate' : BODY[part][2], fixFirst, notes };
}
function spreadOf(values: number[]) { return quantile(values, 0.92) - quantile(values, 0.08); }
