// Port of backend activity/activity.controller.ts GET /activity/state (key 'activity'). The work runs inside the holder
// (MongoHolder.activityState) because it does not fit a Free-plan Worker request's 10 ms of CPU.
// PUT /activity/state is not registered, so it passes through to Render (owner decision, Stage 2c (a)).
import { EJSON } from 'bson';
import { dataRoutes, ok } from '../http/edge';
import { holderName, type Db, type HolderRpc } from '../db';
import type { Env } from '../env';

type StateFn = (userId: string, timezone: string | undefined, generation: number) => Promise<unknown>;

const holderState = (env: Env): StateFn => async (userId, timezone, generation) => {
  const holder = env.MONGO_HOLDER.get(env.MONGO_HOLDER.idFromName(holderName(env))) as unknown as Required<HolderRpc>;
  return EJSON.parse(await holder.activityState(userId, timezone ?? null, generation), { relaxed: true });
};

export function activityRoutes(deps: { db?: (env: Env) => Db; state?: (env: Env) => StateFn } = {}) {
  const state = deps.state ?? holderState;
  return dataRoutes('activity', r => {
    // @Query('timezone') timezone?: string — passed as sent ('' included); the service resolves an invalid one to UTC.
    r.get('/activity/state', async c => ok(c, await state(c.env)(c.var.user.userId, c.req.query('timezone'), c.var.user.generation)));
  }, deps);
}
