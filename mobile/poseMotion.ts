import { DRAW_VISIBILITY, FILTER_RESET_MS, POSE_HOLD_MS } from '../shared/poseConfig';

type Point = { x: number; y: number; visibility?: number } | undefined;
/** Where the drawn joints will be at a few moments after the result arrived, as x, y pairs in JOINTS order. */
export type PoseMotion = { knots: number[][]; offset: number[] };

const JOINTS = [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];
const FADE_MS = 150;
/** The skeleton is held, then faded, when results stop. Nothing is drawn past this age. */
export const POSE_END_MS = POSE_HOLD_MS + FADE_MS;
// With no newer result the skeleton stops moving after this; guessing further ahead only drifts.
const AHEAD_MS = 400;
const KNOT_MS = AHEAD_MS / 4;
const BLEND_MS = 150;
const MAX_LATENCY_MS = 500;
const HISTORY_MS = 12000;
const SEARCH_MS = 40;
// Moments of the recent movement that must look alike for an earlier repetition to count as the same point in it.
const SHAPE_MS = [0, 250, 600];
const COAST_MS = 100;
const STILL_SHARE = 0.02;

/** Position of a joint in PoseMotion. */
export const jointSlot = (landmark: number) => JOINTS.indexOf(landmark);

/** 0 to 1 while the last pose is shown, held and faded. */
export function poseOpacity(age: number) {
  'worklet';
  return Math.min(1, Math.max(0, (POSE_END_MS - age) / FADE_MS));
}

/** Screen position of one joint, `age` ms after the result arrived. */
export function poseJoint(motion: PoseMotion, slot: number, age: number) {
  'worklet';
  const at = Math.min(motion.knots.length - 1, Math.max(0, age / KNOT_MS)), index = Math.min(motion.knots.length - 2, Math.floor(at));
  const from = motion.knots[index], to = motion.knots[index + 1], left = Math.max(0, 1 - age / BLEND_MS) ** 2, x = slot * 2, y = x + 1;
  return {
    x: from[x] + (to[x] - from[x]) * (at - index) + motion.offset[x] * left,
    y: from[y] + (to[y] - from[y]) * (at - index) + motion.offset[y] * left,
  };
}

// The camera picture behind the skeleton changes 30 times a second; redrawing more often only takes time from the pose model.
const frameAge = (age: number) => {
  'worklet';
  return Math.round(age * 0.03) / 0.03;
};
/** SVG path of the lines between pairs of joints. */
export function segmentPath(motion: PoseMotion | null, segments: number[][] | undefined, age: number) {
  'worklet';
  if (!motion || !segments) return '';
  let path = '';
  for (const [a, b] of segments) {
    const from = poseJoint(motion, a, frameAge(age)), to = poseJoint(motion, b, frameAge(age));
    path += `M${from.x.toFixed(1)},${from.y.toFixed(1)}L${to.x.toFixed(1)},${to.y.toFixed(1)}`;
  }
  return path;
}
/** Extends a path to the middle of the given joints, so the weight's trail stays attached to the moving hands. */
export function livePath(motion: PoseMotion | null, slots: number[], age: number) {
  'worklet';
  if (!motion || !slots.length) return '';
  let x = 0, y = 0;
  for (const slot of slots) { const joint = poseJoint(motion, slot, frameAge(age)); x += joint.x / slots.length; y += joint.y / slots.length; }
  return `L${x.toFixed(1)} ${y.toFixed(1)}`;
}

/**
 * Moves the skeleton ahead to where the body is by the time a late result is drawn.
 * Exercise repeats, so the best guide to the next half second is what followed the same moment of an earlier repetition.
 * Until one has been seen the joints only coast a little. Measured in ml/scripts/90_skeleton_lag.mjs.
 */
