// Port of backend leaderboard/leaderboard.controller.ts GET /leaderboard (key 'leaderboard'). The scoring, the weekly
// ranker pass and the snapshot writes run inside the holder (MongoHolder.leaderboard): on the Free plan a Worker
// request gets 10 ms of CPU and the holder has its own budget. /leaderboard/strength and /photos stay on Render.
import { EJSON } from 'bson';
import { dataRoutes, ok } from '../http/edge';
import { httpError } from '../auth/http';
import { holderName, type Db, type HolderRpc } from '../db';
import type { Env } from '../env';
import { PERIODS, type Board, type LeaderboardPeriod } from '../leaderboard/service';

type BoardFn = (userId: string, period: LeaderboardPeriod, capture: boolean) => Promise<Board>;

const holderBoard = (env: Env): BoardFn => async (userId, period, capture) => {
  const holder = env.MONGO_HOLDER.get(env.MONGO_HOLDER.idFromName(holderName(env))) as unknown as Required<HolderRpc>;
  return EJSON.parse(await holder.leaderboard(userId, period, capture), { relaxed: true }) as Board;
};

export function leaderboardRoutes(deps: { db?: (env: Env) => Db; board?: (env: Env) => BoardFn } = {}) {
  const board = deps.board ?? holderBoard;
  return dataRoutes('leaderboard', r => {
    r.get('/leaderboard', async c => {
      // @Query('period') period = 'week': the default covers a missing param only, so `?period=` is still a 400.
      const period = c.req.query('period') ?? 'week';
      if (!PERIODS.includes(period as LeaderboardPeriod)) throw httpError(400, 'Period must be week, month, or all');
      return ok(c, await board(c.env)(c.var.user.userId, period as LeaderboardPeriod, true));
    });
  }, deps);
}
