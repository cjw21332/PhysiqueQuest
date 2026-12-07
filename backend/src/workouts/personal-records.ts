import { activityDate, workoutCalendarDate } from './workout-contract.js';

type DaySession = { status?: string; origin?: string; startedAt: Date | string; timezone?: string; dayIndex?: number; scheduledDate?: string; activityDate?: string; sets?: { exerciseId: string; status: string; loadKg?: number; reps?: number; setType?: string }[] };

/**
 * Today's daily-mission evidence: completed working sets (not warm-ups, active sessions included) and whether any of them
 * beat a previous best for that exercise (more load, or more reps at the same or higher load than any earlier set).
 * Unlike personalRecordDays, bodyweight sets count, so the bonus is reachable without a barbell.
 */
export function trainingToday(sessions: DaySession[], timezone: string, today: string) {
  const prior = new Map<string, { load: number; reps: number }[]>();
  const todays: { exerciseId: string; load: number; reps: number }[] = [];
  for (const session of sessions) {
    if ((session.status !== 'completed' && session.status !== 'active') || session.origin === 'recorded-set') continue;
    const date = workoutCalendarDate({ ...session, startedAt: new Date(session.startedAt).toISOString() } as Parameters<typeof workoutCalendarDate>[0], timezone);
    for (const set of session.sets ?? []) {
      if (set.status !== 'completed' || set.setType === 'warmup' || !set.exerciseId || !Number.isInteger(set.reps) || !(set.reps! > 0)) continue;
      const row = { load: Number.isFinite(set.loadKg) && set.loadKg! > 0 ? set.loadKg! : 0, reps: set.reps! };
      if (date === today) todays.push({ exerciseId: set.exerciseId, ...row });
      else if (date < today && session.status === 'completed') prior.set(set.exerciseId, [...(prior.get(set.exerciseId) ?? []), row]);
    }
  }
  const beatBest = todays.some(set => { const earlier = prior.get(set.exerciseId); return !!earlier?.length && !earlier.some(row => row.load >= set.load && row.reps >= set.reps); });
  return { workingSets: todays.length, beatBest };
}
type Session = { userId?: unknown; endedAt?: Date; timezone?: string; status?: string; sets?: { exerciseId: string; status: string; loadKg?: number; reps?: number }[] };
export function personalRecordDays(sessions: Session[], fallbackTimezone = 'UTC'): Map<string, Set<string>> {
  const best = new Map<string, number>(), days = new Map<string, Set<string>>();
  for (const session of [...sessions].sort((a, b) => Number(new Date(a.endedAt ?? 0)) - Number(new Date(b.endedAt ?? 0)))) {
    if (session.status !== 'completed' || !session.endedAt) continue;
    const owner = String(session.userId ?? ''), date = activityDate(session.endedAt, session.timezone || fallbackTimezone);
    const sessionBest = new Map<string, number>();
    for (const set of session.sets ?? []) {
      if (set.status !== 'completed' || !set.exerciseId || !Number.isFinite(set.loadKg) || !(set.loadKg! > 0) || !Number.isInteger(set.reps) || !(set.reps! > 0)) continue;
      const key = `${owner}:${set.exerciseId}`;
      sessionBest.set(key, Math.max(sessionBest.get(key) ?? 0, set.loadKg!));
    }
    for (const [key, load] of sessionBest) { const previous = best.get(key); if (previous !== undefined && load > previous) { if (!days.has(owner)) days.set(owner, new Set()); days.get(owner)!.add(date); } best.set(key, Math.max(previous ?? 0, load)); }
  }
  return days;
}
