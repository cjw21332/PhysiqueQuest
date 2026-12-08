import { lifecycleModel } from './lifecycle-model.fixture.js';
import 'reflect-metadata';
import { describe, expect, it, vi } from 'vitest';
import { LeaderboardService } from '../src/leaderboard/leaderboard.service.js';
import { activityDate, earnsWorkoutCredit } from '../src/workouts/workout-contract.js';

const A = '507f1f77bcf86cd799439011';
const B = '507f1f77bcf86cd799439012';
const C = '507f1f77bcf86cd799439013';

const chain = (rows: unknown[]) =>
  ({ select: () => ({ lean: () => ({ exec: async () => rows }) }) });

const findModel = (rows: unknown[] | (() => unknown[])) =>
  ({ find: vi.fn(() => chain(typeof rows === 'function' ? rows() : rows)) }) as any;

const snapshots = (previous: unknown[] = []) =>
  ({
    find: vi.fn(() => ({ sort: () => ({ limit: () => ({ lean: () => ({ exec: async () => previous }) }) }) })),
    bulkWrite: vi.fn(async () => ({})),
  }) as any;

const build = (overrides: {
  workouts?: unknown[];
  nutrition?: unknown[];
  users?: unknown[];
  settings?: unknown[];
  previous?: unknown[];
} = {}) =>
  new LeaderboardService(
    lifecycleModel(snapshots(overrides.previous ?? [])),
    findModel(overrides.users ?? []),
    findModel(overrides.settings ?? []),
    findModel(overrides.nutrition ?? []),
    { find: () => chain([]), aggregate: vi.fn(async () => {
      const rows = (overrides.workouts ?? []).map((row: any) => ({ status: 'completed', endedAt: new Date('2099-01-01T10:00:00Z'), ...row }));
      const days = new Map();
      for (const row of rows) if (earnsWorkoutCredit(row)) { const day = row.activityDate || activityDate(row.endedAt, row.timezone ?? 'UTC'); days.set(`${row.userId}:${day}`, { userId: row.userId, day }); }
      return [...days.values()];
    }) } as any,
  );

describe('leaderboard', () => {
  it('adds the personal record bonus once for the day', async () => {
    const service = build({ users: [{ _id: A, name: 'Ana' }] });
    const rows = [40, 50, 60].map((loadKg, index) => ({ userId: A, status: 'completed', endedAt: new Date(`2026-01-0${index ? 2 : 1}T${10 + index}:00:00Z`), sets: [{ exerciseId: 'squat', status: 'completed', reps: 5, loadKg }] }));
    (service as any).workouts.find = () => chain(rows);
    expect((await service.get(A, 'all')).self.points).toBe(150);
  });
  it('excludes points belonging to users absent from the active-user lookup', async () => {
    const service = build({ workouts: [{ userId: A }, { userId: B }], users: [{ _id: A, name: 'Ana' }] });
    const result = await service.get(A, 'all');
    expect(result.entries.map(entry => entry.userId)).toEqual([A]);
    expect((service as any).users.find).toHaveBeenCalledWith(expect.objectContaining({ isActive: { $ne: false }, deletedAt: null, role: { $ne: 'admin' } }));
  });
  it('includes visible new accounts with zero points without exposing hidden accounts', async () => {
    const service = build({ users: [{ _id: A, name: 'Ana' }, { _id: B, name: 'Ben' }, { _id: C, name: 'Cara' }], settings: [{ userId: B, values: { showLeaderboard: false } }] });
    const result = await service.get(A, 'week');
    expect(result.entries.map(entry => [entry.userId, entry.points])).toEqual([[A, 0], [C, 0]]);
  });
  it('credits a training day once and excludes standalone recordings and skipped sessions', async () => {
    const service = build({ workouts: [{ userId: A }, { userId: A }, { userId: A, origin: 'recorded-set' }, { userId: A, sets: [{ status: 'skipped' }] }], users: [{ _id: A, name: 'Ana' }] });
    expect((await service.get(A, 'all')).self.points).toBe(100);
  });
  it('ranks by points, hides opted-out users, and always returns the caller', async () => {
    const service = build({
      workouts: [{ userId: A }, { userId: A, endedAt: new Date('2099-01-02T10:00:00Z') }, { userId: B }],
      users: [{ _id: A, name: 'Ana' }, { _id: B, name: 'Ben' }, { _id: C, name: 'Cara' }],
      settings: [{ userId: B, values: { showLeaderboard: false } }],
    });

    const result = await service.get(C, 'week');

    expect(result.self.points).toBe(0);
    expect(result.self.rank).toBe(3);
    expect(result.entries.map(entry => entry.userId)).toEqual([A, C]);
    expect(result.entries[0]).toMatchObject({ name: 'Ana', points: 200, rank: 1 });
    expect(result.context).toEqual({ previousName: 'Ana', pointsBehind: 200 });
  });

  it('derives upward movement from the previous boundary snapshot', async () => {
    const service = build({
      workouts: [{ userId: A }],
      users: [{ _id: A, name: 'Ana' }],
      previous: [{ boundaryKey: '0000-00-00', subjectId: A, rank: 3 }],
    });

    const result = await service.get(A, 'week');

    expect(result.self.movement).toBe(2);
  });

  it('awards meal and water day bonuses', async () => {
    const service = build({
      nutrition: [{
        userId: A,
        meals: ['a', 'b', 'c'].map(scanGroupId => ({ date: '2099-01-01', scanGroupId, scanSavedAt: new Date() })),
        water: [{ date: '2099-01-01', glasses: 8 }],
      }],
      users: [{ _id: A, name: 'Ana' }],
    });

    const result = await service.get(A, 'all');

    // 3 meals on one day (60) + 8 glasses that day (40); the second meal day is short.
    expect(result.self.points).toBe(100);
  });
});


