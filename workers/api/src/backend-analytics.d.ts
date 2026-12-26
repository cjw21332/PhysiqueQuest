// backend/src/analytics/queries.ts, bundled through wrangler.toml [alias] and type-checked by the backend's own tsc.
declare module 'backend-analytics' {
  export type AnalyticsSource = {
    workouts<T>(pipeline: Record<string, unknown>[]): Promise<T[]>;
    nutrition<T>(pipeline: Record<string, unknown>[]): Promise<T[]>;
    muscles(exerciseIds: string[]): Promise<Map<string, string[]>>;
  };
  type Query = (range?: string, timezone?: string) => Promise<unknown>;
  export function analyticsQueries(source: AnalyticsSource, owner: unknown): { strength: Query; training: Query; nutrition: Query };
}
