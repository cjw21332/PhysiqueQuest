// GET /api/activity/state's work at the edge: Render's answers on every fixture, verbatim helper blocks, the chain write.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ObjectId } from 'bson';
import serviceSrc from '../../../backend/src/activity/activity.service.ts?raw';
import workerSrc from '../src/activity/service.ts?raw';
import fixtures from './fixtures/activity.json';
import { activityState } from '../src/activity/service';
import { memoryDb } from './memory-db';

const ID_KEYS = new Set(['_id', 'userId']), DATE_KEYS = new Set(['endedAt', 'startedAt', 'scanSavedAt', 'createdAt']);
function revive(value: unknown, key = ''): unknown {
  if (Array.isArray(value)) return value.map(v => revive(v));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, revive(v, k)]));
  if (typeof value === 'string' && ID_KEYS.has(key) && /^[a-f0-9]{24}$/.test(value)) return new ObjectId(value);
  if (typeof value === 'string' && DATE_KEYS.has(key)) return new Date(value);
  return value;
}
type Boards = Record<string, Record<'all' | 'week', unknown>>;
const boards = fixtures.boards as Boards;
function fixtureDb() {
  return memoryDb({
    users: revive(fixtures.users), profiles: revive(fixtures.profiles), workout_sessions: revive(fixtures.workouts),
    nutrition: revive(fixtures.nutrition), activity: revive(fixtures.activity),
    account_lifecycle: fixtures.users.map(u => ({ _id: new ObjectId(u._id), status: 'active', generation: 1, writeVersion: 0 })),
  } as Record<string, Record<string, unknown>[]>, {
    workout_sessions: pipeline => {
      const userId = String((pipeline[0] as { $match: { userId: ObjectId } }).$match.userId);
      if (pipeline.some(stage => '$facet' in stage)) {
        const s = (fixtures.summaries as Record<string, { personalRecords: unknown[] }>)[userId];
        return [{ dates: [], personalRecords: s.personalRecords, volumes: [] }];
      }
      const tz = JSON.parse(JSON.stringify(pipeline[1])).$group._id.$ifNull[1].$dateToString.timezone.$ifNull[1] as string;
      return revive((fixtures.credits as Record<string, unknown[]>)[`${userId}|${tz}`]) as Record<string, unknown>[];
    },
  });
}
const leaderboard = (userId: string) => ({ ensureRankerWeek: async () => undefined, get: async (_u: string, period: 'all' | 'week') => boards[userId][period] as never });
afterEach(() => vi.useRealTimers());

describe('activity state', () => {
  it('verbatim helper blocks appear unchanged in activity.service.ts', () => {
    const norm = (s: string) => s.replace(/\r\n/g, '\n');
    const blocks = norm(workerSrc).split('// --- verbatim: activity.service.ts').slice(1).map(part => part.split('// --- end')[0].trim());
    expect(blocks.length).toBe(2);
    for (const block of blocks) expect(norm(serviceSrc)).toContain(block);
  });

  it(`answers match Render on all ${fixtures.cases.length} fixture cases`, async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(fixtures.now));
    for (const c of fixtures.cases) {
      const state = await activityState(fixtureDb(), c.caller, c.timezone ?? undefined, 1, { leaderboard: leaderboard(c.caller) });
      expect(JSON.parse(JSON.stringify(state)), `${c.caller} ${c.timezone}`).toEqual(c.state);
    }
  });

  it('a changed quest chain is saved compare-and-set on its version, fenced, with Mongoose timestamps', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(fixtures.now));
    const db = fixtureDb();
    const caller = fixtures.cases[0].caller;
    await activityState(db, caller, undefined, 1, { leaderboard: leaderboard(caller) });
    const row = db.data.activity.find(a => String(a.userId) === caller)!;
    const chain = (row.state as { questChain: { version: number; quests: unknown[] } }).questChain;
    expect(chain.version).toBeGreaterThan(3);
    expect(chain.quests.length).toBeGreaterThan(0);
    expect(row.updatedAt).toBeInstanceOf(Date);
    expect(db.data.account_lifecycle.find(r => String(r._id) === caller)!.writeVersion).toBe(1);
    // Another request saves between this one's read and its write: the version moved on, so this save matches nothing.
    const raced = fixtureDb();
    const realFenced = raced.fenced.bind(raced);
    raced.fenced = async (userId, generation, ops) => {
      (raced.data.activity[0].state as { questChain: { version: number } }).questChain.version = 4;
      return realFenced(userId, generation, ops);
    };
    await activityState(raced, caller, undefined, 1, { leaderboard: leaderboard(caller) });
    const racedChain = (raced.data.activity[0].state as { questChain: { version: number; quests: unknown[] } }).questChain;
    expect(racedChain).toMatchObject({ version: 4, quests: [] });
  });

  it('a new user gets an activity row with the chain, created by the save', async () => {
    const db = fixtureDb();
    const caller = fixtures.cases[3].caller;
    await activityState(db, caller, undefined, 1, { leaderboard: leaderboard(caller) });
    const row = db.data.activity.find(a => String(a.userId) === caller);
    expect(row).toMatchObject({ userId: new ObjectId(caller) });
    expect(row!.createdAt).toBeInstanceOf(Date);
  });
});