export function createPoseMotion() {
  let history: { time: number; at: number[] }[] = [], shown: PoseMotion | null = null, shownAt = 0, seen: boolean[] = [], known: boolean[] = [];
  const reset = () => { history = []; shown = null; seen = []; known = []; };
  /** The entries around a time and how far between them it lies. */
  const around = (time: number) => {
    let low = 0, high = history.length - 1;
    while (high - low > 1) { const middle = (low + high) >> 1; if (history[middle].time > time) high = middle; else low = middle; }
    const a = history[low], b = history[high], share = b.time > a.time ? Math.min(1, Math.max(0, (time - a.time) / (b.time - a.time))) : 0;
    return { a: a.at, b: b.at, share };
  };
  const past = (time: number) => { const { a, b, share } = around(time); return a.map((value, i) => value + (b[i] - value) * share); };
  return {
    reset,
    update(points: readonly Point[], receivedAt: number, latencyMs?: number): PoseMotion {
      const late = Number.isFinite(latencyMs) ? Math.min(MAX_LATENCY_MS, Math.max(0, latencyMs!)) : 0;
      const time = receivedAt - late;
      if (history.length && (time - history[history.length - 1].time > FILTER_RESET_MS || receivedAt < shownAt)) reset();
      const last = history[history.length - 1], wasSeen = seen;
      // A joint the camera has lost stays where it was last seen; its guessed position would drag the skeleton away.
      const found = JOINTS.map(joint => { const p = points[joint]; return !!p && Number.isFinite(p.x) && Number.isFinite(p.y) && (p.visibility ?? 1) >= DRAW_VISIBILITY; });
      const now = JOINTS.flatMap((joint, slot) => found[slot] ? [points[joint]!.x, points[joint]!.y] : last ? [last.at[slot * 2], last.at[slot * 2 + 1]] : [0, 0]);
      const gap = last ? time - last.time : 0;
      const speed = now.map((value, i) => gap > 20 && found[i >> 1] && wasSeen[i >> 1] ? (value - last.at[i]) / gap : 0);
      // The first sighting of a joint is not a movement from nowhere.
      JOINTS.forEach((_, slot) => {
        if (!found[slot] || known[slot]) return;
        known[slot] = true;
        for (const entry of history) { entry.at[slot * 2] = now[slot * 2]; entry.at[slot * 2 + 1] = now[slot * 2 + 1]; }
      });
      // Two results can carry the same capture time when their ages are estimates; keep the timeline moving forward.
      history.push({ time: last ? Math.max(time, last.time + 1) : time, at: now });
      while (history[0].time < time - HISTORY_MS) history.shift();

      let best = Infinity, match = 0, moved = 0;
      const oldest = history[0].time + SHAPE_MS[2];
      if (time >= oldest) {
        const shape = SHAPE_MS.map(back => past(time - back));
        const used = now.flatMap((_, i) => found[i >> 1] ? [i] : []);
        for (const i of used) moved += (shape[1][i] - now[i]) ** 2 + (shape[2][i] - now[i]) ** 2;
        for (let candidate = time - Math.max(500, late + AHEAD_MS); candidate >= oldest; candidate -= SEARCH_MS) {
          // Runs hundreds of times per result, so it stops as soon as this moment cannot win and allocates little.
          let error = 0;
          for (let back = 0; back < SHAPE_MS.length && error < best; back++) {
            const { a, b, share } = around(candidate - SHAPE_MS[back]), target = shape[back];
            for (let n = 0; n < used.length && error < best; n++) { const i = used[n], miss = a[i] + (b[i] - a[i]) * share - target[i]; error += miss * miss; }
          }
          if (error < best) { best = error; match = candidate; }
        }
      }
      const trust = best < Infinity && moved > 0 ? moved / (moved + best) : 0, then = trust ? past(match) : now;
      const low = [...now], high = [...now];
      for (const { at } of history) for (let i = 0; i < at.length; i++) { if (at[i] < low[i]) low[i] = at[i]; else if (at[i] > high[i]) high[i] = at[i]; }
      const span = (axis: number) => { const values = now.filter((_, i) => i % 2 === axis && found[i >> 1]); return values.length ? Math.max(...values) - Math.min(...values) : 0; };
      const still = Math.max(span(0), span(1)) * STILL_SHARE;

      const knots = [0, 1, 2, 3, 4].map(step => {
        const ahead = late + step * KNOT_MS, later = trust ? past(match + ahead) : now, coast = COAST_MS * (1 - Math.exp(-ahead / COAST_MS));
        const move = now.map((_, i) => found[i >> 1] ? trust * (later[i] - then[i]) + (1 - trust) * speed[i] * coast : 0);
        return now.map((value, i) => {
          const x = i - i % 2, distance = move[x] ** 2 + move[x + 1] ** 2;
          // Tiny predicted moves are detector noise. Never past where the joint has already been, so a turnaround cannot fling a limb.
          return Math.min(high[i], Math.max(low[i], value + (distance ? move[i] * distance / (distance + still ** 2) : 0)));
        });
      });
      const next: PoseMotion = { knots, offset: now.map(() => 0) };
      const age = receivedAt - shownAt;
      // Start from what is on screen and settle onto the new estimate, instead of jumping to it.
      if (shown && age < POSE_END_MS) JOINTS.forEach((_, slot) => {
        if (!found[slot] || !wasSeen[slot]) return;
        const drawn = poseJoint(shown!, slot, age);
        next.offset[slot * 2] = drawn.x - knots[0][slot * 2];
        next.offset[slot * 2 + 1] = drawn.y - knots[0][slot * 2 + 1];
      });
      shown = next; shownAt = receivedAt; seen = found;
      return next;
    },
  };
}
