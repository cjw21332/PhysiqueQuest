// Port of WorkoutsService's write paths (port map §2.6) behind route key 'workout-writes', plus the
// NotificationsService.addOnce + PushService.enqueue that finishing a workout triggers (§3).
// Render stores DTO instances: every declared field is an own property, so unsent ones reach Mixed arrays
// (exercises, sets) as undefined and are stored as null. instance() + nullifyUndefined reproduce that.
import { ObjectId } from 'bson';
import type { Context } from 'hono';
import { dataRoutes, fencedWrite, ok, readBody, type DataEnv } from '../http/edge';
import { validate, type Schema } from '../http/validate';
import { ApplyRecording, CancelWorkout, CompleteWorkout, CreateWorkout, PauseWorkout, RecordedWorkout, SaveSet, SetResult, UpdateRoutine, WorkoutExercise } from '../schemas/workouts';
import { defineModel, nullifyUndefined } from '../model';
import { httpError } from '../auth/http';
import { sha256Hex } from '../auth/tokens';
import { lifecycleGeneration } from '../auth/session';
import { getDb, type Db, type Doc } from '../db';
import type { Env } from '../env';
import { activityDate, calendarWeekday, plannedDayResults, validCalendarDate, workoutCalendarDate, type WorkoutRecord } from '../workouts/contract';
import { COLL, Workout, dayWorkouts, validTime } from './workouts';

type C = Context<DataEnv>;
const Notifications = defineModel({ defaults: { items: () => [], reminder: () => null } });
const PushDelivery = defineModel({ defaults: { status: () => 'pending', attempts: () => 0 } });
const RELOAD = 'Reload this workout before retrying.';
const notFound = () => httpError(404, 'Workout not found');
const conflict = (message: string) => httpError(409, message);
const isDuplicate = (error: unknown) => error instanceof Error && error.message.includes('E11000');

/** WorkoutsService's hash: sha256 of JSON with object keys sorted (arrays keep their order). */
export function workoutHash(value: unknown): Promise<string> {
  return sha256Hex(JSON.stringify(value, (_key, item) => item && typeof item === 'object' && !Array.isArray(item)
    ? Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]])) : item));
}
/** The DTO instance class-transformer builds: every declared key present (undefined when unsent), nested too. */
function instance(schema: Schema, value: Doc): Doc {
  return Object.fromEntries(Object.entries(schema).map(([key, field]) => {
    const v = value[key];
    if (field.nested && Array.isArray(v)) return [key, v.map(item => instance(field.nested!, item as Doc))];
    if (field.nested && v && typeof v === 'object') return [key, instance(field.nested, v as Doc)];
    return [key, v];
  }));
}
const stripUndefined = (doc: Doc) => Object.fromEntries(Object.entries(doc).filter(([, v]) => v !== undefined));

function validateLoad(result: Doc) {
  if ((result.loadValue === undefined) !== (result.loadUnit === undefined) ||
      (result.loadValue !== undefined && (result.loadKg === undefined ||
        Math.abs((result.loadKg as number) - (result.loadValue as number) / (result.loadUnit === 'lbs' ? 2.2046226218 : 1)) > 0.001))) {
    throw httpError(400, 'Weight and unit must match the saved kilogram value.');
  }
}
const revisionFilter = (revision: number) => (revision === 0 ? { $or: [{ revision: 0 }, { revision: { $exists: false } }] } : { revision });
const json = (doc: Doc) => Workout.toJSON(doc, { hydrated: true });

