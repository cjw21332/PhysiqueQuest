import { describe, expect, it } from 'vitest';
import { createExerciseCounter, type Landmark, type PatternId } from '../exerciseEngine';
import { createPaceCheck, LEAST_FPS } from '../poseConfig';

/** A whole person facing the camera. `squat` and `row` are 0..1; `noise` shakes every joint like a real reading. */
const person = (squat: number, row: number, noise: () => number): Landmark[] => {
  const p: Landmark[] = Array.from({ length: 33 }, () => ({ x: .5, y: .22 + squat * .15, visibility: .95 }));
  for (const [s, sign] of [[0, 1], [1, -1]] as const) {
    p[11 + s] = { x: .5 + sign * .12, y: .31 + squat * .15, visibility: .95 };
    p[13 + s] = { x: .5 + sign * (.13 + row * .08), y: .46 - row * .16 + squat * .15, visibility: .95 };
    p[15 + s] = { x: .5 + sign * .13, y: .62 - row * .2 + squat * .15, visibility: .95 };
    p[23 + s] = { x: .5 + sign * .07, y: .51 + squat * .14, visibility: .95 };
    p[25 + s] = { x: .5 + sign * (.08 + squat * .13), y: .67 + squat * .01, visibility: .95 };
    p[27 + s] = { x: .5 + sign * .09, y: .85, visibility: .95 };
  }
  return p.map(point => ({ ...point, x: point.x + noise(), y: point.y + noise() }));
};
const random = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const every = (ms: number) => () => ms;
/** Time to the next picture. The last one is a busy phone: 80 to 200 ms, never the same twice. */
const PHONES: Record<string, () => () => number> = {
  '15 a second': () => every(1000 / 15), '10 a second': () => every(100), '7 a second': () => every(1000 / 7),
  'uneven': () => { const r = random(5); return () => 80 + r() * 120; },
};
const REPS = 12, REST = 1500;
const set = (pattern: PatternId, repMs: number, gap: () => number, startAt = 0) => {
  const counter = createExerciseCounter(pattern), r = random(3), noise = () => (r() - .5) * .006;
  for (let t = startAt; t < REST * 2 + REPS * repMs; t += gap()) {
    const at = t - REST, bend = at > 0 && at < REPS * repMs ? (1 - Math.cos(at / repMs * 2 * Math.PI)) / 2 : 0;
    counter.update({ landmarks: pattern === 'squat' ? person(bend, 0, noise) : person(0, bend, noise), timestamp: t, aspect: .75 });
  }
  const { reps, partials } = counter.snapshot();
  return { reps, partials };
};

describe('the same set on a fast and a slow phone', () => {
  for (const [pattern, repMs] of [['squat', 2400], ['squat', 1400], ['horizontal_pull', 2400], ['horizontal_pull', 1400]] as const)
    for (const [phone, gap] of Object.entries(PHONES)) it(`${pattern}, ${repMs} ms a rep, ${phone}`, () => {
      for (const startAt of [0, 35, 90]) expect(set(pattern, repMs, gap(), startAt)).toEqual({ reps: REPS, partials: 0 });
    });
  it('gives the same answer every time for the same pictures', () => {
    expect(set('squat', 1400, PHONES.uneven())).toEqual(set('squat', 1400, PHONES.uneven()));
  });
});

describe('telling the person their phone is too slow', () => {
  const run = (leastFps: number, gaps: number[]) => { const check = createPaceCheck(leastFps); let at = 0; return [0, ...gaps].map(gap => check(at += gap)); };
  const times = (n: number, ms: number) => Array.from({ length: n }, () => ms);
  it('stays quiet at the normal pace, and at the pace a warm phone is held to unless the moves are quick', () => {
    expect(run(LEAST_FPS.quick, times(60, 1000 / 15))).not.toContain(true);
    expect(run(LEAST_FPS.other, times(60, 100))).not.toContain(true);
  });
  it('speaks up when it lasts, sooner for quick moves', () => {
    expect(run(LEAST_FPS.quick, times(20, 100)).at(-1)).toBe(true);
    expect(run(LEAST_FPS.other, times(20, 150)).at(-1)).toBe(true);
    expect(run(LEAST_FPS.other, times(5, 150))).not.toContain(true);
  });
  it('ignores a few stalls and a camera restart', () => {
    expect(run(LEAST_FPS.other, [...times(20, 100), 4000, ...times(5, 400), ...times(20, 100)])).not.toContain(true);
  });
});
