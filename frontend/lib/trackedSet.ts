import type { FormReport } from '../../shared/poseSessionSummary';

/** Camera-tracked sets: what the camera reported and how it changes the next suggested load. */
export type Energy = 'good' | 'low' | 'unwell';
export type TrackedResult = { full: number; partial: number; holdSeconds?: number; slowdownPct?: number; issues: string[]; form?: FormReport };
/** Saved with every camera count, so accuracy can be read per tracker version. Change it when counting changes. */
export const TRACKER_VERSION = 'live-2026-12-27';
/** What goes in the log: every repetition done, full or short. */
export const totalReps = (result: Pick<TrackedResult, 'full' | 'partial'>) => result.full + result.partial;
export type Fatigue = 'fresh' | 'some' | 'high';

export const ENERGY_KEYS: readonly Energy[] = ['good', 'low', 'unwell'];

/** Slowing reps are the camera's only view of fatigue; it cannot see pain, dizziness or heart rate. */
export function fatigueOf(result?: Pick<TrackedResult, 'slowdownPct' | 'issues'>): Fatigue {
  if (!result) return 'fresh';
  if (result.issues.includes('fatigue') || (result.slowdownPct ?? 0) >= 40) return 'high';
  return (result.slowdownPct ?? 0) >= 20 ? 'some' : 'fresh';
}

/** Lighter when the person reports low energy or the last set ended in high fatigue. Never heavier. */
export function easeLoad(kg: number, energy: Energy | undefined, fatigue: Fatigue) {
  const share = (energy === 'low' ? 0.9 : 1) * (fatigue === 'high' ? 0.9 : 1);
  return share === 1 ? kg : Math.floor(kg * share * 2) / 2;
}

/** Extra rest after a set that ended in high fatigue, seconds. */
export const extraRest = (result?: TrackedResult) => (fatigueOf(result) === 'high' ? 60 : 0);

const count = (value: unknown, max: number) => typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= max;

/** Results restored from the device draft; anything malformed is dropped. */
export function readResults(value: unknown): Record<string, TrackedResult> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).slice(0, 500).filter((entry): entry is [string, TrackedResult] => {
    const row = entry[1] as TrackedResult | null;
    return Boolean(row) && count(row!.full, 1000) && count(row!.partial, 1000) && Array.isArray(row!.issues) && row!.issues.every(id => typeof id === 'string')
      && (row!.holdSeconds === undefined || count(row!.holdSeconds, 86400)) && (row!.slowdownPct === undefined || count(row!.slowdownPct, 1000))
      && (row!.form === undefined || (Boolean(row!.form) && [row!.form.full, row!.form.short, row!.form.clean].every(n => count(n, 1000)) && Array.isArray(row!.form.flagged) && row!.form.flagged.every(flag => count(flag?.rep, 1000) && Array.isArray(flag.issues) && flag.issues.every(id => typeof id === 'string'))));
  }));
}
