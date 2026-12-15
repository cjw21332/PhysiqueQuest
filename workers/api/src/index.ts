import { Hono } from 'hono';
import type { Env } from './env';
import { proxyToOrigin } from './proxy';

const app = new Hono<{ Bindings: Env }>();

app.get('/health', c => c.json({ status: 'ok' }));

// Everything not answered above goes to Render unchanged.
app.all('*', c => proxyToOrigin(c.req.raw, c.env));

export default app;
