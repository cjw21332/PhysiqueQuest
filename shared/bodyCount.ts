import { createCycleDetector, createGlitchFilter, CYCLE_TUNING, fullShare, GLITCH, middle, usualRange } from './repCycle';
import type { PoseFrame } from './exerciseEngine';

/**
 * Counts repetitions from everything the camera can see, not one joint. Each joint angle and body-part
 * position runs its own cycle detector, and the count most of the steady ones agree on wins. A squat with
 * the feet out of frame still counts from the hips, shoulders and head.
 */
const ANGLES = [[11, 13, 15], [12, 14, 16], [23, 11, 13], [24, 12, 14], [11, 23, 25], [12, 24, 26], [23, 25, 27], [24, 26, 28]] as const;
const POINTS = [0, 11, 12, 23, 24, 15, 16, 25, 26, 27, 28];
/** Arm exercises only. Upper arm against its own shoulder: still readable in a row or press when the hand is hidden or out of frame, and unmoved by the body swaying. */
const FROM = [[13, 11], [14, 12]] as const;
/** `minSignals`: body signals that must agree before they overrule a clearly seen joint; shuffling feet move only one or two. `floor`: landmark confidence. `minSwing`: degrees, or percent of torso length. `loosest`: rep-to-rep variation at which a signal gets no vote. */
export const BODY_COUNT = { floor: 0.5, minSwing: 12, smoothing: 0.6, lostMs: 3000, longestMs: 16000, shortestMs: 300, loosest: 0.6, seenShare: 0.6, minReps: 3, samePeakMs: 500, minSignals: 3 } as const;

type Cycle = { peakAt: number; rom: number };
/** `needs`: range a rep must reach to be full in this signal. */
type Vote = { reps: Cycle[]; needs: number; weight: number };
export type BodyCount = { total: number; full: number };

function channel(direction: 1 | -1) {
  const detector = createCycleDetector(direction, BODY_COUNT.minSwing), filter = createGlitchFilter(GLITCH.fastDegreesPerSecond), cycles: Cycle[] = [];
  let value: number | null = null, seenAt = 0, seen = 0, vote: Vote | null = null;
  return {
    /** True when a repetition ended on this frame. */
    update(raw: number | null, now: number, movedAt: number) {
      if (raw === null) return false;
      if (now - seenAt > BODY_COUNT.lostMs) { detector.restart(); filter.reset(); value = null; }
      seen++; seenAt = now;
      if (filter.update(raw, now) === null) return false;
      value = value === null ? raw : value + (raw - value) * BODY_COUNT.smoothing;
      const cycle = detector.update(value, now);
      if (!cycle) { if (detector.elapsed(now) > BODY_COUNT.longestMs) detector.restart(); return false; }
      if (cycle.endedAt - cycle.startedAt <= BODY_COUNT.shortestMs || movedAt < cycle.startedAt) return false;
      cycles.push({ peakAt: cycle.peakAt, rom: cycle.rom });
      const usual = usualRange(cycles.map(rep => rep.rom)), reps = cycles.filter(rep => rep.rom >= usual * CYCLE_TUNING.recentRangeShare);
      const gaps = reps.slice(1).map((rep, i) => rep.peakAt - reps[i].peakAt), gap = middle(gaps), rom = middle(reps.map(rep => rep.rom));
      const variation = gap && rom ? middle(gaps.map(g => Math.abs(g - gap))) / gap + middle(reps.map(rep => Math.abs(rep.rom - rom))) / rom : 1;
      vote = reps.length < BODY_COUNT.minReps || variation >= BODY_COUNT.loosest ? null : { reps, needs: usual * fullShare(reps.map(rep => rep.rom)), weight: (1 - variation / BODY_COUNT.loosest) ** 2 * Math.sqrt(rom / 60) };
      return true;
    },
    vote: (frames: number) => (seen >= frames * BODY_COUNT.seenShare ? vote : null),
    restart() { detector.restart(); filter.reset(); value = null; },
  };
}

