// Leaderboard at the edge: verbatim pure-module copies, Render's answers on every fixture, and the write paths.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ObjectId } from 'bson';
import rankerSrc from '../../../backend/src/leaderboard/ranker-quest.ts?raw';
import questsSrc from '../../../backend/src/activity/quests.ts?raw';
import chainSrc from '../../../backend/src/activity/quest-chain.ts?raw';
import mealSrc from '../../../backend/src/activity/meal-mission.ts?raw';
import scanSrc from '../../../backend/src/nutrition/saved-scan-meals.ts?raw';
import prSrc from '../../../backend/src/workouts/personal-records.ts?raw';
import wRanker from '../src/leaderboard/ranker-quest.ts?raw';
import wQuests from '../src/activity/quests.ts?raw';
import wChain from '../src/activity/quest-chain.ts?raw';
import wMeal from '../src/activity/meal-mission.ts?raw';
import wScan from '../src/nutrition/saved-scan-meals.ts?raw';
import wPr from '../src/workouts/personal-records.ts?raw';
import fixtures from './fixtures/leaderboard.json';
import { boardMemory, leaderboardService, leaderboardWeek, movesBoard } from '../src/leaderboard/service';
import { memoryDb } from './memory-db';

const body = (src: string) => src.replace(/\r\n/g, '\n').split('\n').filter(line => !line.startsWith('import ')).join('\n');
const ID_KEYS = new Set(['_id', 'userId', 'subjectId']), DATE_KEYS = new Set(['endedAt', 'startedAt', 'scanSavedAt', 'deletedAt', 'firstAt']);
/** Fixture JSON → stored documents: ObjectIds and Dates as the driver returns them. */
function revive(value: unknown, key = ''): unknown {
  if (Array.isArray(value)) return value.map(v => revive(v));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, revive(v, k)]));
  if (typeof value === 'string' && ID_KEYS.has(key) && /^[a-f0-9]{24}$/.test(value)) return new ObjectId(value);
  if (typeof value === 'string' && DATE_KEYS.has(key)) return new Date(value);
  return value;
}
const groups = revive(fixtures.groups) as { userId: ObjectId; day: string; firstAt: Date }[];
function fixtureDb(extra: Record<string, Record<string, unknown>[]> = {}) {
  return memoryDb({
    users: revive(fixtures.users), settings: revive(fixtures.settings), workout_sessions: revive(fixtures.workouts), nutrition: revive(fixtures.nutrition),
    leaderboard_snapshots: revive(fixtures.snapshots), activity: revive(fixtures.activity), account_lifecycle: revive(fixtures.lifecycle),
    ranker_quest_weeks: [{ _id: leaderboardWeek(new Date(fixtures.now)) }], ...extra,
  } as Record<string, Record<string, unknown>[]>, {
    workout_sessions: pipeline => {
      const range = ((pipeline[2] as { $match?: { firstAt?: { $gte?: Date; $lt?: Date } } } | undefined)?.$match?.firstAt) ?? {};
      return groups.filter(g => (!range.$gte || g.firstAt >= range.$gte) && (!range.$lt || g.firstAt < range.$lt)).map(g => ({ userId: g.userId, day: g.day }));
    },
  });
}
const ANA = fixtures.cases[0].caller;
afterEach(() => vi.useRealTimers());
const atFixtureTime = () => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(fixtures.now)); };

describe('leaderboard copies and parity', () => {
  it('copies match backend except imports', () => {
    for (const [mine, theirs] of [[wRanker, rankerSrc], [wQuests, questsSrc], [wChain, chainSrc], [wMeal, mealSrc], [wScan, scanSrc], [wPr, prSrc]]) expect(body(mine)).toBe(body(theirs));
  });

  it(`answers match Render on all ${fixtures.cases.length} fixture cases`, async () => {
    atFixtureTime();
    for (const c of fixtures.cases) {
      const board = await leaderboardService(fixtureDb()).get(c.caller, c.period as 'week', false);
      expect(JSON.parse(JSON.stringify(board)), `${c.period} ${c.caller}`).toEqual(c.board);
    }
  });
});

