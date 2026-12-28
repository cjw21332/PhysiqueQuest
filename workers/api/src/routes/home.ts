// GET /api/home (key 'home'): everything the app loads when it opens, in one holder call. Render has no such route, so with
// the key off or the holder unavailable it answers 404 and the phone falls back to the single requests.
import { dataRoutes } from '../http/edge';
import { holderName, type Db, type HolderRpc } from '../db';
import type { Env } from '../env';

export function homeRoutes(deps: { db?: (env: Env) => Db } = {}) {
  return dataRoutes('home', r => {
    r.get('/home', async c => {
      const holder = c.env.MONGO_HOLDER.get(c.env.MONGO_HOLDER.idFromName(holderName(c.env))) as unknown as Required<HolderRpc>;
      const body = await holder.home(c.var.user.userId, c.req.query('timezone') ?? null, c.var.user.generation, c.req.query('version') ?? null);
      return c.body(body, 200, { 'content-type': 'application/json' });
    });
  }, deps);
}