describe('ranker quest week pass', () => {
  // Separate in-memory collections; the shared fixture answers every collection with one object.
  const fakeDb = () => {
    const activity: any[] = [], markers: any[] = [];
    const iterate = (rows: any[]) => ({ async *[Symbol.asyncIterator]() { yield* rows; } });
    const rankerOf = (row: any) => row.state?.rankerQuest;
    const collections: Record<string, any> = {
      account_lifecycle: { find: () => iterate([A, B, C].map(_id => ({ _id, generation: 0 }))), findOne: async () => ({ status: 'active', generation: 0 }), updateOne: async () => ({ matchedCount: 1 }) },
      ranker_quest_weeks: { findOne: async (filter: any) => markers.find(row => row._id === filter._id) ?? null, insertOne: async (row: any) => { markers.push(row); } },
      activity: {
        find: (filter: any) => iterate(activity.filter(row => filter['state.rankerQuest.penalty.week'] ? rankerOf(row)?.penalty?.week === filter['state.rankerQuest.penalty.week'] : rankerOf(row)?.current?.week < filter['state.rankerQuest.current.week'].$lt)),
        findOne: async (filter: any) => activity.find(row => String(row.userId) === String(filter.userId)) ?? null,
        updateOne: vi.fn(async (filter: any, update: any) => {
          let row = activity.find(item => String(item.userId) === String(filter.userId));
          if (row && rankerOf(row)?.processedWeek === filter['state.rankerQuest.processedWeek'].$ne) return { matchedCount: 0 };
          if (!row) activity.push(row = { userId: filter.userId, state: {} });
          row.state.rankerQuest = update.$set['state.rankerQuest'];
          return { matchedCount: 1 };
        }),
      },
    };
    return { activity, db: { collection: (name: string) => collections[name], startSession: async () => ({ inTransaction: () => true, withTransaction: async (callback: () => Promise<unknown>) => callback(), endSession: async () => {} }) } };
  };

  it('assigns once per week, judges a loss into a capped weekly penalty, and marks the user fallen', async () => {
    vi.useFakeTimers();
    try {
      const day = (userId: string, date: string) => ({ userId, activityDate: date });
      const service = build({ users: [{ _id: A, name: 'Ana' }, { _id: B, name: 'Ben' }, { _id: C, name: 'Cara' }], workouts: [day(A, '2026-12-01'), day(A, '2026-12-02'), day(A, '2026-12-03'), day(B, '2026-12-01'), day(B, '2026-12-02'), day(C, '2026-12-01')] });
      const { db, activity } = fakeDb();
      (service as any).snapshots.db = db;

      vi.setSystemTime(new Date('2026-12-08T12:00:00Z'));
      await service.ensureRankerWeek();
      expect(activity.map(row => [String(row.userId), row.state.rankerQuest.current])).toEqual([[A, expect.objectContaining({ week: '2026-12-07', tier: 'hold-throne', startPoints: 300, rivalId: B })]]);
      await service.ensureRankerWeek(); // the week marker stops a second pass
      expect(db.collection('activity').updateOne).toHaveBeenCalledTimes(1);

      vi.setSystemTime(new Date('2026-12-15T12:00:00Z')); // A stayed #1 but did not beat 300
      await service.ensureRankerWeek();
      expect(activity[0].state.rankerQuest).toMatchObject({ processedWeek: '2026-12-14', streak: 0, penalty: { week: '2026-12-14', points: 45 }, results: [{ outcome: 'lost', finalRank: 1 }] });
      const board = await service.get(A, 'week', false);
      expect(board.self).toMatchObject({ points: 255, fallen: true });
      expect(board.entries.find(entry => entry.userId === B)).not.toHaveProperty('fallen');
    } finally { vi.useRealTimers(); }
  });
});