describe('leaderboard writes', () => {
  it('capture writes one fenced snapshot per ranked active user, with Mongoose timestamps, after answering', async () => {
    atFixtureTime();
    const db = fixtureDb();
    const service = leaderboardService(db);
    await service.get(ANA, 'week', true);
    await service.lastCapture;
    const written = db.data.leaderboard_snapshots.filter(s => s.boundaryKey === '2026-12-14');
    // Ranked = active, non-admin, not deleted, hidden users included: accounts 1, 2, 3, 4, 5, 9.
    expect(written).toHaveLength(6);
    expect(written[0]).toMatchObject({ period: 'week', creditPolicyVersion: 2 });
    expect(written[0].createdAt).toBeInstanceOf(Date);
    expect(written[0].updatedAt).toBeInstanceOf(Date);
    expect(written[0].__v).toBeUndefined();
    expect(written.find(s => String(s.subjectId) === ANA)).toMatchObject({ rank: 1, points: 390 });
    expect(db.data.account_lifecycle.reduce((n, r) => n + Number(r.writeVersion ?? 0), 0)).toBe(6);
  });

  it('a second visit writes only the ranks that changed', async () => {
    const db = fixtureDb();
    const visit = async () => { const service = leaderboardService(db); await service.get(ANA, 'week', true); await service.lastCapture; };
    await visit();
    const fences = vi.spyOn(db, 'fenced');
    await visit();
    expect(fences).not.toHaveBeenCalled();
    for (const row of db.data.leaderboard_snapshots) if (String(row.subjectId) === ANA) row.rank = 5;
    await visit();
    expect(fences.mock.calls.map(call => call[0])).toEqual([ANA]);
  });
  it('capture=false writes nothing; the ranker pass is skipped when the week marker exists', async () => {
    const db = fixtureDb();
    await leaderboardService(db).get(ANA, 'week', false);
    expect(db.data.leaderboard_snapshots).toHaveLength(fixtures.snapshots.length);
    const passDb = fixtureDb();
    const activityBefore = JSON.stringify(passDb.data.activity);
    await leaderboardService(passDb).ensureRankerWeek(new Date(fixtures.now));
    expect(JSON.stringify(passDb.data.activity)).toBe(activityBefore);
  });

  it('ranker pass runs once per week; a second concurrent pass changes nothing', async () => {
    // A week after the fixture date: the finished week (from 2026-12-14) has enough scorers to hand out quests.
    const nextWeek = new Date('2026-12-21T10:00:00.000Z');
    const db = fixtureDb({ ranker_quest_weeks: [] });
    const service = leaderboardService(db);
    await service.ensureRankerWeek(nextWeek);
    expect(db.data.ranker_quest_weeks.map(m => m._id)).toEqual(['2026-12-21']);
    const processed = db.data.activity.filter(a => (a.state as { rankerQuest?: { processedWeek?: string } }).rankerQuest?.processedWeek === '2026-12-21');
    expect(processed.length).toBeGreaterThan(0);
    const after = JSON.stringify(db.data.activity);
    db.data.ranker_quest_weeks = []; // as if the marker insert lost a race
    await leaderboardService(db).ensureRankerWeek(nextWeek);
    expect(JSON.stringify(db.data.activity)).toBe(after);
  });

  it('a failed ranker pass still answers', async () => {
    const db = fixtureDb({ ranker_quest_weeks: [] });
    const real = db.collection.bind(db);
    db.collection = (name: string) => name === 'ranker_quest_weeks' ? { ...real(name), findOne: async () => { throw new Error('down'); } } : real(name);
    const board = await leaderboardService(db).get(ANA, 'all', true);
    expect(board.self.rank).toBe(1);
  });
});

