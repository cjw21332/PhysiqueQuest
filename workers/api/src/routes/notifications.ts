// Port of backend notifications/notifications.controller.ts (key 'notifications'). Creating reminders and sending pushes stay
// with Render's timers; these are the reads and taps the app waits for.
import { ObjectId } from 'bson';
import type { Context } from 'hono';
import { dataRoutes, fencedWrite, ok, readBody, type DataEnv } from '../http/edge';
import { validate } from '../http/validate';
import { httpError } from '../auth/http';
import { ClearNotifications, NotificationRead, Reminder } from '../schemas/notifications';
import { defineModel } from '../model';
import { getDb, type Db, type Doc } from '../db';
import type { Env } from '../env';

const COLL = 'notifications';
const Notifications = defineModel({ defaults: { items: () => [], reminder: () => null }, subdocDefaults: { subtitle: '', unread: true }, subdocPath: 'items' });

/** GET /notifications' body (also part of GET /home). Render upserts on every read; reading first gives the same answer
 * without a transaction for everyone who has a document. */
export async function readNotifications(db: Db, userId: string, generation: number) {
  const filter = { userId: new ObjectId(userId) };
  let doc = await db.collection(COLL).findOne(filter);
  if (!doc) {
    const result = await db.fenced(userId, generation, [{ op: 'findOneAndUpdate', coll: COLL, returnDocument: 'after', upsert: true, filter, update: Notifications.upsert({}, 'findOneAndUpdate') }]);
    if (!result.ok) throw httpError(403, 'Account data is unavailable.');
    doc = result.results[0] as Doc;
  }
  return Notifications.toJSON(doc, { hydrated: true });
}

export function notificationRoutes(deps: { db?: (env: Env) => Db } = {}) {
  type C = Context<DataEnv>;
  const dbOf = (env: Env) => (deps.db ?? getDb)(env);
  const write = async (c: C, update: Doc, extra: { upsert?: true; filter?: Doc; missing?: () => Error } = {}) => {
    const doc = await fencedWrite(c, dbOf(c.env), {
      op: 'findOneAndUpdate', coll: COLL, returnDocument: 'after', filter: { userId: new ObjectId(c.var.user.userId), ...extra.filter }, update,
      ...(extra.upsert ? { upsert: true as const } : {}), ...(extra.missing ? { require: true as const } : {}),
    }, extra.missing) as Doc | null;
    // Nest sends an empty body for a null result (clearing when nothing was ever stored).
    return doc ? ok(c, Notifications.toJSON(doc, { hydrated: true })) : c.body(null, c.req.method === 'POST' ? 201 : 200);
  };

  return dataRoutes('notifications', r => {
    r.get('/notifications', async c => ok(c, await readNotifications(dbOf(c.env), c.var.user.userId, c.var.user.generation)));
    r.put('/notifications/reminder', async c => {
      const reminder = validate<{ timezone: string }>(Reminder, await readBody(c));
      try { new Intl.DateTimeFormat('en', { timeZone: reminder.timezone }); } catch { throw httpError(400, 'Choose a valid timezone'); }
      return write(c, Notifications.upsert({ $set: { reminder: { ...reminder, generation: c.var.user.generation } } }, 'findOneAndUpdate'), { upsert: true });
    });
    r.patch('/notifications/:id/read', async c => {
      const { unread } = validate<{ unread: boolean }>(NotificationRead, await readBody(c));
      return write(c, Notifications.update({ $set: { 'items.$.unread': unread } }), { filter: { 'items.id': c.req.param('id') }, missing: () => httpError(404, 'Notification not found') });
    });
    r.post('/notifications/read-all', async c => {
      const db = dbOf(c.env), userId = new ObjectId(c.var.user.userId);
      if (!await db.collection(COLL).findOne({ userId }, { projection: { _id: 1 } })) return write(c, Notifications.upsert({}, 'findOneAndUpdate'), { upsert: true });
      return write(c, Notifications.update({ $set: { 'items.$[].unread': false } }));
    });
    r.post('/notifications/clear', async c => {
      const { ids } = validate<{ ids: string[] }>(ClearNotifications, await readBody(c));
      return write(c, Notifications.update({ $pull: { items: { id: { $in: ids } } } }));
    });
  }, deps);
}
