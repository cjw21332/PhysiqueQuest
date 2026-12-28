// Port of backend settings/settings.controller.ts + settings.service.ts (port map §2.2). Collection `settings`.
import { ObjectId } from 'bson';
import { dataRoutes, fencedWrite, ok, readBody } from '../http/edge';
import { validate } from '../http/validate';
import { UpdateSettings } from '../schemas/stage2a';
import { defineModel } from '../model';
import { getDb, type Db, type Doc } from '../db';
import type { Env } from '../env';

const COLL = 'settings';
const Settings = defineModel({ defaults: { values: () => ({}) } });

/** GET /settings' body (also part of GET /home). */
export async function readSettings(db: Db, userId: string) {
  const doc = await db.collection(COLL).findOne({ userId: new ObjectId(userId) });
  return doc ? Settings.toJSON(doc, { hydrated: true }) : { values: {} };
}

export function settingsRoutes(deps: { db?: (env: Env) => Db } = {}) {
  const dbOf = (env: Env) => (deps.db ?? getDb)(env);
  return dataRoutes('settings', r => {
    r.get('/settings', async c => ok(c, await readSettings(dbOf(c.env), c.var.user.userId)));

    r.put('/settings', async c => {
      const dto = validate<{ values?: Record<string, unknown> }>(UpdateSettings, await readBody(c));
      // Render reads Object.entries(dto.values) without a check: a missing values object is a TypeError → 500.
      if (!dto.values) throw new TypeError('Cannot convert undefined or null to object');
      const set = Object.fromEntries(Object.entries(dto.values).filter(([, v]) => v !== undefined).map(([k, v]) => [`values.${k}`, v]));
      const updated = await fencedWrite(c, dbOf(c.env), {
        op: 'findOneAndUpdate', coll: COLL, returnDocument: 'after', upsert: true,
        filter: { userId: new ObjectId(c.var.user.userId) },
        update: Settings.upsert({ $set: set }, 'findOneAndUpdate'),
      }) as Doc;
      return ok(c, Settings.toJSON(updated, { hydrated: true }));
    });
  }, deps);
}