/** The holder's shared boards: every member asks for the same one. */
describe('leaderboard shared by everyone on one holder', () => {
  const USERS = fixtures.users.map(user => user._id);
  function counted() {
    const db = fixtureDb(), real = db.collection.bind(db), reads = { total: 0 };
    db.collection = name => new Proxy(real(name), { get: (target, method: string) => (...args: unknown[]) => { reads.total++; return (target as never as Record<string, (...a: unknown[]) => unknown>)[method].apply(target, args); } });
    return { db, reads, memory: boardMemory() };
  }

  it('gives every member exactly the board they get alone, whoever asked first', async () => {
    atFixtureTime();
    for (const period of ['all', 'week', 'month'] as const) {
      const alone = await Promise.all(USERS.map(id => leaderboardService(fixtureDb()).get(id, period, false)));
      for (const order of [USERS, [...USERS].reverse()]) {
        const { db, memory } = counted();
        for (const id of order) expect(await leaderboardService(db, memory).get(id, period, false), `${period} ${id}`).toEqual(alone[USERS.indexOf(id)]);
        expect(await Promise.all(USERS.map(id => leaderboardService(db, memory).get(id, period, false)))).toEqual(alone);
      }
    }
  });

  it('keeps no hidden member in memory', async () => {
    atFixtureTime();
    const hidden = fixtures.settings.filter(row => (row.values as { showLeaderboard?: boolean }).showLeaderboard === false).map(row => row.userId);
    expect(hidden.length).toBeGreaterThan(0);
    const { db, memory } = counted();
    for (const id of [...hidden, ANA]) await leaderboardService(db, memory).get(id, 'all', false);
    const kept = JSON.stringify(await memory.boards.get('all')!.rows);
    expect(kept).toContain(ANA);
    for (const id of hidden) expect(kept).not.toContain(id);
  });

  it('reads nothing for the next member, reads again after a save, and again when the time is up', async () => {
    atFixtureTime();
    const { db, reads, memory } = counted();
    await Promise.all([ANA, ANA, ANA].map(id => leaderboardService(db, memory).get(id, 'all', false)));
    expect(reads.total).toBe(5);
    reads.total = 0;
    await leaderboardService(db, memory).get(ANA, 'all', false);
    expect(reads.total).toBe(0);
    const before = (await leaderboardService(db, memory).get(ANA, 'all', false)).self.points;
    const row = db.data.nutrition.find(item => String(item.userId) === ANA) ?? (db.data.nutrition.push({ userId: new ObjectId(ANA), meals: [], water: [] }), db.data.nutrition.at(-1)!);
    row.water = [...(row.water as unknown[] ?? []), { date: '2020-01-01', glasses: 8 }];
    memory.drop();
    expect((await leaderboardService(db, memory).get(ANA, 'all', false)).self.points).toBe(before + 40);
    reads.total = 0;
    vi.setSystemTime(new Date(Date.parse(fixtures.now) + 5_001));
    await leaderboardService(db, memory).get(ANA, 'all', false);
    expect(reads.total).toBe(5);
  });

  it('a save during a computation makes the next member compute again', async () => {
    const { db, reads, memory } = counted();
    const first = leaderboardService(db, memory).get(ANA, 'all', false);
    memory.drop();
    await first;
    reads.total = 0;
    await leaderboardService(db, memory).get(ANA, 'all', false);
    expect(reads.total).toBe(5);
  });

  it('a failed computation is not kept', async () => {
    const { db, memory } = counted();
    const real = db.collection.bind(db);
    db.collection = name => name === 'users' ? { ...real(name), find: async () => { throw new Error('down'); } } as never : real(name);
    await expect(leaderboardService(db, memory).get(ANA, 'all', false)).rejects.toThrow('down');
    db.collection = real;
    expect((await leaderboardService(db, memory).get(ANA, 'all', false)).self.rank).toBe(1);
  });

  it('the all-time board writes no snapshots (none is ever read back); a week is captured at most every five minutes', async () => {
    atFixtureTime();
    const { db, memory } = counted();
    const visit = async (period: 'all' | 'week') => { memory.drop(); const service = leaderboardService(db, memory); await service.get(ANA, period, true); await service.lastCapture; };
    const fences = vi.spyOn(db, 'fenced');
    await visit('all');
    expect(fences).not.toHaveBeenCalled();
    await visit('week');
    expect(fences).toHaveBeenCalled();
    fences.mockClear();
    for (const row of db.data.leaderboard_snapshots) if (String(row.subjectId) === ANA) row.rank = 5;
    await visit('week');
    expect(fences).not.toHaveBeenCalled();
    vi.setSystemTime(new Date(Date.parse(fixtures.now) + 300_000));
    await visit('week');
    expect(fences.mock.calls.map(call => call[0])).toEqual([ANA]);
  });

  it('knows which saves can move a board', () => {
    const update = (coll: string, set: Record<string, unknown>, filter = {}) => [{ op: 'findOneAndUpdate' as const, coll, filter, update: { $set: set } }];
    expect(movesBoard(update('nutrition', {}))).toBe(true);
    expect(movesBoard([{ op: 'findOneAndUpdate', coll: 'nutrition', filter: {}, update: [{ $set: { water: [] } }] }])).toBe(true);
    expect(movesBoard(update('settings', { 'values.showLeaderboard': false }))).toBe(true);
    expect(movesBoard(update('workout_sessions', { sets: [] }, { status: 'active' }))).toBe(false);
    expect(movesBoard(update('workout_sessions', { status: 'completed' }, { status: 'active' }))).toBe(true);
    expect(movesBoard([{ op: 'insertOne', coll: 'workout_sessions', doc: { status: 'active' } }])).toBe(false);
    expect(movesBoard([{ op: 'insertOne', coll: 'workout_sessions', doc: { status: 'completed' } }])).toBe(true);
    expect(movesBoard([{ op: 'findOneAndUpdate', coll: 'workout_sessions', upsert: true, filter: {}, update: { $set: {}, $setOnInsert: { status: 'active' } } }])).toBe(false);
    expect(movesBoard([{ op: 'findOneAndUpdate', coll: 'workout_sessions', upsert: true, filter: {}, update: { $set: {}, $setOnInsert: { status: 'completed' } } }])).toBe(true);
    expect(movesBoard([{ op: 'deleteOne', coll: 'workout_sessions', filter: {} }])).toBe(true);
    expect(movesBoard(update('auth_sessions', {}))).toBe(false);
  });
});
