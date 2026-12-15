export type Env = {
  /** NestJS service on Render that answers every route not yet moved here. */
  ORIGIN_URL: string;
  /** Comma-separated route keys the Worker answers itself (e.g. "auth-session"); empty = pass everything through. */
  MOVED_ROUTES: string;
  JWT_SECRET: string;
  GOOGLE_WEB_CLIENT_ID: string;
  MONGODB_URI?: string;
  MONGO_HOLDER: DurableObjectNamespace;
};

export const isMoved = (env: Env, key: string) => env.MOVED_ROUTES.split(',').map(s => s.trim()).includes(key);
