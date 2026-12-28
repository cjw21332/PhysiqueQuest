// Port of backend coach/coach.controller.ts status + programs + personal-exercises routes
// (saved-programs.service.ts, personal-exercises.service.ts). Collections `saved_programs`, `personal_exercises`.
// equipment-check and /coach/plan* are not registered here, so they pass through to Render.
import { ObjectId } from 'bson';
import { dataRoutes, fencedWrite, ok, readBody } from '../http/edge';
import { httpError } from '../auth/http';
import { defineModel } from '../model';
import { getDb, type Db, type Doc } from '../db';
import type { Env } from '../env';
import { MAX_PERSONAL_EXERCISES, MAX_SAVED_PROGRAMS, personalExerciseSchema, savedProgramSchema } from '../schemas/coach';

const PROGRAMS = 'saved_programs', EXERCISES = 'personal_exercises';
const Timestamped = defineModel({ defaults: {} }); // timestamps: true, no defaults

/** Order and size of the two lists; GET /home reads them with these too. */
export const PROGRAM_LIST = { sort: { updatedAt: -1 }, limit: MAX_SAVED_PROGRAMS } as const, EXERCISE_LIST = { sort: { createdAt: 1 }, limit: MAX_PERSONAL_EXERCISES } as const;

const owner = (id: string) => new ObjectId(id);

/** GET /coach/programs' body (also part of GET /home). */
export async function listPrograms(db: Db, userId: string) {
  const rows = await db.collection(PROGRAMS).find({ userId: owner(userId) }, PROGRAM_LIST);
  return { items: rows.map(row => ({ ...(row.program as Doc), updatedAt: row.updatedAt instanceof Date ? row.updatedAt.toISOString() : undefined })) };
}

/** GET /coach/personal-exercises' body (also part of GET /home). */
export async function listPersonalExercises(db: Db, userId: string) {
  const rows = await db.collection(EXERCISES).find({ userId: owner(userId) }, EXERCISE_LIST);
  return { items: rows.map(row => ({ _id: row.exerciseId, name: row.name, targetMuscle: row.targetMuscle, equipment: row.equipment, pose: 'missing' })) };
}

export function coachDataRoutes(deps: { db?: (env: Env) => Db } = {}) {
  const dbOf = (env: Env) => (deps.db ?? getDb)(env);
  return dataRoutes('coach-data', r => {
    r.get('/coach/status', c => ok(c, { status: 'ready', source: 'ExerciseDB V1', media: 'GIF', attribution: 'ExerciseDB by AscendAPI — https://oss.exercisedb.dev' }));

    r.get('/coach/programs', async c => ok(c, await listPrograms(dbOf(c.env), c.var.user.userId)));

    r.put('/coach/programs/:id', async c => {
      const programId = c.req.param('id'), userId = c.var.user.userId, db = dbOf(c.env);
      const parsed = savedProgramSchema.safeParse(await readBody(c));
      if (!parsed.success || parsed.data.id !== programId) throw httpError(400, 'Check the program name, days and exercises, then try again.');
      // Cap check outside the fence, as Render does (exists + countDocuments before withActiveWrite).
      const exists = await db.collection(PROGRAMS).findOne({ userId: owner(userId), programId }, { projection: { _id: 1 } });
      if (!exists && await db.collection(PROGRAMS).countDocuments({ userId: owner(userId) }) >= MAX_SAVED_PROGRAMS) throw httpError(409, `You can keep up to ${MAX_SAVED_PROGRAMS} programs. Delete one to save another.`);
      await fencedWrite(c, db, {
        op: 'findOneAndUpdate', coll: PROGRAMS, upsert: true, returnDocument: 'after', filter: { userId: owner(userId), programId },
        update: Timestamped.upsert({ $set: { program: parsed.data }, $setOnInsert: { userId: owner(userId), programId } }, 'findOneAndUpdate'),
      });
      return ok(c, await listPrograms(db, userId));
    });

    r.delete('/coach/programs/:id', async c => {
      const db = dbOf(c.env), userId = c.var.user.userId;
      await fencedWrite(c, db, { op: 'deleteOne', coll: PROGRAMS, filter: { userId: owner(userId), programId: c.req.param('id') } });
      return ok(c, await listPrograms(db, userId));
    });

    r.get('/coach/personal-exercises', async c => ok(c, await listPersonalExercises(dbOf(c.env), c.var.user.userId)));

    r.put('/coach/personal-exercises/:id', async c => {
      const exerciseId = c.req.param('id'), userId = c.var.user.userId, db = dbOf(c.env);
      const parsed = personalExerciseSchema.safeParse(await readBody(c));
      if (!parsed.success || parsed.data._id !== exerciseId) throw httpError(400, 'Check the exercise name, muscle and equipment, then try again.');
      const exists = await db.collection(EXERCISES).findOne({ userId: owner(userId), exerciseId }, { projection: { _id: 1 } });
      if (!exists && await db.collection(EXERCISES).countDocuments({ userId: owner(userId) }) >= MAX_PERSONAL_EXERCISES) throw httpError(409, `You can keep up to ${MAX_PERSONAL_EXERCISES} exercises. Delete one to add another.`);
      const { name, targetMuscle, equipment } = parsed.data;
      await fencedWrite(c, db, {
        op: 'findOneAndUpdate', coll: EXERCISES, upsert: true, returnDocument: 'after', filter: { userId: owner(userId), exerciseId },
        update: Timestamped.upsert({ $set: { name, targetMuscle, equipment }, $setOnInsert: { userId: owner(userId), exerciseId } }, 'findOneAndUpdate'),
      });
      return ok(c, { saved: true });
    });

    r.delete('/coach/personal-exercises/:id', async c => {
      await fencedWrite(c, dbOf(c.env), { op: 'deleteOne', coll: EXERCISES, filter: { userId: owner(c.var.user.userId), exerciseId: c.req.param('id') } });
      return ok(c, { removed: true });
    });
  }, deps);
}
