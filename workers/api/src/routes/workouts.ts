// Port of backend workouts/workouts.controller.ts + workouts.service.ts (port map §2.6), collection `workout_sessions`.
// Left on Render: POST /workouts/:id/ai-summary (AI).
import { ObjectId } from 'bson';
import { dataRoutes, ok } from '../http/edge';
import { parseIntPipe } from '../http/validate';
import { defineModel } from '../model';
import { httpError } from '../auth/http';
import { getDb, type Db, type Doc } from '../db';
import type { Env } from '../env';
import { calendarWeekday, shiftCalendarDate, validCalendarDate, workoutCalendarDate, workoutCreditFilter } from '../workouts/contract';

export const COLL = 'workout_sessions';
export const Workout = defineModel({
  defaults: { pausedSeconds: () => 0, status: () => 'active', exerciseResults: () => [], exercises: () => [], sets: () => [], appliedRecordingIds: () => [], revision: () => 0 },
  mixed: ['exercises', 'sets'],
});
const notFound = () => httpError(404, 'Workout not found');

export function validTime(value: string, name: string) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime()) || date.getTime() > Date.now() + 60_000) throw httpError(400, `${name} is invalid or in the future`);
  return date;
}
export const validZone = (timezone: string) => { try { new Intl.DateTimeFormat('en', { timeZone: timezone }); return true; } catch { return false; } };

/** WorkoutsService.forDay after its checks: the week's candidates (lean), kept when their calendar date is `date`. */
export async function dayWorkouts(db: Db, userId: ObjectId, date: string, timezone: string): Promise<Doc[]> {
  const monday = shiftCalendarDate(date, -calendarWeekday(date));
  const start = new Date(Date.parse(`${monday}T00:00:00Z`) - 36 * 60 * 60 * 1000);
  const end = new Date(Date.parse(`${shiftCalendarDate(monday, 7)}T00:00:00Z`) + 36 * 60 * 60 * 1000);
  const rows = await db.collection(COLL).find({
    userId, $or: [{ scheduledDate: date }, { scheduledDate: { $exists: false }, startedAt: { $gte: start, $lt: end } }, { activityDate: date }],
  }, { sort: { startedAt: -1, _id: -1 } });
  return rows.filter(w => workoutCalendarDate({ ...w, startedAt: (w.startedAt as Date).toISOString() } as never, timezone) === date);
}

/** WorkoutsService.summary's aggregation, verbatim: it runs on Atlas exactly as Render runs it. */
function summaryPipeline(userId: ObjectId, timezone: string): Doc[] {
  return [
    { $match: { userId, status: 'completed', endedAt: { $type: 'date' } } },
    { $set: { day: { $ifNull: ['$activityDate', { $dateToString: { date: '$endedAt', format: '%Y-%m-%d', timezone: { $ifNull: ['$timezone', timezone] } } }] } } },
    { $facet: {
      dates: [{ $match: workoutCreditFilter }, { $group: { _id: '$day' } }, { $sort: { _id: 1 } }],
      personalRecords: [
        { $unwind: '$sets' },
        { $match: { 'sets.status': 'completed', 'sets.reps': { $gt: 0 }, 'sets.loadKg': { $gt: 0 } } },
        { $sort: { 'sets.loadKg': -1, 'sets.reps': -1, 'sets.durationSeconds': -1, endedAt: -1 } },
        { $group: { _id: '$sets.exerciseId', best: { $first: '$sets' }, exercises: { $first: '$exercises' }, date: { $first: '$day' } } },
        { $project: {
          _id: 0, exerciseId: '$_id',
          name: { $let: { vars: { exercise: { $arrayElemAt: [{ $filter: { input: '$exercises', as: 'exercise', cond: { $eq: ['$$exercise.exerciseId', '$_id'] } } }, 0] } }, in: { $ifNull: ['$$exercise.name', '$_id'] } } },
          reps: '$best.reps', durationSeconds: '$best.durationSeconds', loadKg: '$best.loadKg', loadValue: '$best.loadValue', loadUnit: '$best.loadUnit', date: 1,
        } },
      ],
      volumes: [
        { $unwind: '$sets' },
        { $match: { 'sets.status': 'completed', 'sets.reps': { $gt: 0 }, 'sets.loadKg': { $gt: 0 }, 'sets.setType': { $nin: ['warmup'] } } },
        { $group: { _id: { session: '$_id', exercise: '$sets.exerciseId' }, volumeKg: { $sum: { $multiply: ['$sets.loadKg', '$sets.reps'] } }, day: { $first: '$day' } } },
        { $sort: { volumeKg: -1, day: -1 } },
        { $group: { _id: '$_id.exercise', volumeKg: { $first: '$volumeKg' }, date: { $first: '$day' } } },
      ],
    } },
  ];
}

