import type { WorkoutExerciseSnapshot, WorkoutSessionRecord, WorkoutSetResult } from './api';
import { DEFAULT_REST_SECONDS, prescribedWork } from '../sections/Coach/workoutRoutine';

export type RouteStop = { exerciseId: string; name: string; targetSets: number; doneSets: number; state: 'done' | 'now' | 'next'; skipped?: boolean; load?: string };

const PLANNED = /(?:@|·)\s*((?:[A-Za-z][A-Za-z .-]{0,30}?\s*\+\s*)?\d+(?:\.\d+)?\s*(?:kg|lbs?)\b)/i;
const isWarmup = (set: WorkoutSetResult) => set.status === 'completed' && set.setType === 'warmup';
/** Saved sets of one exercise; the server keeps each index below the exercise's set count, added sets included. */
const rowsOf = (workout: WorkoutSessionRecord, exercise: WorkoutExerciseSnapshot) => (workout.sets ?? []).filter(set => set.exerciseId === exercise.exerciseId && set.setIndex >= 0 && set.setIndex < exercise.sets);

/** Weight of the last working set logged, else the planned one. */
function loadOf(exercise: WorkoutExerciseSnapshot, working: WorkoutSetResult[]) {
  const set = working.filter(row => row.loadKg !== undefined || row.loadValue !== undefined).sort((a, b) => a.setIndex - b.setIndex).at(-1);
  if (set) return `${Number((set.loadValue ?? set.loadKg!).toFixed(2))} ${set.loadValue === undefined ? 'kg' : set.loadUnit ?? 'kg'}`;
  return exercise.prescription?.match(PLANNED)?.[1];
}

/** Progress of an open or finished workout, in its own exercise order. Warm-up sets do not count. */
export function routeStops(workout: WorkoutSessionRecord): RouteStop[] {
  const finished = workout.status === 'completed';
  const rows = (workout.exercises ?? []).map(exercise => {
    const saved = rowsOf(workout, exercise), working = saved.filter(set => set.status === 'completed' && !isWarmup(set));
    // A set logged as a warm-up uses one of the exercise's places, so it leaves the target too.
    const targetSets = exercise.sets - saved.filter(isWarmup).length;
    return { exercise, working, targetSets, started: saved.length > 0, settled: finished || saved.length >= exercise.sets };
  });
  const open = rows.filter(row => !row.settled), now = open.find(row => row.started) ?? open[0];
  return rows.map(row => {
    const load = loadOf(row.exercise, row.working);
    return {
      exerciseId: row.exercise.exerciseId, name: row.exercise.name, targetSets: row.targetSets, doneSets: row.working.length,
      state: row.settled ? 'done' : row === now ? 'now' : 'next',
      ...(row.settled && row.working.length < row.targetSets && { skipped: true }), ...(load && { load }),
    };
  });
}

/** Rough minutes left from the sets and rests that remain; null when it cannot be estimated. */
export function minutesLeft(workout: WorkoutSessionRecord): number | null {
  if (workout.status !== 'active') return null;
  const open = (workout.exercises ?? []).map(exercise => ({ exercise, left: exercise.sets - rowsOf(workout, exercise).length })).filter(row => row.left > 0);
  if (!open.length) return null;
  const seconds = open.reduce((total, { exercise, left }, index) => {
    const { reps, durationSeconds } = prescribedWork(exercise.prescription);
    // About 4 seconds a rep, or 40 seconds for a set with no written reps.
    const work = durationSeconds || reps * 4 || 40;
    return total + left * work + (left - 1) * (exercise.restBetweenSets ?? DEFAULT_REST_SECONDS) + (index < open.length - 1 ? exercise.restAfterExercise ?? DEFAULT_REST_SECONDS : 0);
  }, 0);
  return Math.max(1, Math.round(seconds / 60));
}

/** Whole minutes a finished workout took, or null when its times are missing or implausible. */
export function minutesTaken(workout: WorkoutSessionRecord): number | null {
  if (workout.status !== 'completed') return null;
  const seconds = workout.durationSeconds ?? (Date.parse(workout.endedAt ?? '') - Date.parse(workout.startedAt)) / 1000 - (workout.pausedSeconds ?? 0);
  // Over six hours means it was left open, not trained.
  return seconds >= 60 && seconds <= 6 * 3600 ? Math.round(seconds / 60) : null;
}
