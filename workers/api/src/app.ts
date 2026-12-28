import { Hono } from 'hono';
import { isMoved, type Env } from './env';
import { proxyToOrigin } from './proxy';
import { getDb, type Db } from './db';
import { authRoutes } from './routes/auth';
import { profileRoutes } from './routes/profile';
import { settingsRoutes } from './routes/settings';
import { progressRoutes } from './routes/progress';
import { foodScanRoutes } from './routes/foodscan';
import { nutritionRoutes } from './routes/nutrition';
import { workoutRoutes } from './routes/workouts';
import { workoutWriteRoutes } from './routes/workout-writes';
import { syncRoutes } from './routes/sync';
import { coachDataRoutes } from './routes/coach-data';
import { coachPlanRoutes } from './routes/coach-plan';
import { leaderboardRoutes } from './routes/leaderboard';
import { activityRoutes } from './routes/activity';
import { analyticsRoutes } from './routes/analytics';
import { notificationRoutes } from './routes/notifications';
import { safetyRoutes } from './routes/safety';
import { homeRoutes } from './routes/home';
import { coachServiceRoutes } from './routes/coach-service';
import { corsAllowed } from './auth/http';

const app = new Hono<{ Bindings: Env }>();

// Same CORS as Render's app.enableCors: the app's WebView drops responses without it.
// Allowed preflights are answered here so a sleeping Render never delays sign-in.
app.use('*', async (c, next) => {
  const origin = c.req.header('origin');
  if (!origin || !corsAllowed(c.env, origin)) return next();
  if (c.req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: {
      'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Credentials': 'true',
      'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-Request-ID,X-App-Version',
      Vary: 'Origin' } });
  }
  await next();
  if (c.res.headers.has('access-control-allow-origin')) return; // passed through: Render already set them
  c.res = new Response(c.res.body, c.res);
  c.res.headers.set('Access-Control-Allow-Origin', origin);
  c.res.headers.set('Access-Control-Allow-Credentials', 'true');
  c.res.headers.set('Access-Control-Expose-Headers', 'X-Request-ID,Retry-After');
  c.res.headers.append('Vary', 'Origin');
});

app.get('/health', c => c.json({ status: 'ok' }));

/** HealthController.ready (route key 'ready'): SessionBoundary waits on this with an 8 s timeout when the app starts. */
export function readyRoute(deps: { db?: (env: Env) => Db } = {}) {
  return new Hono<{ Bindings: Env }>().get('/ready', async c => {
    if (!isMoved(c.env, 'ready')) return proxyToOrigin(c.req.raw, c.env);
    try {
      // find, not countDocuments: holders keep running their previous code for minutes after a deploy, and an
      // operation they don't know yet would fail. Accounts being deleted are rare, so reading only _id is cheap.
      const lifecycleRejections = (await (deps.db ?? getDb)(c.env).collection('account_lifecycle').find({ status: 'deleting', generation: { $gt: 0 } }, { projection: { _id: 1 } })).length;
      return c.json({ status: 'ready', lifecycleRejections });
    } catch (error) {
      // The holder can't answer (e.g. the Durable Objects free-tier allowance ran out): Render's own /ready answers instead.
      console.error('ready failed', error instanceof Error ? `${error.name}: ${error.message}` : 'unknown');
      return proxyToOrigin(c.req.raw, c.env);
    }
  });
}
app.route('/', readyRoute());
// The standalone coach service at the web's proxy path (key coach-service); registered before the /api data groups.
app.route('/', coachServiceRoutes());

// Session routes (answered here only when MOVED_ROUTES includes auth-session).
app.route('/', authRoutes());
// Data routes (answered here only when MOVED_ROUTES includes their key; the Phase 2 plan switches them on one by one).
app.route('/', profileRoutes());
app.route('/', settingsRoutes());
app.route('/', progressRoutes());
app.route('/', nutritionRoutes());
app.route('/', foodScanRoutes());
app.route('/', workoutRoutes());
app.route('/', workoutWriteRoutes());
app.route('/', syncRoutes());
app.route('/', coachDataRoutes());
app.route('/', coachPlanRoutes());
app.route('/', leaderboardRoutes());
app.route('/', activityRoutes());
app.route('/', notificationRoutes());
app.route('/', safetyRoutes());
app.route('/', analyticsRoutes());
app.route('/', homeRoutes());

// Everything not answered above goes to Render unchanged.
app.all('*', c => proxyToOrigin(c.req.raw, c.env));

export default app;
