// Port of backend analytics/analytics.controller.ts (key 'analytics'). The queries are the backend's own (backend-analytics).
import { ObjectId } from 'bson';
import { analyticsQueries } from 'backend-analytics';
import { dataRoutes, ok } from '../http/edge';
import { HttpError, httpError } from '../auth/http';
import { getDb, type Db } from '../db';
import type { Env } from '../env';

export function analyticsRoutes(deps: { db?: (env: Env) => Db } = {}) {
  return dataRoutes('analytics', r => {
    for (const kind of ['strength', 'training', 'nutrition'] as const) r.get(`/analytics/${kind}`, async c => {
      const db = (deps.db ?? getDb)(c.env), owner = new ObjectId(c.var.user.userId);
      const queries = analyticsQueries({
        workouts: async <T>(pipeline: Record<string, unknown>[]) => await db.collection('workout_sessions').aggregate(pipeline) as T[],
        nutrition: async <T>(pipeline: Record<string, unknown>[]) => await db.collection('nutrition').aggregate(pipeline) as T[],
        muscles: async ids => {
          if (!ids.length) return new Map();
          const [catalog, personal] = await Promise.all([
            db.collection('exercisedb_catalog').find({ exerciseId: { $in: ids } }, { projection: { _id: 0, exerciseId: 1, targetMuscles: 1 } }),
            db.collection('personal_exercises').find({ userId: owner, exerciseId: { $in: ids } }, { projection: { _id: 0, exerciseId: 1, targetMuscle: 1 } }),
          ]);
          return new Map([...catalog.map(row => [row.exerciseId, row.targetMuscles ?? []] as [string, string[]]), ...personal.map(row => [row.exerciseId, [row.targetMuscle]] as [string, string[]])]);
        },
      }, owner);
      try { return ok(c, await queries[kind](c.req.query('range'), c.req.query('timezone'))); }
      catch (error) {
        // An unknown range or time zone: the backend's BadRequestException.
        if (!(error instanceof HttpError) && typeof (error as { getStatus?: unknown }).getStatus === 'function') throw httpError((error as { getStatus(): number }).getStatus(), (error as Error).message);
        throw error;
      }
    });
  }, deps);
}