export function workoutWriteRoutes(deps: { db?: (env: Env) => Db } = {}) {
  const dbOf = (c: C) => (deps.db ?? getDb)(c.env);
  const user = (c: C) => new ObjectId(c.var.user.userId);

  async function owned(c: C, id: string): Promise<Doc> {
    if (!ObjectId.isValid(id)) throw notFound();
    const workout = await dbOf(c).collection(COLL).findOne({ _id: new ObjectId(id), userId: user(c) });
    if (!workout) throw notFound();
    return workout;
  }

  /** WorkoutsService.change: compare-and-set on revision for an active workout. */
  async function change(c: C, id: string, revision: number, patch: Doc): Promise<Doc> {
    return await fencedWrite(c, dbOf(c), {
      op: 'findOneAndUpdate', coll: COLL, returnDocument: 'after', require: true,
      filter: { _id: new ObjectId(id), userId: user(c), status: 'active', ...revisionFilter(revision) },
      update: Workout.update({ $set: nullifyUndefined(stripUndefined(patch)) as Doc, $inc: { revision: 1 } }),
    }, () => conflict('This workout changed on another screen. Reload it before retrying.')) as Doc;
  }

  /** WorkoutsService.insertOnce: an optional request key makes a retried save return the same workout. */
  async function insertOnce(c: C, requestKey: string | undefined, payload: Doc): Promise<Doc> {
    const db = dbOf(c);
    if (!requestKey) {
      const doc = Workout.newDoc({ userId: user(c), ...payload });
      await fencedWrite(c, db, { op: 'insertOne', coll: COLL, doc });
      return doc;
    }
    const requestHash = await workoutHash(payload);
    const filter = { userId: user(c), requestKey };
    let record: Doc | null;
    try {
      record = await fencedWrite(c, db, {
        op: 'findOneAndUpdate', coll: COLL, returnDocument: 'after', upsert: true, filter,
        update: Workout.upsert({ $setOnInsert: { ...(nullifyUndefined(stripUndefined(payload)) as Doc), ...filter, requestHash } }, 'findOneAndUpdate'),
      }) as Doc | null;
    } catch (error) {
      if (!isDuplicate(error)) throw error;
      record = await db.collection(COLL).findOne(filter);
    }
    if (!record || record.requestHash !== requestHash) throw conflict('This save key was already used for different data.');
    return record;
  }

  async function create(c: C, dto: Doc): Promise<Doc> {
    const startedAt = validTime(dto.startedAt as string, 'Workout start time');
    const scheduledDate = dto.scheduledDate as string | undefined;
    if (scheduledDate && (dto.origin !== 'planned' || !validCalendarDate(scheduledDate) || calendarWeekday(scheduledDate) !== dto.dayIndex)) {
      throw httpError(400, 'The scheduled date must match the selected plan weekday.');
    }
    const exercises = dto.exercises as Doc[] | undefined;
    const ids = dto.exerciseIds as string[];
    if (dto.origin === 'planned' && !exercises?.length) throw httpError(400, 'A planned workout needs exercise snapshots.');
    if (exercises && (exercises.length !== ids.length || exercises.some((exercise, index) => exercise.exerciseId !== ids[index]))) {
      throw httpError(400, 'Exercise snapshots must match the selected exercise IDs.');
    }
    return insertOnce(c, dto.requestKey as string | undefined, {
      exerciseIds: ids, routineName: (dto.routineName as string | undefined)?.trim(), exercises: (exercises ?? []).map(e => instance(WorkoutExercise, e)),
      startedAt, status: 'active', pausedSeconds: 0, exerciseResults: [], sets: [], revision: 0,
      origin: dto.origin ?? 'standalone', timezone: dto.timezone ?? 'UTC',
      programVersion: dto.programVersion, dayIndex: dto.dayIndex, scheduledDate, creditPolicyVersion: 2,
    });
  }

  /** NotificationsService.addOnce + PushService.enqueue; failures are swallowed, as Render does. */
  async function notifyCompleted(c: C, workoutId: string) {
    const db = dbOf(c), userId = user(c), id = `workout:${workoutId}`;
    try {
      const saved = await db.fenced(c.var.user.userId, c.var.user.generation, [{ op: 'findOneAndUpdate', coll: 'notifications', returnDocument: 'after', upsert: true, filter: { userId },
        update: Notifications.upsert({ $setOnInsert: { userId, items: [] } }, 'findOneAndUpdate') },
      { op: 'updateOne', coll: 'notifications', filter: { userId, 'items.id': { $ne: id } },
        update: Notifications.update({ $push: { items: { icon: 'clipboard', title: 'Workout completed', subtitle: '', body: 'Your workout is saved. Review your progress in the app.', time: 'now', group: 'Today', unread: true, id, createdAt: new Date() } } }) }]);
      if (!saved.ok || !(saved.results[1] as { modifiedCount: number }).modifiedCount) return;
      const generation = await lifecycleGeneration(db, c.var.user.userId);
      if (!await db.collection('notifications').findOne({ userId, 'items.id': id }, { projection: { _id: 1 } })) return;
      const devices = await db.collection('push_devices').find({ userId }, { projection: { _id: 1, version: 1 } });
      if (!devices.length) return;
      const result = await db.fenced(c.var.user.userId, generation, devices.map(device => ({
        op: 'findOneAndUpdate' as const, coll: 'push_deliveries', upsert: true as const, filter: { notificationId: id, deviceId: device._id },
        update: PushDelivery.upsert({ $setOnInsert: { userId, generation, deviceId: device._id, deviceVersion: device.version, notificationId: id, status: 'pending', attempts: 0, runAt: new Date() } }, 'updateOne'),
      })));
      if (!result.ok) console.warn('push_enqueue_failed');
    } catch {
      console.warn('notification_failed');
    }
  }

  return dataRoutes('workout-writes', r => {
    r.post('/workouts', async c => ok(c, json(await create(c, validate(CreateWorkout, await readBody(c))))));

    r.post('/workouts/recorded', async c => {
      const dto = validate<Doc>(RecordedWorkout, await readBody(c));
      const performedAt = validTime(dto.performedAt as string, 'Activity time');
      const result = dto.result as Doc, exercise = dto.exercise as Doc;
      validateLoad(result);
      if (exercise.exerciseId !== result.exerciseId || result.setIndex !== 0 || result.status !== 'completed') throw httpError(400, 'The reviewed set must match this recording.');
      const seconds = Math.floor((result.clipDurationSeconds as number | undefined) ?? 0);
      return ok(c, json(await insertOnce(c, dto.requestKey as string, {
        exerciseIds: [exercise.exerciseId], exercises: [{ ...instance(WorkoutExercise, exercise), sets: 1 }], sets: [instance(SetResult, result)],
        exerciseResults: [stripUndefined({ exerciseId: result.exerciseId, reps: result.reps, loadKg: result.loadKg })],
        startedAt: performedAt, endedAt: performedAt, durationSeconds: seconds, status: 'completed', origin: 'recorded-set',
        timezone: dto.timezone, activityDate: activityDate(performedAt, dto.timezone as string), pausedSeconds: 0, revision: 1, creditPolicyVersion: 2,
      })));
    });

    r.post('/workouts/recorded/:id/apply', async c => {
      const dto = validate<Doc>(ApplyRecording, await readBody(c));
      const scheduledDate = dto.scheduledDate as string, timezone = dto.timezone as string, exercises = dto.exercises as Doc[];
      if (!validCalendarDate(scheduledDate) || calendarWeekday(scheduledDate) !== dto.dayIndex) throw httpError(400, 'The scheduled date must match the selected plan weekday.');
      const recording = await owned(c, c.req.param('id'));
      const recordingId = String(recording._id);
      if (recording.origin !== 'recorded-set' || recording.status !== 'completed') throw httpError(400, 'Choose a completed recorded set.');
      if (workoutCalendarDate({ origin: recording.origin, timezone: recording.timezone, activityDate: recording.activityDate, startedAt: (recording.startedAt as Date).toISOString() } as never, timezone) !== scheduledDate) {
        throw httpError(400, 'Apply this recording to its performed day.');
      }
      const exercise = exercises.find(item => item.exerciseId === dto.exerciseId);
      if (!exercise || new Set(exercises.map(item => item.exerciseId)).size !== exercises.length) throw httpError(400, 'Choose an exercise from the selected plan.');
      const legacy = (recording.exerciseResults as Doc[] | undefined)?.[0];
      const source = (recording.sets as Doc[] | undefined)?.find(set => set.status === 'completed') ??
        (legacy ? { exerciseId: legacy.exerciseId, reps: legacy.reps, loadKg: legacy.loadKg, status: 'completed', source: 'manual' } : undefined);
      const timed = /\d+\s*(?:s\b|sec|seconds|min)/i.test((exercise.prescription as string | undefined) ?? '');
      if (!source || (timed ? !(((source.durationSeconds as number | undefined) ?? 0) > 0) : !((source.reps as number) > 0))) {
        throw httpError(400, timed ? 'This planned set needs a recorded hold duration.' : 'A recording with zero reps does not complete a planned set.');
      }
      const db = dbOf(c);
      const claimed = await db.collection(COLL).findOne({ userId: user(c), appliedRecordingIds: recordingId });
      if (claimed) {
        if (claimed.programVersion === dto.programVersion && claimed.scheduledDate === scheduledDate &&
          (claimed.sets as Doc[]).some(set => set.sourceRecordingId === recordingId && set.exerciseId === dto.exerciseId)) return ok(c, json(claimed));
        throw conflict('This recording is already applied to a planned set.');
      }
      const day = await dayWorkouts(db, user(c), scheduledDate, timezone);
      const records = day.map(workout => ({ ...workout, _id: String(workout._id), startedAt: (workout.startedAt as Date).toISOString() })) as unknown as WorkoutRecord[];
      const reviewed = plannedDayResults(records, dto.programVersion as string, dto.dayIndex as number, scheduledDate, timezone);
      const setIndex = Array.from({ length: exercise.sets as number }, (_, index) => index).find(index => !reviewed.some(set => set.exerciseId === dto.exerciseId && set.setIndex === index));
      if (setIndex === undefined) throw conflict('All planned sets for this exercise are already reviewed.');
      const candidate = day.find(workout => workout.origin === 'planned' && workout.status === 'active' && workout.programVersion === dto.programVersion &&
        workout.dayIndex === dto.dayIndex && (workout.exercises as Doc[] | undefined)?.some(item => item.exerciseId === dto.exerciseId && (item.sets as number) > setIndex));
      const workout = candidate ? await owned(c, String(candidate._id)) : await create(c, {
        origin: 'planned', exercises, exerciseIds: exercises.map(item => item.exerciseId), programVersion: dto.programVersion, dayIndex: dto.dayIndex,
        scheduledDate, timezone, startedAt: new Date().toISOString(), requestKey: `recorded-plan:${await sha256Hex(`${dto.programVersion}:${scheduledDate}`)}`,
      });
      if ((workout.sets as Doc[] | undefined)?.some(set => set.exerciseId === dto.exerciseId && set.setIndex === setIndex)) throw conflict('This set changed. Reload the day before retrying.');
      const result = { ...source, setId: `${dto.exerciseId}:${setIndex}`, exerciseId: dto.exerciseId, setIndex, status: 'completed', sourceRecordingId: recordingId };
      try {
        return ok(c, json(await change(c, String(workout._id), (workout.revision as number | undefined) ?? 0, {
          sets: [...((workout.sets as Doc[] | undefined) ?? []), result], scheduledDate,
          appliedRecordingIds: [...new Set([...((workout.appliedRecordingIds as string[] | undefined) ?? []), recordingId])],
        })));
      } catch (error) {
        if (isDuplicate(error)) throw conflict('This recording was already applied. Reload the day before retrying.');
        throw error;
      }
    });

    r.patch('/workouts/:id/sets', async c => {
      const dto = validate<Doc>(SaveSet, await readBody(c));
      const id = c.req.param('id'), workout = await owned(c, id);
      if (workout.status !== 'active') throw httpError(400, 'This workout is already completed.');
      const incoming = dto.result as Doc;
      const exercise = (workout.exercises as Doc[] | undefined)?.find(item => item.exerciseId === incoming.exerciseId);
      validateLoad(incoming);
      if (incoming.barWeightKg !== undefined && (incoming.loadKg === undefined || (incoming.barWeightKg as number) > (incoming.loadKg as number))) throw httpError(400, 'Bar weight cannot exceed the total recorded load.');
      const sets = (workout.sets as Doc[] | undefined) ?? [];
      const existing = sets.find(item => item.setId === incoming.setId);
      const result: Doc = { ...instance(SetResult, incoming), ...(existing?.sourceRecordingId ? { sourceRecordingId: existing.sourceRecordingId } : {}) };
      if (result.setType === 'warmup' || result.status !== 'completed') delete result.rpe;
      if (!exercise || (result.setIndex as number) >= (exercise.sets as number) || result.setId !== `${result.exerciseId}:${result.setIndex}`) throw httpError(400, 'Set does not belong to this workout.');
      if (existing && await workoutHash(existing) === await workoutHash(result)) return ok(c, json(workout));
      if (((workout.revision as number | undefined) ?? 0) !== dto.expectedRevision) throw conflict(RELOAD);
      return ok(c, json(await change(c, id, dto.expectedRevision as number, { sets: [...sets.filter(item => item.setId !== result.setId), result] })));
    });

    r.patch('/workouts/:id/routine', async c => {
      const dto = validate<Doc>(UpdateRoutine, await readBody(c));
      const id = c.req.param('id'), workout = await owned(c, id);
      if (workout.status !== 'active') throw httpError(400, 'This workout is already completed.');
      const lastRoutineHash = await workoutHash(dto);
      const revision = (workout.revision as number | undefined) ?? 0;
      if (workout.revision === (dto.expectedRevision as number) + 1 && workout.lastRoutineHash === lastRoutineHash) return ok(c, json(workout));
      if (revision !== dto.expectedRevision) throw conflict(RELOAD);
      const original = (workout.exercises as Doc[] | undefined) ?? [], sets = (workout.sets as Doc[] | undefined) ?? [];
      const items = (dto.exercises as Doc[]).map(item => instance(UpdateRoutine.exercises.nested!, item));
      const ids = items.map(item => item.exerciseId);
      if (new Set(ids).size !== ids.length) throw httpError(400, 'Invalid workout exercise list.');
      const removed = original.filter(item => !ids.includes(item.exerciseId));
      if (removed.some(item => sets.some(set => set.exerciseId === item.exerciseId))) throw httpError(400, 'Exercises with saved sets cannot be removed.');
      const exercises = items.map(item => {
        const previous = original.find(row => row.exerciseId === item.exerciseId);
        if (!previous && (!(item.name as string | undefined)?.trim() || !item.sets || item.equipment === undefined)) throw httpError(400, 'New exercises need a name, equipment and set count.');
        const next = { ...previous, ...item, name: ((item.name ?? previous?.name ?? '') as string).trim(), equipment: item.equipment ?? previous?.equipment ?? '', sets: item.sets ?? previous?.sets ?? 1 };
        if (sets.some(set => set.exerciseId === item.exerciseId && (set.setIndex as number) >= (next.sets as number))) throw httpError(400, 'Cannot remove saved sets.');
        return next;
      });
      return ok(c, json(await change(c, id, dto.expectedRevision as number, {
        lastRoutineHash, exercises, exerciseIds: ids,
        ...(dto.routineName !== undefined ? { routineName: (dto.routineName as string).trim() } : {}),
      })));
    });

    r.patch('/workouts/:id/pause', async c => {
      const dto = validate<Doc>(PauseWorkout, await readBody(c));
      const id = c.req.param('id'), workout = await owned(c, id);
      if (workout.status !== 'active') throw httpError(400, 'Completed workouts cannot be paused');
      const occurredAt = validTime(dto.occurredAt as string, 'Pause time');
      const pausedAt = workout.pausedAt as Date | null | undefined;
      if (occurredAt < (workout.startedAt as Date) || (pausedAt && occurredAt < pausedAt)) throw httpError(400, 'Pause time must be within the active workout');
      if (dto.paused === Boolean(pausedAt)) return ok(c, json(workout));
      if (dto.expectedRevision !== undefined && dto.expectedRevision !== ((workout.revision as number | undefined) ?? 0)) throw conflict(RELOAD);
      const pausedSeconds = ((workout.pausedSeconds as number | undefined) ?? 0) + (!dto.paused && pausedAt ? Math.floor((occurredAt.getTime() - pausedAt.getTime()) / 1000) : 0);
      return ok(c, json(await change(c, id, (workout.revision as number | undefined) ?? 0, { pausedAt: dto.paused ? occurredAt : null, pausedSeconds })));
    });

    r.post('/workouts/:id/complete', async c => {
      const dto = validate<Doc>(CompleteWorkout, await readBody(c));
      const id = c.req.param('id'), workout = await owned(c, id);
      const completionHash = await workoutHash({ endedAt: dto.endedAt, exerciseResults: dto.exerciseResults });
      if (workout.status === 'completed') {
        if (dto.expectedRevision !== undefined && workout.completionHash && workout.completionHash !== completionHash) throw conflict('Workout was already completed with different data.');
        return ok(c, json(workout));
      }
      const endedAt = validTime(dto.endedAt as string, 'End time');
      const startedAt = workout.startedAt as Date, pausedAt = workout.pausedAt as Date | null | undefined;
      if (endedAt < startedAt || (pausedAt && endedAt < pausedAt)) throw httpError(400, 'End time must be within the workout');
      const revision = (workout.revision as number | undefined) ?? 0;
      if (dto.expectedRevision !== undefined && dto.expectedRevision !== revision) throw conflict(RELOAD);
      const exercises = (workout.exercises as Doc[] | undefined) ?? [], sets = (workout.sets as Doc[] | undefined) ?? [];
      if (exercises.length && exercises.some(exercise => Array.from({ length: exercise.sets as number }, (_, index) => `${exercise.exerciseId}:${index}`).some(key => !sets.some(set => set.setId === key)))) {
        throw httpError(400, 'Review or skip every planned set before finishing.');
      }
      const elapsed = Math.max(0, Math.floor((endedAt.getTime() - startedAt.getTime()) / 1000) - ((workout.pausedSeconds as number | undefined) ?? 0) -
        (pausedAt ? Math.floor((endedAt.getTime() - pausedAt.getTime()) / 1000) : 0));
      const results = sets.length
        ? exercises.map(exercise => {
          const done = sets.filter(set => set.exerciseId === exercise.exerciseId && set.status === 'completed');
          return { exerciseId: exercise.exerciseId, reps: done.reduce((sum, set) => sum + (set.reps as number), 0),
            ...(done.some(set => set.loadKg !== undefined) ? { loadKg: Math.max(...done.map(set => (set.loadKg as number | null) ?? 0)) } : {}) };
        })
        : dto.exerciseResults;
      try {
        const completed = await change(c, id, revision, {
          endedAt, durationSeconds: elapsed, exerciseResults: results, status: 'completed', completionHash,
          activityDate: activityDate(endedAt, workout.timezone as string | undefined), creditPolicyVersion: workout.creditPolicyVersion ?? 1,
        });
        await notifyCompleted(c, id);
        return ok(c, json(completed));
      } catch (error) {
        if (!(error instanceof Error && 'status' in error && (error as { status: number }).status === 409)) throw error;
        const replay = await owned(c, id);
        if (replay.status === 'completed' && replay.completionHash === completionHash) return ok(c, json(replay));
        throw error;
      }
    });

    r.post('/workouts/:id/cancel', async c => {
      const dto = validate<{ expectedRevision: number }>(CancelWorkout, await readBody(c));
      const workout = await owned(c, c.req.param('id'));
      if (workout.status !== 'active') throw httpError(400, 'Only an active workout can be cancelled.');
      if (((workout.revision as number | undefined) ?? 0) !== dto.expectedRevision) throw conflict(RELOAD);
      const result = await fencedWrite(c, dbOf(c), { op: 'deleteOne', coll: COLL, filter: { _id: workout._id, userId: user(c), status: 'active', ...revisionFilter(dto.expectedRevision) } }) as { deletedCount: number };
      if (!result.deletedCount) throw conflict('Workout changed. Reload before cancelling.');
      return ok(c, { cancelled: true });
    });
  }, deps);
}
