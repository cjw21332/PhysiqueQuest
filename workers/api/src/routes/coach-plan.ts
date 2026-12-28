// Port of backend coach.controller.ts GET plan and PUT plan/day|week (coach.service.ts getPlan/writeDays).
// Only the saved-plan path runs here. With no saved plan for the current contextHash, Render generates one
// (ExerciseDB + OpenAI), so the request passes through untouched and Render counts the AI quota itself. A saved plan uses no AI and no quota.
import { ObjectId } from 'bson';
import type { Context } from 'hono';
import { dataRoutes, fencedWrite, ok, passThrough, readBody, type DataEnv } from '../http/edge';
import { errorEnvelope, httpError, httpException } from '../auth/http';
import { defineModel, nullifyUndefined } from '../model';
import { getDb, type Db, type Doc } from '../db';
import type { Env } from '../env';
import { transformProfile } from '../health-crypto';
import { applyFeedback, type CoachFeedback } from '../coach/coach-planner';
import { coachProgramContext, recentFeedback, sha256Hex, type Profile } from '../coach/context';
import { dayUpdateSchema, weekUpdateSchema, type DayUpdate } from '../schemas/coach';

type C = Context<DataEnv>;
type Plan = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any -- Mixed `plan`, as Render types it
const COLL = 'coach_programs';
const Timestamped = defineModel({ defaults: {} });

/** AiRateLimitGuard (used by the food scanner): both buckets in one fenced write (privacy/lifecycle-quota.ts consumeQuota). Returns a 429, or null to go on. */
export async function consumeAiQuota(c: C, db: Db): Promise<Response | null> {
  const limit = (raw: string | undefined, fallback: number) => {
    if (!raw) return fallback;
    const value = Number(raw);
    if (!Number.isSafeInteger(value) || value < 1 || value > 100000) throw httpError(503, 'AI request limits are not configured correctly.');
    return value;
  };
  const perUser = limit(c.env.AI_RATE_LIMIT_PER_USER_HOUR, 30), total = limit(c.env.AI_RATE_LIMIT_GLOBAL_DAY, 500);
  const now = Date.now(), hour = Math.floor(now / 3600000), day = Math.floor(now / 86400000);
  const { userId, generation } = c.var.user;
  let counts: number[];
  try {
    const bucket = async (key: string, expiresAt: Date, owned: boolean) => ({
      op: 'findOneAndUpdate' as const, coll: 'auth_rate_limits', upsert: true as const, returnDocument: 'after' as const, filter: { _id: await sha256Hex(key) },
      update: { $inc: { hits: 1 }, $setOnInsert: { expiresAt, ...(owned ? { userId: new ObjectId(userId), generation } : {}) } },
    });
    const result = await db.fenced(userId, generation, [
      await bucket(`ai:user:${userId}:${hour}`, new Date((hour + 2) * 3600000), true),
      await bucket(`ai:global:${day}`, new Date((day + 2) * 86400000), false),
    ]);
    if (!result.ok) throw new Error('fence');
    counts = result.results.map(row => (row as Doc | null)?.hits as number);
    if (!counts.every(Number.isInteger)) throw new Error('Invalid quota record');
  } catch { throw httpError(503, 'AI request limits are temporarily unavailable.'); }
  if (counts[0] <= perUser && counts[1] <= total) return null;
  const reset = counts[1] > total ? (day + 1) * 86400000 : (hour + 1) * 3600000;
  const minutes = Math.max(1, Math.ceil((reset - now) / 60000));
  const body = httpException(429, `AI request limit reached. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`).body;
  return c.json(errorEnvelope(429, body, c.get('requestId')), 429, { 'Retry-After': String(Math.max(1, Math.ceil((reset - now) / 1000))) });
}

