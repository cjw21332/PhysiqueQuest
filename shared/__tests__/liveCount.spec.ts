import { describe, expect, it } from 'vitest';
import { createExerciseCounter, type Landmark } from '../exerciseEngine';

/** Someone rowing, seen from the front. `lift` 0..1 raises the elbow; `hands` is how clearly the hands are seen. */
const row = (lift: number, hands: number, noise = 0): Landmark[] => {
  const p: Landmark[] = Array.from({ length: 33 }, () => ({ x: .5, y: .3, visibility: 1 }));
  for (const [s, sign] of [[0, -1], [1, 1]] as const) {
    p[11 + s] = { x: .5 + sign * .12, y: .3, visibility: 1 };
    p[13 + s] = { x: .5 + sign * (.13 + lift * .08), y: .48 - lift * .16, visibility: .9 };
    p[15 + s] = { x: .5 + sign * .13 + noise, y: .66 - lift * .2 + noise, visibility: hands };
    for (const leg of [23, 25, 27, 29, 31]) p[leg + s] = { x: .5, y: 1.2, visibility: .05 };
  }
  return p;
};
const set = (reps: number, hands: (t: number) => number, height = (_rep: number) => 1, noise = 0) => {
  const counter = createExerciseCounter('horizontal_pull', { exerciseName: 'dumbbell bent over row' }), shown: { total: number; full: number }[] = [];
  let seed = 7; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - .5;
  for (let t = 0; t <= reps * 2000 + 1500; t += 66) {
    const rep = Math.floor(t / 2000), lift = rep < reps ? (1 - Math.cos((t % 2000) / 2000 * 2 * Math.PI)) / 2 * height(rep) : 0;
    const s = counter.update({ landmarks: row(lift, hands(t), random() * noise), timestamp: t, aspect: .75 });
    shown.push({ total: s.reps + s.partials, full: s.reps });
  }
  return { shown, last: shown[shown.length - 1], saved: counter.snapshot() };
};

describe('the number on screen during a row', () => {
  it('counts twenty reps from the upper body with the legs out of the picture', () => {
    expect(set(20, () => 1).last).toEqual({ total: 20, full: 20 });
  });
  it('counts them with the hands hidden', () => {
    expect(Math.abs(set(20, () => .1).last.total - 20)).toBeLessThanOrEqual(1);
  });
  it('only ever goes up, one at a time, and saves what it showed', () => {
    for (const hands of [() => 1, () => .1, (t: number) => (Math.floor(t / 900) % 2 ? .9 : .2)]) {
      const { shown, last, saved } = set(20, hands, () => 1, .12);
      shown.slice(1).forEach((now, i) => {
        expect(now.total - shown[i].total).toBeGreaterThanOrEqual(0); expect(now.total - shown[i].total).toBeLessThanOrEqual(1);
        expect(now.full).toBeGreaterThanOrEqual(shown[i].full); expect(now.full).toBeLessThanOrEqual(now.total);
      });
      expect(Math.abs(last.total - 20)).toBeLessThanOrEqual(1);
      expect({ total: saved.reps + saved.partials, full: saved.reps }).toEqual(last);
    }
  });
  it('does not call full reps partial because the hands are hard to see', () => {
    const { last } = set(20, () => .7, () => 1, .12);
    expect(last.full).toBeGreaterThanOrEqual(last.total - 1);
  });
  it('still finds reps that are really cut short', () => {
    const { last } = set(12, () => 1, rep => (rep === 5 || rep === 8 ? .75 : 1));
    expect(last).toEqual({ total: 12, full: 10 });
  });
});

/** Someone facing the camera, whole body in view. `depth` 0..1 squats, `swing` 0..1 brings the hands together, `step` shuffles the feet a little, knees straight. */
const stand = (depth: number, swing: number, step = 0): Landmark[] => {
  const p: Landmark[] = Array.from({ length: 33 }, () => ({ x: .5, y: .22 + depth * .15, visibility: .98 }));
  for (const [s, sign] of [[0, 1], [1, -1]] as const) {
    p[11 + s] = { x: .5 + sign * .12, y: .31 + depth * .15, visibility: .98 };
    p[13 + s] = { x: .5 + sign * (.2 - swing * .05), y: .42 + depth * .13, visibility: .98 };
    p[15 + s] = { x: .5 + sign * (.23 - swing * .2), y: .49 - swing * .12 + depth * .05, visibility: .98 };
    p[23 + s] = { x: .5 + sign * .07, y: .51 + depth * .14, visibility: .98 };
    p[25 + s] = { x: .5 + sign * (.08 + depth * .13), y: .67 + depth * .01, visibility: .98 };
    p[27 + s] = { x: .5 + sign * .09 + step * .05, y: .85, visibility: .98 };
  }
  return p;
};
const wave = (t: number, ms: number) => (1 - Math.cos((t % ms) / ms * 2 * Math.PI)) / 2;

describe('moving around before and between squats', () => {
  const run = (parts: readonly { ms: number; pose: (t: number) => Landmark[] }[]) => {
    const counter = createExerciseCounter('squat', { exerciseName: 'bodyweight squat' }), totals: number[] = [];
    let at = 0;
    for (const part of parts) {
      for (let t = 0; t < part.ms; t += 160) { const s = counter.update({ landmarks: part.pose(t), timestamp: at + t, aspect: .68 }); totals[totals.length] = s.reps + s.partials; }
      at += part.ms;
    }
    return { totals, last: totals[totals.length - 1] };
  };
  const swings = { ms: 9600, pose: (t: number) => stand(0, wave(t, 1200)) };
  const shuffle = { ms: 4800, pose: (t: number) => stand(0, wave(t, 1200), wave(t, 1200)) };
  const still = { ms: 960, pose: () => stand(0, 0) };
  const squats = (reps: number) => ({ ms: reps * 1920, pose: (t: number) => stand(wave(t, 1920), wave(t, 1920)) });
  it('does not count swinging arms or shuffling feet', () => {
    expect(run([swings]).last).toBe(0);
    expect(run([shuffle, still]).last).toBe(0);
  });
  it('counts only the squats, from the first one', () => {
    const { totals, last } = run([swings, squats(3), still, swings, squats(7), still]);
    expect(last).toBe(10);
    expect(totals[Math.round((9600 + 3 * 1920 + 800) / 160)]).toBe(3);
  });
});
