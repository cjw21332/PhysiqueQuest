import { describe, expect, it } from 'vitest';
import { minutesLeft, minutesTaken, routeStops } from '../lib/workoutRoute';
import type { WorkoutExerciseSnapshot, WorkoutSessionRecord, WorkoutSetResult } from '../lib/api';

const lift = (exerciseId: string, extra: Partial<WorkoutExerciseSnapshot> = {}): WorkoutExerciseSnapshot => ({ exerciseId, name: exerciseId, equipment: 'Barbell', prescription: '3 × 10 @ 60 kg', sets: 3, restBetweenSets: 60, restAfterExercise: 120, ...extra });
const set = (exerciseId: string, setIndex: number, extra: Partial<WorkoutSetResult> = {}): WorkoutSetResult => ({ setId: `${exerciseId}:${setIndex}`, exerciseId, setIndex, reps: 10, status: 'completed', source: 'manual', ...extra });
const workout = (exercises: WorkoutExerciseSnapshot[] | undefined, sets: WorkoutSetResult[] = [], extra: Partial<WorkoutSessionRecord> = {}): WorkoutSessionRecord => ({ _id: 'w', exerciseIds: [], exercises, sets, startedAt: '2026-12-28T10:00:00.000Z', status: 'active', ...extra });
const all = (id: string, extra: Partial<WorkoutSetResult> = {}) => [0, 1, 2].map(index => set(id, index, extra));
const states = (record: WorkoutSessionRecord) => routeStops(record).map(stop => `${stop.exerciseId} ${stop.state}${stop.skipped ? ' skipped' : ''} ${stop.doneSets}/${stop.targetSets}`);

describe('routeStops', () => {
  it('starts at the first exercise and keeps the workout order', () => {
    expect(states(workout([lift('b'), lift('a')]))).toEqual(['b now 0/3', 'a next 0/3']);
  });
  it('moves on when an exercise is done, and stays with one that was begun out of order', () => {
    expect(states(workout([lift('a'), lift('b'), lift('c')], all('a')))).toEqual(['a done 3/3', 'b now 0/3', 'c next 0/3']);
    expect(states(workout([lift('a'), lift('b')], [set('b', 0)]))).toEqual(['a next 0/3', 'b now 1/3']);
  });
  it('leaves warm-up sets out of both numbers, so the exercise can still finish', () => {
    expect(states(workout([lift('a')], [set('a', 0, { setType: 'warmup' })]))).toEqual(['a now 0/2']);
    expect(states(workout([lift('a')], [set('a', 0, { setType: 'warmup' }), set('a', 1), set('a', 2, { setType: 'drop' })]))).toEqual(['a done 2/2']);
  });
  it('counts sets added during the workout', () => {
    expect(states(workout([lift('a', { sets: 4 })], all('a')))).toEqual(['a now 3/4']);
    expect(states(workout([lift('a', { sets: 4 })], [...all('a'), set('a', 3)]))).toEqual(['a done 4/4']);
  });
  it('passes a skipped exercise and says so', () => {
    expect(states(workout([lift('a'), lift('b')], all('a', { status: 'skipped', reps: 0 })))).toEqual(['a done skipped 0/3', 'b now 0/3']);
    expect(states(workout([lift('a')], [set('a', 0), set('a', 1, { status: 'skipped' }), set('a', 2, { status: 'skipped' })]))).toEqual(['a done skipped 1/3']);
  });
  it('gives a repeated exercise the same progress, as its sets are saved under one id', () => {
    expect(states(workout([lift('a'), lift('b'), lift('a')], all('a')))).toEqual(['a done 3/3', 'b now 0/3', 'a done 3/3']);
  });
  it('has nothing left to do in a finished workout', () => {
    expect(states(workout([lift('a'), lift('b')], all('a'), { status: 'completed' }))).toEqual(['a done 3/3', 'b done skipped 0/3']);
  });
  it('is empty for a workout with no exercises', () => {
    expect(routeStops(workout([]))).toEqual([]);
    expect(routeStops(workout(undefined))).toEqual([]);
  });
  it('shows the planned weight until a working set is logged', () => {
    const load = (prescription?: string, sets: WorkoutSetResult[] = []) => routeStops(workout([lift('a', { prescription })], sets))[0].load;
    expect(load('3 × 10 @ 60 kg')).toBe('60 kg');
    expect(load('4 × 10 · 22.5 lbs')).toBe('22.5 lbs');
    expect(load('3 × 10 @ Bar + 25 kg')).toBe('Bar + 25 kg');
    expect(load('3 × 10')).toBeUndefined();
    expect(load('3 × 10 @ 60 kg', [set('a', 0, { loadKg: 20, setType: 'warmup' })])).toBe('60 kg');
    expect(load('3 × 10 @ 60 kg', [set('a', 1, { loadKg: 29.48, loadValue: 65, loadUnit: 'lbs' }), set('a', 0, { loadKg: 60 })])).toBe('65 lbs');
  });
});

describe('minutesLeft', () => {
  it('adds the work and rests that remain', () => {
    // a: 3 × 40 s + 2 × 60 s, 120 s to the next; b: the same without a rest after it.
    expect(minutesLeft(workout([lift('a'), lift('b')]))).toBe(10);
    expect(minutesLeft(workout([lift('a'), lift('b')], all('a')))).toBe(4);
    expect(minutesLeft(workout([lift('a', { prescription: '3 × 45 s' })], [set('a', 0), set('a', 1)]))).toBe(1);
  });
  it('is unknown when nothing remains, nothing is planned or the workout is over', () => {
    expect(minutesLeft(workout([lift('a')], all('a', { status: 'skipped' })))).toBeNull();
    expect(minutesLeft(workout(undefined))).toBeNull();
    expect(minutesLeft(workout([lift('a')], [], { status: 'completed' }))).toBeNull();
  });
  it('still estimates with no written reps or rests', () => {
    expect(minutesLeft(workout([lift('a', { prescription: undefined, restBetweenSets: undefined })]))).toBe(5);
  });
});

describe('minutesTaken', () => {
  const taken = (extra: Partial<WorkoutSessionRecord>) => minutesTaken(workout([lift('a')], all('a'), { status: 'completed', ...extra }));
  it('uses the saved duration, else the clock without pauses', () => {
    expect(taken({ durationSeconds: 2520 })).toBe(42);
    expect(taken({ endedAt: '2026-12-28T10:45:00.000Z', pausedSeconds: 300 })).toBe(40);
  });
  it('is unknown without times, or while still open', () => {
    expect(taken({})).toBeNull();
    expect(taken({ startedAt: '', endedAt: '2026-12-28T10:45:00.000Z' })).toBeNull();
    expect(taken({ durationSeconds: 0 })).toBeNull();
    expect(taken({ status: 'active', durationSeconds: 2520 })).toBeNull();
  });
  it('is unknown for a workout left open for days', () => {
    expect(taken({ endedAt: '2026-12-31T10:00:00.000Z' })).toBeNull();
    expect(taken({ durationSeconds: 3 * 86400 })).toBeNull();
    expect(taken({ endedAt: '2026-12-27T10:00:00.000Z' })).toBeNull();
  });
});