export function coachPlanRoutes(deps: { db?: (env: Env) => Db } = {}) {
  const dbOf = (env: Env) => (deps.db ?? getDb)(env);

  /** CoachService.getPlan's saved-plan branch, or null where Render would 404 or generate. */
  async function savedPlan(c: C, db: Db, withFeedback: boolean): Promise<Plan | null> {
    const owner = new ObjectId(c.var.user.userId);
    const [profileDoc, settings, feedback] = await Promise.all([
      db.collection('profiles').findOne({ userId: owner }),
      db.collection('settings').findOne({ userId: owner }),
      withFeedback ? recentFeedback(db, c.env, c.var.user.userId) : Promise.resolve([] as CoachFeedback[]),
    ]);
    if (!profileDoc) return null;
    const profile = await transformProfile({ ...profileDoc }, false, c.env) as unknown as Profile;
    const values = ((settings as Doc | null)?.values ?? {}) as Record<string, unknown>;
    const { schedule, contextHash } = await coachProgramContext(profile, values);
    const saved = await db.collection(COLL).findOne({ userId: owner, contextHash });
    if (!saved) return null;
    const plan = { ...(saved.plan as Plan), weekLabel: schedule.weekLabel, ageNote: schedule.ageNote, programVersion: contextHash };
    return withFeedback ? applyFeedback(plan as never, feedback) : plan;
  }

  /** CoachService.writeDays. */
  async function writeDays(c: C, programVersion: string, updates: Omit<DayUpdate, 'programVersion'>[], restOthers: boolean) {
    const db = dbOf(c.env);
    const current = await savedPlan(c, db, false);
    if (!current) return passThrough(c);
    if (current.programVersion !== programVersion) throw httpError(409, 'Your plan changed. Refresh it before saving.');
    const byIndex = new Map(updates.map(update => [update.dayIndex, update]));
    // coach.service.ts writeDays, verbatim.
    const days = (current.days as Plan[]).map(day => {
      const update = byIndex.get(day.index);
      if (update) return { ...day, title: update.title, focus: update.title, isWorkoutDay: update.exercises.length > 0, exercises: update.exercises, formTip: null, availabilityNote: null, equipmentLabel: [...new Set(update.exercises.map(item => item.equipment).filter(Boolean))].join(' + ') };
      return restOthers ? { ...day, title: day.index === 6 ? 'Rest day' : 'Recovery day', focus: null, isWorkoutDay: false, exercises: [], formTip: null, availabilityNote: null, equipmentLabel: '' } : day;
    });
    const plan: Plan = { ...current, days, sessionCount: days.filter(day => day.isWorkoutDay).length, libraryReady: current.libraryReady || updates.some(update => update.exercises.length > 0) };
    delete plan.programVersion;
    // Mongoose keeps undefined inside the Mixed `plan` and the driver stores it as null.
    await fencedWrite(c, db, {
      op: 'findOneAndUpdate', coll: COLL, upsert: true, returnDocument: 'after', filter: { userId: new ObjectId(c.var.user.userId), contextHash: programVersion },
      update: Timestamped.upsert({ $set: { plan: nullifyUndefined(plan) } }, 'findOneAndUpdate'),
    });
    const reread = await savedPlan(c, db, true);
    // The profile changed between the write and the re-read. Passing through would make Render run the edit again
    // under the new hash (and maybe generate a plan); the saved plan no longer matches, which is Render's 409.
    if (!reread) throw httpError(409, 'Your plan changed. Refresh it before saving.');
    return ok(c, reread);
  }

  return dataRoutes('coach-plan', r => {
    r.get('/coach/plan', async c => {
      const db = dbOf(c.env);
      const plan = await savedPlan(c, db, true);
      // A saved plan costs no AI call, so it is not counted against the AI limit (Render counts views too). Making one is: on Render.
      return plan ? ok(c, plan) : passThrough(c);
    });

    r.put('/coach/plan/day', async c => {
      const parsed = dayUpdateSchema.safeParse(await readBody(c));
      if (!parsed.success) throw httpError(400, 'Invalid day or exercise details.');
      return writeDays(c, parsed.data.programVersion, [parsed.data], false);
    });

    r.put('/coach/plan/week', async c => {
      const parsed = weekUpdateSchema.safeParse(await readBody(c));
      if (!parsed.success) throw httpError(400, 'Invalid days or exercise details.');
      return writeDays(c, parsed.data.programVersion, parsed.data.days, true);
    });
  }, deps);
}
