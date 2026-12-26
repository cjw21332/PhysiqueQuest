import { describe, expect, it } from 'vitest';
import { createExerciseCounter, type Landmark, type PatternId } from '../exerciseEngine';
import { exerciseIntensity } from '../exerciseIntensity';
import { createCycleDetector } from '../repCycle';

const FRAME = 66;
const wave = (t: number, period: number) => (1 - Math.cos((t % period) / period * 2 * Math.PI)) / 2;
const feed = (angles: number[], minSwing = 12) => {
  const detector = createCycleDetector(1, minSwing);
  return angles.filter((angle, i) => detector.update(angle, i * FRAME)).length;
};
const reps = (count: number, rest: number, range: number) => Array.from({ length: count * 30 }, (_, i) => rest + range * wave(i, 30));

describe('getting into position does not hide the reps that follow', () => {
  it('counts from the new position after sitting down', () => {
    // 90 degrees of sitting down that never comes back, then eight 40 degree reps.
    const sitting = Array.from({ length: 15 }, (_, i) => i * 6);
    expect(feed([...sitting, ...reps(8, 88, 40).map(a => a - 40)])).toBeGreaterThanOrEqual(7);
  });
  it('counts small reps after one big movement', () => {
    expect(feed([...reps(1, 0, 120), ...reps(8, 0, 30)])).toBe(9);
  });
});

/** Someone facing the camera raising both arms. Everything below the elbows can be out of the picture. */
const raise = (lift: number, hips: boolean): Landmark[] => {
  const p: Landmark[] = Array.from({ length: 33 }, () => ({ x: .5, y: 1.3, visibility: .05 }));
  p[0] = { x: .5, y: .2, visibility: 1 };
  for (const [s, sign] of [[0, 1], [1, -1]] as const) {
    const angle = lift * Math.PI / 2;
    p[7 + s] = { x: .5 + sign * .04, y: .2, visibility: 1 };
    p[11 + s] = { x: .5 + sign * .12, y: .4, visibility: 1 };
    p[13 + s] = { x: .5 + sign * (.12 + Math.sin(angle) * .2), y: .4 + Math.cos(angle) * .2, visibility: .95 };
    if (hips) p[23 + s] = { x: .5 + sign * .08, y: .8, visibility: .95 };
  }
  return p;
};
const count = (pattern: PatternId, seconds: number, pose: (t: number) => Landmark[], mode?: 'bilateral' | 'per_side') => {
  const counter = createExerciseCounter(pattern, { override: mode && { mode } });
  for (let t = 0; t <= seconds * 1000; t += FRAME) counter.update({ landmarks: pose(t), timestamp: t, aspect: 1 });
  const s = counter.snapshot();
  return { total: s.reps + s.partials, holdMs: s.holdMs };
};

describe('upper-body work without the lower body in view', () => {
  for (const pattern of ['lateral_raise', 'front_raise', 'pullover'] as const) for (const hips of [true, false]) {
    it(`counts a ${pattern} with the hips ${hips ? 'in' : 'out of'} view`, () => {
      // A pullover starts with the arms overhead, so its first rep begins at the other end.
      const lift = (t: number) => (pattern === 'pullover' ? 1 - wave(t, 2000) : wave(t, 2000));
      expect(count(pattern, 21, t => raise(lift(Math.min(t, 20000)), hips)).total).toBe(10);
    });
  }
  it('counts a two-arm raise once when one arm runs late', () => {
    const late = (t: number) => raise(wave(t, 2000), true).map((p, i) => (i === 14 ? raise(wave(Math.max(0, t - 900), 2000), true)[14] : p));
    expect(count('lateral_raise', 20, late, 'bilateral').total).toBeLessThanOrEqual(10);
    expect(count('lateral_raise', 20, late, 'per_side').total).toBeGreaterThan(15);
  });
});

describe('movements without one telling joint', () => {
  it('counts a whole-body rhythm to within one', () => {
    const { total } = count('whole_body', 23, t => raise(t < 20000 ? wave(t, 2000) : 0, true));
    expect(Math.abs(total - 10)).toBeLessThanOrEqual(1);
  });
  it('collects nothing from someone standing still', () => {
    for (const pattern of ['whole_body', 'shrug', 'wrist_curl'] as const) expect(count(pattern, 20, () => raise(0, true)).total).toBe(0);
  });
});

describe('timers', () => {
  const lying = (seen: boolean) => raise(0, true).map((p, i) => (i === 25 || i === 26 ? { x: .5, y: 1.1, visibility: seen ? .9 : .05 } : p));
  it('keeps a hold running through an unreadable moment, not through a real absence', () => {
    expect(count('timed_hold', 20, t => lying(t < 10000 || t > 10500)).holdMs).toBeGreaterThan(19000);
    expect(count('timed_hold', 20, t => lying(t < 10000 || t > 13000)).holdMs).toBeLessThan(8000);
  });
  it('gives every hold the long stillness window, whatever its name', () => {
    expect(exerciseIntensity('Weighted Stretch', 'timed_hold', true)).toBe('low');
    expect(exerciseIntensity('Wind Sprints', 'timed_activity', true)).toBe('high');
  });
});
