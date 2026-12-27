import { describe, expect, it } from 'vitest';
import { createRepReport, parseNativePoseSummary, parseTrackedSetPlan, repSlowdown } from '../poseSessionSummary';
import { createExerciseCounter, type Landmark } from '../exerciseEngine';

describe('tracked set', () => {
  it('measures how much the last reps slowed', () => {
    expect(repSlowdown([0, 2000, 4000, 6000])).toBeUndefined();
    expect(repSlowdown([0, 2000, 4000, 6000, 8000, 10000])).toBe(0);
    expect(repSlowdown([0, 2000, 4000, 6000, 9000, 12000])).toBe(50);
    expect(repSlowdown([0, 3000, 6000, 9000, 11000, 13000])).toBe(0);
  });
  it('accepts only well-formed plans and summaries', () => {
    const plan = { label: 'Set 1 of 3', load: '40 kg', targetReps: 10, targetSeconds: 0 };
    expect(parseTrackedSetPlan({ ...plan, extra: 1 })).toEqual(plan);
    for (const bad of [null, 'x', { ...plan, load: 'x'.repeat(41) }, { ...plan, targetReps: -1 }]) expect(parseTrackedSetPlan(bad)).toBeUndefined();
    const summary = { completeReps: 8, partialReps: 0, durationSeconds: 30, holdMs: null };
    expect(parseNativePoseSummary({ ...summary, slowdownPct: 30 })).toMatchObject({ slowdownPct: 30 });
    expect(parseNativePoseSummary({ ...summary, slowdownPct: -5 })).toBeNull();
  });
  it('warns about a tilted bar, but not a tilted phone or dumbbells', () => {
    const run = (name: string, wrist: number, shoulder: number) => {
      const counter = createExerciseCounter('vertical_push', { exerciseName: name });
      const landmarks: Landmark[] = Array.from({ length: 33 }, () => ({ x: .5, y: .5, visibility: 1 }));
      const put = (i: number, x: number, y: number) => { landmarks[i] = { x, y, visibility: 1 }; };
      put(11, .6, .4 + shoulder); put(12, .4, .4); put(23, .56, .7); put(24, .44, .7);
      put(13, .7, .4); put(14, .3, .4); put(15, .65, .25 + wrist); put(16, .35, .25);
      let faults: string[] = [];
      for (let t = 0; t < 2000; t += 100) faults = counter.update({ landmarks, timestamp: t, aspect: 1 }).faults.map(f => f.rule);
      return faults.includes('uneven_bar');
    };
    expect(run('Barbell Overhead Press', .22, 0)).toBe(true);
    expect(run('Barbell Overhead Press', .02, 0)).toBe(false);
    expect(run('Barbell Overhead Press', .22, .14)).toBe(false);
    expect(run('Dumbbell Shoulder Press', .22, 0)).toBe(false);
  });
});

describe('rep-by-rep form report', () => {
  it('puts each problem on the rep being done when it was seen', () => {
    const report = createRepReport();
    for (let rep = 1; rep <= 10; rep++) { if (rep === 4) report.observe(['knee_valgus', 'equipment']); report.counted(rep); }
    report.observe(['torso_swing']); // racking the weight
    expect(report.finish(9, 1, [9])).toEqual({ full: 9, short: 1, clean: 8, flagged: [{ rep: 4, issues: ['knee_valgus'] }, { rep: 9, issues: ['depth'] }] });
  });
  it('still counts short reps it cannot place, and one rep with two problems once', () => {
    const report = createRepReport();
    report.observe(['tempo', 'body_line']); report.counted(1); report.counted(2); report.counted(3); report.counted(4);
    expect(report.finish(2, 2, null)).toEqual({ full: 2, short: 2, clean: 1, flagged: [{ rep: 1, issues: ['tempo', 'body_line'] }] });
  });
  it('accepts only well-formed reports', () => {
    const summary = { completeReps: 1, partialReps: 0, durationSeconds: 5, holdMs: null }, form = { full: 1, short: 0, clean: 1, flagged: [] };
    expect(parseNativePoseSummary({ ...summary, form })).toMatchObject({ form });
    for (const bad of [{ ...form, clean: -1 }, { ...form, flagged: [{ rep: 1, issues: ['hacked'] }] }, 'x']) expect(parseNativePoseSummary({ ...summary, form: bad })).toBeNull();
  });
});

describe('personal range', () => {
  /** Squats from the side; `depth` 1 bends the knee to about 90 degrees. */
  const squat = (depth: number): Landmark[] => {
    const p: Landmark[] = Array.from({ length: 33 }, () => ({ x: .5, y: .2, visibility: 1 })), bend = depth * Math.PI / 4;
    for (const s of [0, 1]) {
      p[27 + s] = { x: .5, y: .9, visibility: 1 }; p[31 + s] = { x: .56, y: .92, visibility: 1 };
      p[25 + s] = { x: .5 + Math.sin(bend) * .22, y: .9 - Math.cos(bend) * .22, visibility: 1 };
      p[23 + s] = { x: p[25 + s].x - Math.sin(bend) * .22, y: p[25 + s].y - Math.cos(bend) * .22, visibility: 1 };
      p[11 + s] = { x: p[23 + s].x + .02, y: p[23 + s].y - .25, visibility: 1 };
    }
    p[0] = { x: p[11].x, y: p[11].y - .1, visibility: 1 };
    return p;
  };
  const set = (depths: number[], range?: { left?: number; right?: number }) => {
    const counter = createExerciseCounter('squat', { range });
    for (let t = 0; t <= depths.length * 2000 + 1500; t += 66) {
      const rep = Math.floor(t / 2000);
      counter.update({ landmarks: squat(rep < depths.length ? (1 - Math.cos(t % 2000 / 2000 * 2 * Math.PI)) / 2 * depths[rep] : 0), timestamp: t, aspect: 1 });
    }
    const s = counter.snapshot();
    return { full: s.reps, short: s.partials, shortReps: counter.shortReps(), range: counter.measuredRange() };
  };
  const mine = set([1, 1]).range!;
  it('measures the range from two reps', () => { expect(Math.max(mine.left ?? 0, mine.right ?? 0)).toBeGreaterThan(70); });
  it('marks a whole set of half reps short, which it could not see before', () => {
    const half = Array(8).fill(.5);
    expect(set(half)).toMatchObject({ full: 8, short: 0 });
    expect(set(half, mine)).toMatchObject({ full: 0, short: 8 });
  });
  it('keeps full reps full and names the short one', () => {
    expect(set([1, 1, 1, .5, 1, 1], mine)).toMatchObject({ full: 5, short: 1, shortReps: [4] });
    expect(set(Array(8).fill(.95), mine)).toMatchObject({ full: 8, short: 0 });
  });
});