export function createBodyCounter(arms = false) {
  const points = arms ? [...POINTS, 13, 14] : POINTS, from = arms ? FROM : [];
  /** Signals that only show the arms. In a leg or trunk exercise they may back up the body, never count alone: people swing their arms while they wait. */
  const armOnly = (index: number) => !arms && (index < 4 || [15, 16].includes(points[(index - ANGLES.length) >> 1]));
  const channels = Array.from({ length: ANGLES.length + (points.length + from.length) * 2 }, () => [channel(1), channel(-1)]);
  let frames = 0, size = 0, asked = -1, votes: Vote[] = [], backing = 0;
  // The engine asks once per rep of the set, on almost every frame. Votes only change with a new frame, so they are gathered once.
  const current = () => {
    if (asked !== frames) {
      asked = frames;
      const heard = channels.map(pair => pair.flatMap(item => item.vote(frames) ?? []));
      backing = arms ? Infinity : heard.filter((found, index) => found.length && !armOnly(index)).length;
      votes = backing ? heard.flat() : [];
    }
    return votes;
  };
  return {
    /** True when any signal finished a repetition, so the vote may have changed. `movedAt`: when the person last really moved. */
    update({ landmarks, aspect, timestamp }: PoseFrame, movedAt = Infinity) {
      const point = (index: number) => { const p = landmarks[index]; return p && (p.visibility ?? 1) >= BODY_COUNT.floor && Number.isFinite(p.x) && Number.isFinite(p.y) ? [p.x * aspect, p.y] as const : null; };
      const torso = Math.max(...([[11, 23], [12, 24]] as const).map(([s, h]) => { const a = point(s), b = point(h); return a && b ? Math.hypot(a[0] - b[0], a[1] - b[1]) : 0; }));
      if (torso > 0.02) size = size ? size + (torso - size) * 0.02 : torso;
      const scale = 100 / (size || 0.25);
      const values = [
        ...ANGLES.map(([i, j, k]) => {
          const a = point(i), b = point(j), c = point(k);
          if (!a || !b || !c) return null;
          const ux = a[0] - b[0], uy = a[1] - b[1], vx = c[0] - b[0], vy = c[1] - b[1], length = Math.hypot(ux, uy) * Math.hypot(vx, vy);
          return length ? Math.acos(Math.max(-1, Math.min(1, (ux * vx + uy * vy) / length))) * 180 / Math.PI : null;
        }),
        ...points.flatMap(index => { const p = point(index); return p ? [p[0] * scale, p[1] * scale] : [null, null]; }),
        ...from.flatMap(([index, base]) => { const p = point(index), b = point(base); return p && b ? [(p[0] - b[0]) * scale, (p[1] - b[1]) * scale] : [null, null]; }),
      ];
      frames++;
      let ended = false;
      values.forEach((value, index) => { for (const side of channels[index]) if (side.update(value, timestamp, movedAt)) ended = true; });
      return ended;
    },
    /** The count most signals agree on. `lead` is what the working joint counted, given a head start when it was visible. */
    count(lead?: number): BodyCount | null {
      const votes = current(), all = votes.reduce((sum, item) => sum + item.weight, 0);
      if (!all || (lead !== undefined && backing < BODY_COUNT.minSignals)) return null;
      let total = 0, best = -1;
      for (const candidate of new Set([...(lead === undefined ? [] : [lead]), ...votes.map(item => item.reps.length)])) {
        const support = votes.reduce((sum, item) => { const gap = Math.abs(item.reps.length - candidate); return sum + (gap === 0 ? item.weight : gap === 1 ? item.weight / 2 : 0); }, 0) / all + (lead !== undefined && Math.abs(candidate - lead) <= 1 ? 0.4 : 0);
        if (support > best) { best = support; total = candidate; }
      }
      const judge = votes.filter(item => item.reps.length === total).sort((a, b) => b.weight - a.weight)[0];
      return { total, full: judge ? judge.reps.filter(rep => rep.rom >= judge.needs).length : total };
    },
    /** Whether most of the steady signals saw the rep that peaked here reach the person's usual range. Null when none of them saw it. */
    reached(peakAt: number): boolean | null {
      let yes = 0, all = 0;
      for (const { reps, needs, weight } of current()) {
        // The first rep that peaked close enough; they are in time order.
        let low = 0, high = reps.length;
        while (low < high) { const at = (low + high) >> 1; if (reps[at].peakAt < peakAt - BODY_COUNT.samePeakMs) low = at + 1; else high = at; }
        const rep = reps[low];
        if (!rep || rep.peakAt > peakAt + BODY_COUNT.samePeakMs) continue;
        all += weight;
        if (rep.rom >= needs) yes += weight;
      }
      return all ? yes * 2 >= all : null;
    },
    restart() { for (const side of channels.flat()) side.restart(); },
  };
}
