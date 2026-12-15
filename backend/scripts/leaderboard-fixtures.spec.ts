/**
 * Leaderboard fixtures for the Cloudflare Worker port, made with the real LeaderboardService (read path, capture=false).
 *   DUMP_FIXTURES=1 npx vitest run scripts/leaderboard-fixtures.spec.ts   → workers/api/test/fixtures/leaderboard.json
 * Fake models return exactly what MongoDB would for each query; the workout $group output comes from `groups`
 * (the same rows the Worker test's aggregate stub returns), so the fixture pins everything except Atlas itself.
 */
import { describe, it, vi } from 'vitest';
import { writeFileSync } from 'node:fs';
import { Types } from 'mongoose';
import { LeaderboardService, type LeaderboardPeriod } from '../src/leaderboard/leaderboard.service.js';
import { activityDate } from '../src/workouts/workout-contract.js';

const DIR = new URL('../../workers/api/test/fixtures/', import.meta.url);
const NOW = new Date('2026-12-16T10:00:00.000Z'); // a Wednesday; the week starts 2026-12-14
const id = (n: number) => new Types.ObjectId(n.toString(16).padStart(24, '0'));
const day = (d: string, h = 12) => new Date(`${d}T${String(h).padStart(2, '0')}:00:00.000Z`);

const users = [
  { _id: id(1), name: 'Ana', isActive: true, deletedAt: null, role: 'user' },
  { _id: id(2), name: 'Ben', isActive: true, role: 'user' },
  { _id: id(3), name: 'Cy', role: 'user' },
  { _id: id(4), isActive: true, role: 'user' }, // no name → Athlete
  { _id: id(5), name: 'Dee', isActive: true, role: 'user' }, // hidden in settings
  { _id: id(6), name: 'Admin', isActive: true, role: 'admin' },
  { _id: id(7), name: 'Gone', isActive: true, deletedAt: day('2026-12-01'), role: 'user' },
  { _id: id(8), name: 'Off', isActive: false, role: 'user' },
  { _id: id(9), name: 'Ana', isActive: true, role: 'user' }, // same name as 1: tie broken by id
];
const settings = [{ userId: id(5), values: { showLeaderboard: false } }, { userId: id(2), values: { showLeaderboard: true } }];
const set = (exerciseId: string, loadKg: number, reps = 5, status = 'completed') => ({ exerciseId, loadKg, reps, status });
const workouts = [
  { userId: id(1), status: 'completed', endedAt: day('2026-12-08'), timezone: 'UTC', sets: [set('bench', 60)] },
  { userId: id(1), status: 'completed', endedAt: day('2026-12-14'), timezone: 'UTC', sets: [set('bench', 65)] }, // PR this week
  { userId: id(1), status: 'completed', endedAt: day('2026-12-15', 23), timezone: 'Asia/Manila', sets: [set('squat', 80)] }, // next day in Manila
  { userId: id(2), status: 'completed', endedAt: day('2026-12-02'), activityDate: '2026-12-02', sets: [set('row', 50)] },
  { userId: id(2), status: 'completed', endedAt: day('2026-12-15'), sets: [set('row', 50, 5, 'skipped')] },
  { userId: id(3), status: 'completed', endedAt: day('2026-11-20'), sets: [set('dl', 100)] },
  { userId: id(3), status: 'completed', endedAt: day('2026-12-16', 8), sets: [set('dl', 110)] }, // PR today
  { userId: id(5), status: 'completed', endedAt: day('2026-12-15'), sets: [set('curl', 10)] },
  { userId: id(9), status: 'completed', endedAt: day('2026-12-14'), sets: [] },
  { userId: id(9), status: 'active', startedAt: day('2026-12-16'), sets: [set('press', 40)] },
];
const meal = (mid: string, date: string, extra: Record<string, unknown> = {}) => ({ id: mid, date, scanSavedAt: day(date), ...extra });
const nutrition = [
  { userId: id(1), meals: [meal('a1', '2026-12-14'), meal('a2', '2026-12-14'), meal('a3', '2026-12-14'), meal('a4', '2026-12-15', { scanGroupId: 'g1' }), meal('a5', '2026-12-15', { scanGroupId: 'g1' }), { id: 'manual', date: '2026-12-15' }],
    scanSaveReceipts: [{ key: 'r1', mealIds: ['a1', 'a2'] }], water: [{ date: '2026-12-14', glasses: 8 }, { date: '2026-12-15', glasses: 7 }, { date: '2026-11-30', glasses: 9 }] },
  { userId: id(4), meals: [meal('d1', '2026-12-16'), meal('d2', '2026-12-16'), meal('d3', '2026-12-16')], water: [{ date: '2026-12-16', glasses: 12 }] },
  { userId: id(3), water: [{ date: '2026-12-01', glasses: 8 }] },
];
const snapshots = [
  ...[1, 2, 3, 4, 9].map((n, i) => ({ period: 'week', boundaryKey: '2026-12-07', subjectId: id(n), rank: i + 1, points: 100 - i, creditPolicyVersion: 2 })),
  { period: 'week', boundaryKey: '2026-11-30', subjectId: id(1), rank: 5, points: 1, creditPolicyVersion: 2 },
  { period: 'month', boundaryKey: '2026-11', subjectId: id(3), rank: 1, points: 300, creditPolicyVersion: 2 },
  { period: 'month', boundaryKey: '2026-11', subjectId: id(1), rank: 2, points: 200, creditPolicyVersion: 2 },
  { period: 'all', boundaryKey: 'all', subjectId: id(2), rank: 1, points: 900, creditPolicyVersion: 2 },
  { period: 'week', boundaryKey: '2026-12-07', subjectId: id(5), rank: 9, points: 0, creditPolicyVersion: 1 },
];
const activity = [{ userId: id(2), state: { rankerQuest: { penalty: { week: '2026-12-14', points: 60 }, results: [], completions: 0, streak: 0, bestStreak: 0 } } }];
const lifecycle = users.map(u => ({ _id: u._id, status: u._id.equals(id(8)) ? 'deleting' : 'active', generation: 1 }));

