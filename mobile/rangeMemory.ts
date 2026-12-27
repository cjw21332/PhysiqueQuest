import type { PersonalRange } from '../shared/exerciseEngine';

/** Long enough for one workout. Later the phone stands somewhere else, and the same movement measures differently. */
const KEEP_MS = 3 * 60 * 60 * 1000;
const known = new Map<string, { range: PersonalRange; at: number }>();

export const rangeMemory = {
  get(exercise: string, now = Date.now()) { const entry = known.get(exercise); return entry && now - entry.at < KEEP_MS ? entry.range : undefined; },
  set(exercise: string, range: PersonalRange, now = Date.now()) { known.set(exercise, { range, at: now }); },
  forget(exercise: string) { known.delete(exercise); },
};
/** Slow, full reps before the first set of an exercise. */
export const RANGE_REPS = 2;
