// Worker entry: the HTTP app, the Monday Cron Trigger, and the Durable Object class wrangler binds as MONGO_HOLDER.
import app from './app';
import { weeklyRankerPass } from './cron';
import type { Env } from './env';

export default {
  fetch: app.fetch,
  scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext) { ctx.waitUntil(weeklyRankerPass(env)); },
};
export { MongoHolder } from './holder';
export { FoodScanner } from './foodscan/scanner';