/** WorkoutsService.summary for a valid timezone (also read by the activity state). */
export async function workoutSummary(db: Db, userId: ObjectId, timezone: string) {
  const [result] = await db.collection(COLL).aggregate(summaryPipeline(userId, timezone));
  const dates = (result?.dates ?? []) as Array<{ _id: string }>;
  const records = (result?.personalRecords ?? []) as Array<Doc & { exerciseId: string }>;
  const volumes = (result?.volumes ?? []) as Array<{ _id: string; volumeKg: number; date: string }>;
  return {
    trainingDates: dates.map(row => row._id),
    personalRecords: records.map(record => { const volume = volumes.find(row => row._id === record.exerciseId); return { ...record, volumeKg: volume?.volumeKg, volumeDate: volume?.date }; }),
    policyVersion: 2,
  };
}

/** One history page of GET /workouts (also part of GET /home). */
export async function workoutPage(db: Db, userId: ObjectId, limit: number, page: Doc = {}) {
  const rows = await db.collection(COLL).find({ userId, ...page }, { sort: { startedAt: -1, _id: -1 }, limit: Math.min(Math.max(limit, 1), 100) });
  return workoutsFrom(rows);
}

/** Every session of one person, newest first: GET /home takes the first history page, the active session and the activity from it. */
export const allWorkouts = (db: Db, userId: ObjectId) => db.collection(COLL).find({ userId }, { sort: { startedAt: -1, _id: -1 } });
export const workoutsFrom = (rows: Doc[]) => rows.map(w => Workout.toJSON(w, { hydrated: true }));
export const activeFrom = (latest?: Doc) => latest?.status === 'active' ? Workout.toJSON(latest, { hydrated: true }) : null;

/** GET /workouts/active's body. Recovery follows the latest full session; recorded sets are not sessions. No session → null. */
export async function activeWorkout(db: Db, userId: ObjectId) {
  const [latest] = await db.collection(COLL).find({ userId, origin: { $ne: 'recorded-set' } }, { sort: { startedAt: -1, _id: -1 }, limit: 1 });
  return activeFrom(latest);
}

export function workoutRoutes(deps: { db?: (env: Env) => Db } = {}) {
  const dbOf = (env: Env) => (deps.db ?? getDb)(env);
  return dataRoutes('workouts', r => {
    r.get('/workouts', async c => {
      const limit = parseIntPipe(c.req.query('limit'), 20);
      const date = c.req.query('date');
      const userId = new ObjectId(c.var.user.userId);
      if (date !== undefined) {
        const timezone = c.req.query('timezone') ?? 'UTC';
        if (!validCalendarDate(date)) throw httpError(400, 'Choose a valid workout date.');
        if (!validZone(timezone)) throw httpError(400, 'Choose a valid timezone.');
        const day = await dayWorkouts(dbOf(c.env), userId, date, timezone);
        return ok(c, day.map(w => Workout.toJSON(w, { hydrated: false })));
      }
      const [time, cursorId] = c.req.query('before')?.split('|') ?? [];
      const boundary = time ? validTime(time, 'History boundary') : undefined;
      if (cursorId && !ObjectId.isValid(cursorId)) throw httpError(400, 'History cursor is invalid');
      const page = boundary
        ? cursorId ? { $or: [{ startedAt: { $lt: boundary } }, { startedAt: boundary, _id: { $lt: new ObjectId(cursorId) } }] } : { startedAt: { $lt: boundary } }
        : {};
      return ok(c, await workoutPage(dbOf(c.env), userId, limit, page));
    });

    r.get('/workouts/active', async c => c.json(await activeWorkout(dbOf(c.env), new ObjectId(c.var.user.userId))));

    r.get('/workouts/summary', async c => {
      const timezone = c.req.query('timezone') ?? 'UTC';
      if (!validZone(timezone)) throw httpError(400, 'Timezone is invalid');
      return ok(c, await workoutSummary(dbOf(c.env), new ObjectId(c.var.user.userId), timezone));
    });

    r.get('/workouts/:id', async c => {
      const id = c.req.param('id');
      if (!ObjectId.isValid(id)) throw notFound();
      const workout = await dbOf(c.env).collection(COLL).findOne({ _id: new ObjectId(id), userId: new ObjectId(c.var.user.userId) });
      if (!workout) throw notFound();
      return ok(c, Workout.toJSON(workout, { hydrated: true }));
    });
  }, deps);
}
