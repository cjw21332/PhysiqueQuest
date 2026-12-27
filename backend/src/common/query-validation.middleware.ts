import type { NextFunction, Request, Response } from 'express';
const allowedQueries: Record<string, string[]> = {
  '/api/sync': ['resource', 'since', 'cursor', 'limit'],
  '/api/workouts': ['limit', 'before', 'date', 'timezone'], '/api/workouts/summary': ['timezone'],
  '/api/analytics/strength': ['range', 'timezone'], '/api/analytics/training': ['range', 'timezone'], '/api/analytics/nutrition': ['range', 'timezone'],
  '/api/activity/state': ['timezone'], '/api/progress': ['metric', 'limit', 'skip'], '/api/leaderboard': ['period'],
  '/api/leaderboard/strength': ['exerciseId', 'metric'], '/api/leaderboard/photos': ['ids'],
  '/api/admin/analytics': ['days'], '/api/admin/alerts': ['days', 'status'], '/api/admin/exercises': ['limit'],
  '/api/admin/dashboard/users': ['search', 'page'], '/api/admin/dashboard/early-access': ['search', 'page', 'status'], '/api/early-access/download': ['t'], '/api/admin/dashboard/feedback': ['page', 'status', 'category', 'platform', 'search', 'rating', 'version', 'from', 'to'],
  '/api/admin/dashboard/exercise-feedback': ['source', 'search', 'days'], '/api/admin/dashboard/photos': ['ids'],
  '/api/exercises': ['search', 'muscle', 'equipment', 'bodyPart', 'target', 'secondary', 'sort', 'page', 'limit'], '/api/nutrition/foods/search': ['q', 'page'], '/api/nutrition/foods/learned': ['since'],
};
export function queryValidationMiddleware(req: Request, res: Response, next: NextFunction) {
  // Preflight carries the target URL's query but must reach CORS before validation.
  if (req.method === 'OPTIONS') { next(); return; }
  const path = req.path.replace(/^\/api\/v1(?=\/|$)/i, '/api').replace(/\/+$/, '').toLowerCase();
  const allowed = req.method === 'GET' ? allowedQueries[path] ?? [] : [];
  if (Object.entries(req.query).some(([key, value]) => !allowed.includes(key) || typeof value !== 'string')) {
    res.status(400).json({ statusCode: 400, code: 'INVALID_REQUEST', message: 'Unknown or invalid query parameter', request_id: (req as Request & { requestId?: string }).requestId }); return;
  }
  next();
}
