// The phone session, in one place. Edit these lists when the app changes what it asks for.
// Every open first refreshes the phone's session (POST /api/auth/session/device/refresh), then sends its list in parallel.
// Source: frontend/lib/api.ts preloadAppData, components/SessionBoundary.tsx (/ready).

const METRICS = ['weight', 'chest', 'waist', 'arms', 'benchPress'];

export const APP_OPEN = {
  today: [
    '/ready', '/api/profile', '/api/settings', '/api/nutrition', '/api/activity/state?timezone=UTC', '/api/notifications',
    '/api/workouts?limit=100', '/api/workouts/summary?timezone=UTC', '/api/workouts/active', '/api/coach/programs',
    '/api/coach/personal-exercises', ...METRICS.map(metric => `/api/progress?metric=${metric}&limit=365`),
    '/api/coach/plan', '/api/leaderboard?period=all',
  ],
  // /api/home does not include the coach plan or the leaderboard, so the phone still asks for those two.
  combined: ['/ready', '/api/home?timezone=UTC', '/api/coach/plan', '/api/leaderboard?period=all'],
};

/** Screens looked at after the app has opened (one entry = one tap). */
export const SCREENS = {
  today: [['/api/activity/state?timezone=UTC', '/api/leaderboard?period=week'], ['/api/nutrition']],
  combined: [['/api/leaderboard?period=week'], ['/api/home?timezone=UTC']],
};

/** What the app re-reads after a save (meal, finished workout). */
export const AFTER_SAVE = {
  today: ['/api/activity/state?timezone=UTC'],
  combined: ['/api/home?timezone=UTC'],
};

/** Request timeouts in ms: a phone that gives up counts as a failure (frontend/lib/api.ts). */
export const TIMEOUT_MS = { default: 30_000, '/api/activity/state': 15_000, '/api/home': 20_000, '/api/auth': 90_000 };
