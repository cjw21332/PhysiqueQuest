// Port of backend safety/safety.controller.ts (key 'safety'), so recording an alarm never waits for Render to wake.
// It records only: the phone texts the contact itself. Render's ALERT_DELIVERY provider has never been configured; if it
// ever is, take 'safety' out of MOVED_ROUTES or port alert-delivery.provider.ts first.
import { ObjectId } from 'bson';
import { dataRoutes, fencedWrite, ok, readBody } from '../http/edge';
import { validate } from '../http/validate';
import { httpError } from '../auth/http';
import { CreateAlert } from '../schemas/safety';
import { defineModel } from '../model';
import { getDb, type Db, type Doc } from '../db';
import type { Env } from '../env';

const COLL = 'safety_alert_events';
const AlertEvent = defineModel({ defaults: { flagged: () => false } });
type Alert = { idempotencyKey: string; eventType: string; exerciseId?: string; workoutSessionId?: string; phoneText?: 'sent' | 'failed' | 'unknown'; location?: { capturedAt: string } & Doc };

export function safetyRoutes(deps: { db?: (env: Env) => Db } = {}) {
  const dbOf = (env: Env) => (deps.db ?? getDb)(env);
  return dataRoutes('safety', r => {
    r.post('/safety/alerts', async c => {
      const dto = validate<Alert>(CreateAlert, await readBody(c));
      const db = dbOf(c.env), userId = new ObjectId(c.var.user.userId);
      const stored = () => db.collection(COLL).findOne({ userId, idempotencyKey: dto.idempotencyKey });
      const existing = await stored();
      if (existing) return ok(c, AlertEvent.toJSON(existing, { hydrated: true }));
      // An alarm is worth recording even when its workout can't be found, so an unknown workout only loses the link.
      const workoutSessionId = dto.workoutSessionId ? new ObjectId(dto.workoutSessionId) : undefined;
      const linked = workoutSessionId && await db.collection('workout_sessions').findOne({ _id: workoutSessionId, userId }, { projection: { _id: 1 } });
      const outcome = dto.eventType === 'cancelled' ? { status: 'cancelled' }
        // "delivered" means the phone network accepted the text; nobody can tell from it that the text was read.
        : dto.phoneText === 'sent' ? { status: 'delivered', providerReference: 'phone-sms' }
        : dto.phoneText ? { status: 'failed', errorCode: dto.phoneText === 'failed' ? 'PHONE_TEXT_FAILED' : 'PHONE_TEXT_UNCONFIRMED' }
        : { status: 'failed', errorCode: 'PROVIDER_NOT_CONFIGURED' };
      const doc = AlertEvent.newDoc({
        userId, idempotencyKey: dto.idempotencyKey, eventType: dto.eventType, ...outcome, occurredAt: new Date(),
        ...(dto.location ? { location: { ...dto.location, capturedAt: new Date(dto.location.capturedAt) } } : {}),
        ...(linked ? { workoutSessionId } : {}), ...(dto.exerciseId ? { exerciseId: dto.exerciseId } : {}),
      });
      try { await fencedWrite(c, db, { op: 'insertOne', coll: COLL, doc }); }
      catch (error) {
        const raced = String((error as Error)?.message).includes('E11000') && await stored();
        if (!raced) throw error;
        return ok(c, AlertEvent.toJSON(raced, { hydrated: true }));
      }
      return ok(c, AlertEvent.toJSON(doc, { hydrated: true }));
    });

    r.post('/safety/alerts/:id/resolve', async c => {
      const id = c.req.param('id'), notFound = () => httpError(404, 'Alert not found');
      if (!ObjectId.isValid(id)) throw notFound();
      const db = dbOf(c.env), filter = { _id: new ObjectId(id), userId: new ObjectId(c.var.user.userId) };
      const event = await db.collection(COLL).findOne(filter);
      if (!event) throw notFound();
      if (event.eventType !== 'inactivity') throw httpError(400, 'Only inactivity alerts can be resolved');
      if (event.resolvedAt) return ok(c, AlertEvent.toJSON(event, { hydrated: true }));
      const saved = await fencedWrite(c, db, { op: 'findOneAndUpdate', coll: COLL, filter, returnDocument: 'after', require: true, update: AlertEvent.update({ $set: { resolvedAt: new Date(), flagged: true } }) }, notFound) as Doc;
      return ok(c, AlertEvent.toJSON(saved, { hydrated: true }));
    });
  }, deps);
}
