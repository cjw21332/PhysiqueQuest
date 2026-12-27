// What the camera noticed over time, from the form report saved with each set. Import-free apart from types: unit tests load it directly.
import type { WorkoutSessionRecord, WorkoutSetResult } from './api';

export const FORM_LABELS: Record<string, string> = {
  depth: 'cut short', knee_valgus: 'knees in', knee_over_toe: 'knee far forward', body_line: 'hips out of line',
  spine_neutral: 'head or back out of line', torso_swing: 'body swinging', uneven_bar: 'bar tilting', tempo: 'rushed',
};
export const formLabel = (id: string) => FORM_LABELS[id] ?? 'form';

/** A report is only as good as its count: when the user corrected the camera by more than one rep, the reps it names are unreliable. */
export const trustedForm = (set: Pick<WorkoutSetResult, 'reps' | 'detectedReps' | 'form'>) =>
  (set.form && Math.abs((set.detectedReps ?? set.reps) - set.reps) <= 1 ? set.form : undefined);

const working = (workout: WorkoutSessionRecord, exerciseId: string) => (workout.sets ?? []).filter(set => set.exerciseId === exerciseId && set.status === 'completed' && set.setType !== 'warmup' && set.reps > 0);

/** Reps with each problem. Short reps come from the count, because not all of them can be placed. */
export function formCounts(sets: readonly WorkoutSetResult[]) {
  const issues: Record<string, number> = {};
  let reps = 0, clean = 0;
  for (const set of sets) {
    const form = trustedForm(set);
    if (!form) continue;
    reps += form.full + form.short; clean += form.clean;
    if (form.short) issues.depth = (issues.depth ?? 0) + form.short;
    for (const row of form.flagged) for (const id of row.issues) if (id !== 'depth') issues[id] = (issues[id] ?? 0) + 1;
  }
  return { reps, clean, issues };
}

export type FormSession = { id: string; date: string; reps: number; clean: number; issues: Record<string, number> };
/** Camera-tracked sessions of one exercise, newest first. */
export function formSessions(workouts: WorkoutSessionRecord[], exerciseId: string): FormSession[] {
  return workouts.filter(workout => workout.status === 'completed')
    .map(workout => ({ id: workout._id, date: workout.endedAt || workout.startedAt, ...formCounts(working(workout, exerciseId)) }))
    .filter(session => session.reps > 0).sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
}

export type FormTrend = { issue: string; label: string; now: number; nowReps: number; before: number; beforeReps: number; direction: 'better' | 'worse' | 'same' };
/** Each problem in the latest session against the one before, by share of reps, biggest first. */
export function formTrend([latest, previous]: FormSession[]): FormTrend[] {
  if (!latest || !previous) return [];
  return [...new Set([...Object.keys(latest.issues), ...Object.keys(previous.issues)])].map(issue => {
    const now = latest.issues[issue] ?? 0, before = previous.issues[issue] ?? 0, change = now / latest.reps - before / previous.reps;
    // One rep in ten either way is within what the camera gets wrong.
    return { issue, label: formLabel(issue), now, nowReps: latest.reps, before, beforeReps: previous.reps, direction: Math.abs(change) <= 0.101 ? 'same' as const : change < 0 ? 'better' as const : 'worse' as const };
  }).sort((a, b) => Math.max(b.now / b.nowReps, b.before / b.beforeReps) - Math.max(a.now / a.nowReps, a.before / a.beforeReps));
}

/** The camera's count against the reps the user saved. An uncorrected set counts as right, so this is what users accepted, not a measured accuracy. */
export function countAccuracy(workouts: WorkoutSessionRecord[], exerciseId?: string) {
  const misses = workouts.filter(workout => workout.status === 'completed').flatMap(workout => (workout.sets ?? [])
    .filter(set => (!exerciseId || set.exerciseId === exerciseId) && set.status === 'completed' && set.source === 'manual' && set.detectedReps !== undefined && set.reps > 0)
    .map(set => Math.abs(set.detectedReps! - set.reps)));
  return misses.length ? { sets: misses.length, exact: misses.filter(miss => miss === 0).length, withinOne: misses.filter(miss => miss <= 1).length, averageMiss: Math.round(misses.reduce((sum, miss) => sum + miss, 0) / misses.length * 10) / 10 } : null;
}

/** Share of reps with a problem above which the weight should wait, and the fewest such reps worth acting on. */
const HOLD_SHARE = 0.2, HOLD_REPS = 2;
/** The reason to hold the weight after these sets, or null. */
export function formHold(sets: readonly WorkoutSetResult[]): { reps: number; of: number; label: string } | null {
  const { reps, clean, issues } = formCounts(sets), bad = reps - clean;
  if (!reps || bad < HOLD_REPS || bad / reps <= HOLD_SHARE) return null;
  const [top] = Object.entries(issues).sort(([, a], [, b]) => b - a);
  return { reps: bad, of: reps, label: formLabel(top?.[0] ?? '') };
}
