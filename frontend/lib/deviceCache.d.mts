export const DEVICE_CACHE_STORAGE_KEY: string;
export const HOME_KEYS: HomeKey[];
export type HomeKey = 'profile' | 'settings' | 'nutrition' | 'notifications' | 'activity' | 'workout-summary' | 'workouts' | 'saved-programs' | 'personal-exercises' | 'active-workout' | `progress:${'weight' | 'chest' | 'waist' | 'arms' | 'benchPress'}`;
export type CachedResource = HomeKey | 'profile' | 'settings' | 'nutrition' | 'activity' | 'coach' | 'notifications' | 'progress:weight' | 'progress:chest' | 'progress:waist' | 'progress:arms' | 'progress:benchPress' | 'workouts' | 'workout-summary' | 'exercise-library' | 'saved-programs' | `analytics:${'strength' | 'training' | 'nutrition'}:${'7D' | '30D' | '90D' | '1Y'}`;
export type CacheState<T = any> = { data: T | undefined; savedAt?: number; refreshing: boolean; error: string };
export function createDeviceCache(options: {
  context: () => { scope: string; session: string } | null;
  storage: () => Storage | undefined;
  now?: () => number;
  validate?: (key: CachedResource, data: any) => boolean;
}): {
  revision(key: CachedResource): number;
  homeVersion(): string | undefined;
  setHomeVersion(version: string): void;
  get<T = any>(key: CachedResource): CacheState<T>;
  publish(key: CachedResource, data: unknown): void;
  invalidate(key: CachedResource): void;
  invalidateExternal(keys: string[]): void;
  clear(): void;
  fetch<T>(key: CachedResource, load: () => Promise<T>, force?: boolean): Promise<T>;
  subscribe(listener: () => void): () => void;
};