describe('leaderboard read efficiency', () => {
  it('keeps points, privacy and rank while loading only scoring fields', async () => {
    const selections: string[] = [];
    const nutrition = { find: vi.fn(() => ({ select: (fields: string) => {
      selections.push(fields);
      return { lean: () => ({ exec: async () => [{ userId: A, meals: [1, 2, 3].map(scanGroupId => ({ date: '2099-01-01', scanGroupId: String(scanGroupId), scanSavedAt: new Date() })), water: [{ date: '2099-01-01', glasses: 8 }] }] }) };
    } })) };
    const settings = { find: vi.fn(() => ({ select: (fields: string) => {
      selections.push(fields);
      return { lean: () => ({ exec: async () => [{ userId: B, values: { showLeaderboard: false } }] }) };
    } })) };
    const users = findModel([{ _id: A, name: 'Ana' }, { _id: B, name: 'Ben' }]);
    const service = new LeaderboardService(lifecycleModel(snapshots()), users, settings as any, nutrition as any, { find: () => chain([]), aggregate: vi.fn(async () => [{ userId: A, day: '2099-01-01' }, { userId: B, day: '2099-01-01' }]) } as any);
    const result = await service.get(A, 'all');
    expect(result.self).toMatchObject({ userId: A, rank: 1, points: 200 });
    expect(result.entries.map(entry => entry.userId)).toEqual([A]);
    expect(selections).toContain('userId meals.id meals.date meals.scanSavedAt meals.scanGroupId scanSaveReceipts.key scanSaveReceipts.mealIds water.date water.glasses');
    expect(selections).toContain('userId values.showLeaderboard');
    expect(settings.find).toHaveBeenCalledWith({ 'values.showLeaderboard': false });
    expect(users.find).toHaveBeenCalledWith({ isActive: { $ne: false }, deletedAt: null, role: { $ne: 'admin' } });
  });

  it('starts privacy and history reads while the scoring read is pending', async () => {
    const service = build();
    let finish!: (value: Map<string, number>) => void;
    vi.spyOn(service as any, 'computePoints').mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    const hidden = vi.spyOn(service as any, 'hiddenUsers').mockResolvedValue(new Set());
    const previous = vi.spyOn(service as any, 'previousRanks').mockResolvedValue(new Map());
    const request = service.get(A, 'all');
    // Lifecycle generations are captured before scoring; these independent reads
    // must still start without waiting for the pending scoring result.
    await vi.waitFor(() => expect(hidden).toHaveBeenCalledOnce());
    expect(previous).toHaveBeenCalledOnce();
    finish(new Map());
    expect((await request).self).toMatchObject({ userId: A, points: 0, rank: 1 });
  });
});

describe('leaderboard tie-break', () => {
  it('gives a points tie to whoever reached the total on an earlier day, not to the alphabet', async () => {
    const service = build({
      workouts: [{ userId: A, endedAt: new Date('2099-01-01T10:00:00Z') }, { userId: B, endedAt: new Date('2099-01-03T10:00:00Z') }],
      users: [{ _id: A, name: 'Zed' }, { _id: B, name: 'Ana' }, { _id: C, name: 'Cara' }],
    });
    const result = await service.get(C, 'all');
    expect(result.entries.map(entry => [entry.name, entry.points, entry.rank])).toEqual([['Zed', 100, 1], ['Ana', 100, 2], ['Cara', 0, 3]]);
  });
});
