import { Hono } from 'hono';
import type { Env } from './env';
import { proxyToOrigin } from './proxy';
import { authRoutes } from './routes/auth';
import { profileRoutes } from './routes/profile';
import { settingsRoutes } from './routes/settings';
import { progressRoutes } from './routes/progress';
import { nutritionRoutes } from './routes/nutrition';
import { workoutRoutes } from './routes/workouts';
import { syncRoutes } from './routes/sync';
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

// Session routes (answered here only when MOVED_ROUTES includes auth-session).
app.route('/', authRoutes());
// Data routes (answered here only when MOVED_ROUTES includes their key; the Phase 2 plan switches them on one by one).
app.route('/', profileRoutes());
app.route('/', settingsRoutes());
app.route('/', progressRoutes());
app.route('/', nutritionRoutes());
app.route('/', workoutRoutes());
app.route('/', syncRoutes());

// Everything not answered above goes to Render unchanged.
app.all('*', c => proxyToOrigin(c.req.raw, c.env));

export default app;
