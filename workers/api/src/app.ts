import { Hono } from 'hono';
import type { Env } from './env';
import { proxyToOrigin } from './proxy';
import { authRoutes } from './routes/auth';

const app = new Hono<{ Bindings: Env }>();

app.get('/health', c => c.json({ status: 'ok' }));

// Session routes (answered here only when MOVED_ROUTES includes auth-session).
app.route('/', authRoutes());

// Everything not answered above goes to Render unchanged.
app.all('*', c => proxyToOrigin(c.req.raw, c.env));

export default app;
