// The Monday Cron Trigger (wrangler.toml [triggers]): the weekly ranker pass, run in the holder so the first person to
// open the app after Monday 00:00 UTC doesn't wait for it. A Free-plan cron run gets 10 ms of CPU; this is one holder call.
import { isMoved, type Env } from './env';
import { holderName, type HolderRpc } from './db';

export async function weeklyRankerPass(env: Env): Promise<void> {
  // Until the leaderboard is moved, Render runs the pass on its first request of the week, as it always has.
  if (!isMoved(env, 'leaderboard')) return;
  const holder = env.MONGO_HOLDER.get(env.MONGO_HOLDER.idFromName(holderName(env))) as unknown as Required<HolderRpc>;
  await holder.rankerPass();
}
