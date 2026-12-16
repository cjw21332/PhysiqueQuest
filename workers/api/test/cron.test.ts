// The Monday Cron Trigger runs the weekly ranker pass in the holder, but only once the leaderboard is moved:
// until then Render runs the pass on its first request of the week, as it always has.
import { describe, expect, it, vi } from 'vitest';
import { weeklyRankerPass } from '../src/cron';
import type { Env } from '../src/env';

const env = (moved: string, rankerPass = vi.fn(async () => undefined)) => ({
  MOVED_ROUTES: moved, MONGO_SHARDS: '1',
  MONGO_HOLDER: { idFromName: (name: string) => name, get: () => ({ rankerPass }) },
} as unknown as Env & { MONGO_HOLDER: { get: () => { rankerPass: typeof rankerPass } } });

describe('weekly ranker pass (Cron Trigger)', () => {
  it('asks the holder for the pass when the leaderboard is moved', async () => {
    const pass = vi.fn(async () => undefined);
    await weeklyRankerPass(env('profile,leaderboard', pass));
    expect(pass).toHaveBeenCalledOnce();
  });

  it('does nothing while the leaderboard is still on Render', async () => {
    const pass = vi.fn(async () => undefined);
    await weeklyRankerPass(env('profile', pass));
    expect(pass).not.toHaveBeenCalled();
  });
});
