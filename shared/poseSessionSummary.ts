export type NativePoseSummary = {
  completeReps: number;
  partialReps: number;
  durationSeconds: number;
  holdMs: number | null;
  /** How much slower the last reps were than the first ones, percent. Absent under five reps. */
  slowdownPct?: number;
  issues?: Array<{ id: PoseIssueId; count: number }>;
  form?: FormReport;
};

/** What the camera noticed, rep by rep. `flagged` holds only reps with something to fix; short reps that cannot be placed are only in `short`. */
export type FormReport = { full: number; short: number; clean: number; flagged: { rep: number; issues: string[] }[] };
/** Issues that belong to one repetition. */
export const REP_ISSUES: readonly string[] = ['knee_valgus', 'knee_over_toe', 'body_line', 'spine_neutral', 'torso_swing', 'uneven_bar', 'tempo', 'depth'];
export const MAX_FLAGGED_REPS = 60;

export function createRepReport() {
  const marks = new Map<number, Set<string>>();
  let current = new Set<string>();
  return {
    /** Issues on screen now. They belong to the rep being done, which is known when it is counted. */
    observe(ids: readonly string[]) { for (const id of ids) if (id !== 'depth' && REP_ISSUES.includes(id)) current.add(id); },
    counted(rep: number) { if (current.size) marks.set(rep, current); current = new Set(); },
    /** Anything seen after the last rep is racking the weight, not form. */
    finish(full: number, short: number, shortReps: number[] | null): FormReport {
      const total = full + short;
      for (const rep of shortReps ?? []) marks.set(rep, new Set([...(marks.get(rep) ?? []), 'depth']));
      const flagged = [...marks].filter(([rep]) => rep <= total).sort(([a], [b]) => a - b).map(([rep, issues]) => ({ rep, issues: [...issues] }));
      return { full, short, clean: Math.max(0, total - flagged.length - (shortReps ? 0 : short)), flagged: flagged.slice(0, MAX_FLAGGED_REPS) };
    },
  };
}

export function isFormReport(value: unknown): value is FormReport {
  if (!value || typeof value !== 'object') return false;
  const { full, short, clean, flagged } = value as FormReport, count = (n: unknown) => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 1000;
  return count(full) && count(short) && count(clean) && Array.isArray(flagged) && flagged.length <= MAX_FLAGGED_REPS
    && flagged.every(row => Boolean(row) && count(row.rep) && Array.isArray(row.issues) && row.issues.length > 0 && row.issues.every(id => REP_ISSUES.includes(id)));
}

/** What the workout screen planned for the set being tracked. */
export type TrackedSetPlan = { label: string; load: string; targetReps: number; targetSeconds: number };
export function parseTrackedSetPlan(value: unknown): TrackedSetPlan | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const { label, load, targetReps, targetSeconds } = value as Record<string, unknown>;
  const count = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 3600;
  return typeof label === 'string' && label.length <= 40 && typeof load === 'string' && load.length <= 40 && count(targetReps) && count(targetSeconds) ? { label, load, targetReps, targetSeconds } : undefined;
}

export const POSE_ISSUES = {
  body_line: { title: 'Body alignment', advice: 'Keep your shoulders, hips and ankles in a comfortable line.' },
  spine_neutral: { title: 'Head and spine alignment', advice: 'Keep your head and shoulders aligned with your torso.' },
  knee_valgus: { title: 'Knee alignment', advice: 'Guide your knee over your foot as you move.' },
  knee_over_toe: { title: 'Knee position', advice: 'Check your stance and move within a comfortable range.' },
  torso_swing: { title: 'Torso movement', advice: 'Brace your trunk and move the working joint under control.' },
  uneven_bar: { title: 'Bar tilting', advice: 'Rack it, then check both sides carry the same plates and the collars are tight.' },
  depth: { title: 'Movement range', advice: 'Use a comfortable full range of motion without forcing depth.' },
  tempo: { title: 'Movement tempo', advice: 'Move at a steady pace and keep each repetition controlled.' },
  injury_risk: { title: 'Injury-risk form stops', advice: 'The tracker stopped you for form that can lead to injury. Use a lighter load until the movement stays clean.' },
  fatigue: { title: 'Fatigue warning', advice: 'Your reps slowed sharply. Rest longer between sets or reduce the load next time.' },
  equipment: { title: 'Equipment problem reported', advice: 'Do not use that equipment again until gym staff have inspected it.' },
} as const;
export const SAFETY_ISSUES: readonly PoseIssueId[] = ['injury_risk', 'fatigue', 'equipment'];
export type PoseIssueId = keyof typeof POSE_ISSUES;

export function parseNativePoseSummary(value: unknown): NativePoseSummary | null {
  if (!value || typeof value !== 'object') return null;
  const input = value as Record<string, unknown>;
  const valid = (n: unknown, max: number) => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 && n <= max;
  if (!valid(input.completeReps, 100000) || !valid(input.partialReps, 100000) || !valid(input.durationSeconds, 86400) ||
      !(input.holdMs === null || valid(input.holdMs, 86400000)) || !(input.slowdownPct === undefined || valid(input.slowdownPct, 1000))) return null;
  if (input.issues !== undefined && (!Array.isArray(input.issues) || input.issues.length > Object.keys(POSE_ISSUES).length || input.issues.some((item: unknown) => {
    if (!item || typeof item !== 'object') return true;
    const issue = item as Record<string, unknown>;
    return typeof issue.id !== 'string' || !Object.prototype.hasOwnProperty.call(POSE_ISSUES, issue.id) || !valid(issue.count, 100000) || issue.count === 0;
  }))) return null;
  if (input.form !== undefined && !isFormReport(input.form)) return null;
  return input as NativePoseSummary;
}

/** Percent the last two reps slowed against the median of the first three; undefined under five reps. */
export function repSlowdown(times: readonly number[]): number | undefined {
  if (times.length < 5) return undefined;
  const gaps = times.slice(1).map((time, index) => time - times[index]);
  const baseline = gaps.slice(0, 3).sort((a, b) => a - b)[1];
  const recent = (gaps[gaps.length - 1] + gaps[gaps.length - 2]) / 2;
  return baseline > 0 ? Math.min(1000, Math.max(0, Math.round((recent / baseline - 1) * 100))) : undefined;
}

/** Time spent tracking after detection, excluding paused intervals. */
export function createPoseSessionClock(now: () => number) {
  let startAt: number | null = null;
  let elapsed = 0;
  return {
    start() { if (startAt === null) startAt = now(); },
    pause() { if (startAt !== null) { elapsed += Math.max(0, now() - startAt); startAt = null; } },
    seconds() { return Math.floor((elapsed + (startAt === null ? 0 : Math.max(0, now() - startAt))) / 1000); },
  };
}
