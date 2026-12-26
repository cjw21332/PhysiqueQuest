export type Env = {
  /** NestJS service on Render that answers every route not yet moved here. */
  ORIGIN_URL: string;
  /** Standalone coach service on Render behind /api/coach-service/* (default physiquequest-coach.onrender.com). */
  COACH_ORIGIN_URL?: string;
  /** Origin Render already trusts, sent in place of this Worker's own origin when the web app is served from here. */
  WEB_ORIGIN_ALIAS?: string;
  /** Comma-separated route keys the Worker answers itself (e.g. "auth-session"); empty = pass everything through. */
  MOVED_ROUTES: string;
  JWT_SECRET: string;
  GOOGLE_WEB_CLIENT_ID: string;
  MONGODB_URI?: string;
  MONGO_HOLDER: DurableObjectNamespace;
  FOOD_SCANNER?: DurableObjectNamespace;
  /** Worker secrets for the food scanner; while either is unset, scans pass through to Render. */
  OPENAI_API_KEY?: string;
  USDA_API_KEY?: string;
  OPENAI_MODEL?: string;
  // Copied from the Render service so session cookies and origin checks behave the same (backend/src/auth/session-cookie.ts).
  NODE_ENV?: string;
  CORS_ALLOWED_ORIGINS?: string;
  FRONTEND_URL?: string;
  COOKIE_SECURE?: string;
  COOKIE_SAMESITE?: string;
  COOKIE_DOMAIN?: string;
  REFRESH_TOKEN_RECORD_BUFFER_DAYS?: string;
  LEGACY_AUTH_ENABLED?: string;
  EDGE_PROXY_SECRET?: string;
  MONGO_POOL_SIZE?: string;
  MONGO_SHARDS?: string;
  /** Holder closes its MongoDB client after this many ms with nothing running (default 30000), so it can hibernate. */
  MONGO_IDLE_MS?: string;
  MIN_APP_VERSION?: string;
  /** AiRateLimitGuard limits (backend defaults 30 / 500); keep equal to the Render dashboard values. */
  AI_RATE_LIMIT_PER_USER_HOUR?: string;
  AI_RATE_LIMIT_GLOBAL_DAY?: string;
  REQUIRE_APP_VERSION?: string;
  AUDIT_LOG_HOT_DAYS?: string;
  AUDIT_LOG_RETENTION_MONTHS?: string;
  EMAIL_VERIFICATION_ENFORCED?: string;
  /** Render's key for profile health fields (Worker secret; unset = health fields can't be read or written here). */
  HEALTH_DATA_ENCRYPTION_KEY?: string;
};

export const isMoved = (env: Env, key: string) => env.MOVED_ROUTES.split(',').map(s => s.trim()).includes(key);
