// Port of backend progress/progress.controller.ts + progress.service.ts (port map §2.5). Collection `progress_entries`.
import { ObjectId } from 'bson';
import { dataRoutes, fencedWrite, ok, readBody } from '../http/edge';
import { parseIntPipe, validate } from '../http/validate';
import { CreateProgress } from '../schemas/stage2a';
import { defineModel } from '../model';
import { httpError } from '../auth/http';
import { getDb, type Db, type Doc } from '../db';
import type { Env } from '../env';

const COLL = 'progress_entries';
const Entry = defineModel({ defaults: {} });
export const METRICS = ['weight', 'chest', 'waist', 'arms', 'benchPress'];
type Dto = { metric: string; value: number; unit: string; measuredAt: string };

/** GET /progress' body after its parameter checks (also part of GET /home). */
export async function listProgress(db: Db, userId: string, metric: string, limit: number, skip: number) {
  const filter: Doc = { userId: new ObjectId(userId), ...(metric ? { metric } : {}) };
  const rows = await db.collection(COLL).find(filter, { sort: { measuredAt: -1, _id: -1 }, skip, limit: Math.min(Math.max(limit, 1), 365) });
  return rows.map(row => Entry.toJSON(row, { hydrated: true }));
}

const NEWEST = { sort: { measuredAt: -1, _id: -1 } } as const;
/** Every measurement, as GET /home reads them. */
export const ALL_PROGRESS = { filter: { metric: { $in: METRICS } }, ...NEWEST };
/** listProgress(metric, 365, 0) for every metric, from one read. */
export async function listAllProgress(db: Db, userId: string) {
  const rows = await db.collection(COLL).find({ userId: new ObjectId(userId), ...ALL_PROGRESS.filter }, NEWEST);
  return Object.fromEntries(METRICS.map(metric => [metric, rows.filter(row => row.metric === metric).slice(0, 365).map(row => Entry.toJSON(row, { hydrated: true }))]));
}

export function progressRoutes(deps: { db?: (env: Env) => Db } = {}) {
  const dbOf = (env: Env) => (deps.db ?? getDb)(env);
  return dataRoutes('progress', r => {
    r.post('/progress', async c => {
      const dto = validate<Dto>(CreateProgress, await readBody(c));
      if (!Number.isFinite(dto.value) || dto.value < 0.1 || dto.value > 1000) throw httpError(400, 'Measurement value is outside the allowed range');
      const allowed = ['chest', 'waist', 'arms'].includes(dto.metric) ? ['cm', 'in'] : ['kg', 'lb'];
      if (!allowed.includes(dto.unit)) throw httpError(400, 'Unit is not valid for this metric');
      const measuredAt = new Date(dto.measuredAt);
      if (!Number.isFinite(measuredAt.getTime())) throw httpError(400, 'Measurement date is invalid');
      if (measuredAt.getTime() > Date.now() + 60_000) throw httpError(400, 'Measurement date cannot be in the future');
      const doc = Entry.newDoc({ userId: new ObjectId(c.var.user.userId), metric: dto.metric, value: dto.value, unit: dto.unit, measuredAt });
      await fencedWrite(c, dbOf(c.env), { op: 'insertOne', coll: COLL, doc });
      return ok(c, Entry.toJSON(doc, { hydrated: true }));
    });

    r.get('/progress', async c => {
      const metric = c.req.query('metric') ?? '';
      const limit = parseIntPipe(c.req.query('limit'), 90);
      const skip = parseIntPipe(c.req.query('skip'), 0);
      if (metric && !METRICS.includes(metric)) throw httpError(400, 'Invalid measurement metric');
      if (!Number.isSafeInteger(skip) || skip < 0) throw httpError(400, 'Invalid measurement offset');
      return ok(c, await listProgress(dbOf(c.env), c.var.user.userId, metric, limit, skip));
    });

    r.delete('/progress/:id', async c => {
      const id = c.req.param('id');
      if (!ObjectId.isValid(id)) throw httpError(404, 'Measurement not found');
      const deleted = await fencedWrite(c, dbOf(c.env), { op: 'findOneAndDelete', coll: COLL, filter: { _id: new ObjectId(id), userId: new ObjectId(c.var.user.userId) } }) as Doc | null;
      if (!deleted) throw httpError(404, 'Measurement not found');
      return ok(c, Entry.toJSON(deleted, { hydrated: true }));
    });
  }, deps);
}
