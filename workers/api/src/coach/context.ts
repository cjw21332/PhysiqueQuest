// Port of backend coach/coach.service.ts coachProgramContext and the feedback read getPlan uses.
// contextHash must be byte-equal to Render's (test/coach-context.test.ts, Node-made fixtures): a different hash
// only makes the edge miss and pass through, but it would never find the saved plan.
import { ObjectId } from 'bson';
import type { Db, Doc } from '../db';
import { transformFeedbackHealth } from '../health-crypto';
import type { Env } from '../env';
import { ageBand, CoachPlanner, type CoachFeedback, type PlanProfile } from './coach-planner';

/** The decrypted lean profile (Render's ProfileSchema post('findOne') hook decrypts health fields). */
export type Profile = PlanProfile & { healthConsentAt?: Date | string };

export const sha256Hex = async (text: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map(b => b.toString(16).padStart(2, '0')).join('');

export async function coachProgramContext(profile: Profile, values: Record<string, unknown>) {
  const equipment = profile.equipment ?? (Array.isArray(values.equipment) ? values.equipment as string[] : []);
  const duration = profile.duration ?? (typeof values.duration === 'string' ? values.duration : '45 min');
  const injuries = profile.healthConsentAt ? profile.injuries ?? [] : [];
  const healthRisks = profile.healthConsentAt ? profile.healthRisks ?? [] : [];
  const context = { ...profile, injuries, healthRisks, equipment, duration };
  const schedule = new CoachPlanner().build(context, []);
  const sorted = (items: string[]) => [...new Set(items.map(value => value.trim().toLowerCase()))].sort();
  const contextHash = await sha256Hex(JSON.stringify({
    version: 2, goal: profile.goal, days: schedule.days.filter(day => day.isWorkoutDay).map(day => day.index),
    ...(ageBand(profile.age) !== 'under35' && { ageBand: ageBand(profile.age) }),
    ...(schedule.split && { split: schedule.split }),
    ...(injuries.length && { injuries: sorted(injuries) }),
    ...(healthRisks.length && { healthRisks: sorted(healthRisks) }),
    duration, equipment: sorted(equipment), conditions: sorted(profile.conditions ?? []),
  }));
  return { context, contextHash, equipment, schedule };
}

/** FeedbackService.list(userId, 20) (collection workout_feedback) as CoachService.getPlan maps it: newest 20, health fields decrypted. */
export async function recentFeedback(db: Db, env: Env, userId: string): Promise<CoachFeedback[]> {
  const rows = await db.collection('workout_feedback').find({ userId: new ObjectId(userId) }, { sort: { createdAt: -1 }, limit: 20 });
  const plain = await Promise.all(rows.map(row => transformFeedbackHealth(row as Doc, false, env)));
  return plain.map(({ exercise, rpe, difficulty, enjoyment, painLocations }) => ({
    exercise, rpe, difficulty, enjoyment, pain: Boolean((painLocations as string[] | undefined)?.some(location => location.trim())),
  }) as CoachFeedback);
}