/** The workout $group stage's output before its date-range $match (credit filter applied). */
const groups = (() => {
  const seen = new Map<string, { userId: Types.ObjectId; day: string; firstAt: Date }>();
  for (const w of workouts) {
    if (w.status !== 'completed' || !(w.endedAt instanceof Date)) continue;
    if (w.sets?.length && !w.sets.some(s => s.status === 'completed')) continue;
    const d = (w as { activityDate?: string }).activityDate ?? activityDate(w.endedAt, w.timezone ?? 'UTC');
    const key = `${w.userId}:${d}`, prev = seen.get(key);
    if (!prev || w.endedAt < prev.firstAt) seen.set(key, { userId: w.userId, day: d, firstAt: w.endedAt });
  }
  return [...seen.values()];
})();

const query = (rows: unknown[]) => {
  let out = [...rows];
  const q = { select: () => q, lean: () => q, sort: (s: Record<string, 1 | -1>) => { out.sort((a: any, b: any) => { for (const [k, dir] of Object.entries(s)) { const c = a[k] < b[k] ? -1 : a[k] > b[k] ? 1 : 0; if (c) return c * dir; } return 0; }); return q; }, limit: (n: number) => { out = out.slice(0, n); return q; }, exec: async () => out };
  return q;
};
const iter = (rows: unknown[]) => ({ async *[Symbol.asyncIterator]() { yield* rows; } });

function service() {
  const db = { collection: (name: string) => ({
    find: (filter: Record<string, unknown>) => {
      if (name === 'account_lifecycle') return iter(lifecycle.filter(r => r.status === 'active'));
      if (name === 'activity') return iter(activity.filter(r => r.state.rankerQuest.penalty.week === filter['state.rankerQuest.penalty.week']));
      throw new Error('unexpected ' + name);
    },
    findOne: async () => ({ _id: 'marker' }),
  }) };
  const snapshotsModel = { db, find: (f: { period: string; boundaryKey: { $lt: string } }) => query(snapshots.filter(s => s.period === f.period && s.creditPolicyVersion === 2 && s.boundaryKey < f.boundaryKey.$lt)) };
  const usersModel = { find: () => query(users.filter(u => u.isActive !== false && (u as { deletedAt?: unknown }).deletedAt == null && u.role !== 'admin')) };
  const settingsModel = { find: () => query(settings.filter(s => s.values.showLeaderboard === false)) };
  const nutritionModel = { find: () => query(nutrition) };
  const workoutsModel = {
    aggregate: async (pipeline: any[]) => {
      const range = pipeline[2]?.$match?.firstAt ?? {};
      return groups.filter(g => (!range.$gte || g.firstAt >= range.$gte) && (!range.$lt || g.firstAt < range.$lt)).map(g => ({ userId: g.userId, day: g.day }));
    },
    find: () => query(workouts.filter(w => w.status === 'completed' && w.sets?.some(s => s.status === 'completed'))),
  };
  return new LeaderboardService(snapshotsModel as never, usersModel as never, settingsModel as never, nutritionModel as never, workoutsModel as never);
}

describe.skipIf(!process.env.DUMP_FIXTURES)('dump leaderboard fixtures', () => {
  it('writes Render answers per caller and period', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    const cases = [];
    for (const period of ['week', 'month', 'all'] as LeaderboardPeriod[]) for (const caller of [1, 2, 3, 4, 5, 6, 9]) {
      cases.push({ period, caller: String(id(caller)), board: JSON.parse(JSON.stringify(await service().get(String(id(caller)), period, false))) });
    }
    vi.useRealTimers();
    writeFileSync(new URL('leaderboard.json', DIR), JSON.stringify({ now: NOW, users, settings, workouts, nutrition, snapshots, activity, lifecycle, groups, cases }));
  });
});
