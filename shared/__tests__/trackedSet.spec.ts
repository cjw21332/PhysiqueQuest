import { describe, expect, it } from 'vitest';
import { parseNativePoseSummary, parseTrackedSetPlan, repSlowdown } from '../poseSessionSummary';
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
