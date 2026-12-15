/**
 * Activity-state fixtures for the Cloudflare Worker port, made with the real ActivityService.get.
 *   DUMP_FIXTURES=1 npx vitest run scripts/activity-fixtures.spec.ts   → workers/api/test/fixtures/activity.json
 * The service's collaborators answer as Render's would over one dataset: the nutrition read, the training log and
 * the personal-record/training-today helpers use the real pure functions; the two Atlas aggregations (credit history,
 * lift summary) and the leaderboard boards are dumped as given, and the Worker test feeds it the same values.
 */
import { describe, it, vi } from 'vitest';
import { writeFileSync } from 'node:fs';
import { Types } from 'mongoose';
import { ActivityService } from '../src/activity/activity.service.js';
import { personalRecordDays, trainingToday } from '../src/workouts/personal-records.js';
import { activityDate } from '../src/workouts/workout-contract.js';

const DIR = new URL('../../workers/api/test/fixtures/', import.meta.url);
const NOW = new Date('2026-12-16T10:00:00.000Z');
const id = (n: number) => new Types.ObjectId(n.toString(16).padStart(24, '0'));
const at = (d: string, h = 12) => new Date(`${d}T${String(h).padStart(2, '0')}:00:00.000Z`);
const set = (exerciseId: string, loadKg: number, reps = 5, extra: Record<string, unknown> = {}) => ({ exerciseId, loadKg, reps, status: 'completed', ...extra });

const users = [{ _id: id(1), createdAt: at('2026-10-01') }, { _id: id(2), createdAt: at('2026-12-10') }, { _id: id(3), createdAt: at('2026-11-01') }];
const profiles = [
  { userId: id(1), days: ['Monday', 'Wednesday', 'Friday'], height: '180', heightUnit: 'cm', weight: '80', weightUnit: 'kg', activity: 'Active' },
  { userId: id(3), days: ['Tuesday'], height: '5', heightInches: '6', heightUnit: 'ft & in.', weight: '150', weightUnit: 'lbs', activity: 'Light' },
];
const workouts = [
  { userId: id(1), status: 'completed', startedAt: at('2026-12-07', 6), endedAt: at('2026-12-07', 7), timezone: 'UTC', routineName: 'Push', exercises: [{ exerciseId: 'bench', name: 'Bench' }], sets: [set('bench', 60), set('bench', 20, 10, { setType: 'warmup' })] },
  { userId: id(1), status: 'completed', startedAt: at('2026-12-14', 9), endedAt: at('2026-12-14', 10), timezone: 'UTC', routineName: 'Push', exercises: [{ exerciseId: 'bench', name: 'Bench' }], sets: [set('bench', 65)] },
  { userId: id(1), status: 'completed', startedAt: at('2026-12-15', 6), endedAt: at('2026-12-15', 7), timezone: 'UTC', routineName: 'Legs', exercises: [{ exerciseId: 'squat', name: 'Squat' }], sets: [set('squat', 100, 3), set('squat', 100, 4)] },
  { userId: id(1), status: 'active', startedAt: at('2026-12-16', 9), timezone: 'UTC', sets: [set('bench', 70, 3)] },
  { userId: id(3), status: 'completed', startedAt: at('2026-12-15', 1), endedAt: at('2026-12-15', 2), timezone: 'Asia/Manila', routineName: 'Full', exercises: [], sets: [set('row', 40, 8)] },
];
const meal = (mid: string, date: string, macros: Record<string, number | null> = { protein: 50, carbs: 80, fat: 25 }) => ({ id: mid, date, scanSavedAt: at(date), ...macros });
const nutrition = [
  { userId: id(1), meals: [meal('m1', '2026-12-15'), meal('m2', '2026-12-15'), meal('m3', '2026-12-15'), meal('m4', '2026-12-16', { protein: 150, carbs: 250, fat: 80 }), meal('m5', '2026-12-16', { protein: null, carbs: 10, fat: 1 }), { id: 'manual', date: '2026-12-16', protein: 5, carbs: 5, fat: 5 }],
    scanSaveReceipts: [{ key: 'r1', mealIds: ['m1', 'm2'] }], water: [{ date: '2026-12-15', glasses: 8 }, { date: '2026-12-16', glasses: 3 }, { date: '2026-12-14', glasses: 0 }] },
  { userId: id(3), meals: [meal('c1', '2026-12-16')], water: [{ date: '2026-12-16', glasses: 9 }] },
];
const activity = [
  { userId: id(1), state: { timezone: 'Asia/Manila', questChain: { version: 3, completed: 2, xp: 120, quests: [], recent: [{ title: 'Old', points: 60, completedAt: '2026-12-01T00:00:00.000Z' }] },
    rankerQuest: { processedWeek: '2026-12-14', current: { week: '2026-12-14', tier: 'climb', startRank: 4, startPoints: 100, targetRank: 2, rivalId: String(id(3)) }, results: [{ week: '2026-12-07', tier: 'podium', outcome: 'won', finalRank: 2 }], completions: 1, streak: 1, bestStreak: 1 } } },
  { userId: id(3), state: {} },
];
const entry = (n: number, name: string, points: number, rank: number, self: number) => ({ userId: String(id(n)), name, points, rank, movement: 'same', isCurrentUser: n === self });
const boards = (self: number) => ({
  all: { period: 'all', creditPolicyVersion: 2, creditPolicy: 'x', entries: [entry(1, 'Ana', 900, 1, self), entry(3, 'Cy', 400, 2, self)], self: entry(self, self === 1 ? 'Ana' : 'Cy', self === 1 ? 900 : 400, self === 1 ? 1 : 2, self), context: null },
  week: { period: 'week', creditPolicyVersion: 2, creditPolicy: 'x', entries: [entry(3, 'Cy', 300, 1, self), entry(1, 'Ana', 250, 2, self)], self: entry(self, self === 1 ? 'Ana' : 'Cy', self === 1 ? 250 : 300, self === 1 ? 2 : 1, self), context: null },
});

const own = <T extends { userId: Types.ObjectId }>(rows: T[], userId: string) => rows.filter(r => String(r.userId) === userId);
/** WorkoutsService.creditHistory's aggregation output for one user (credit-earning completed sessions per activity day). */
const credit = (userId: string, timezone: string) => {
  const days = new Map<string, { status: 'completed'; endedAt: Date; activityDate: string; earlyBird: boolean }>();
  for (const w of own(workouts, userId)) {
    if (w.status !== 'completed' || !w.endedAt || (w.sets.length && !w.sets.some(s => s.status === 'completed'))) continue;
    const day = activityDate(w.endedAt, w.timezone ?? timezone), hour = Number(new Intl.DateTimeFormat('en-US', { timeZone: timezone, hour: 'numeric', hourCycle: 'h23' }).format(w.endedAt));
    const prev = days.get(day);
    days.set(day, { status: 'completed', activityDate: day, endedAt: prev && prev.endedAt > w.endedAt ? prev.endedAt : w.endedAt, earlyBird: (prev?.earlyBird ?? false) || (hour >= 5 && hour < 9) });
  }
  return [...days.values()];
};
/** WorkoutsService.summary's result for one user (only personalRecords[].loadKg is read here). */
const summary = (userId: string) => ({ trainingDates: [], personalRecords: own(workouts, userId).flatMap(w => w.sets.map(s => ({ exerciseId: s.exerciseId, loadKg: s.loadKg }))), policyVersion: 2 });

function service(caller: number) {
  const q = (value: unknown) => { const chain = { select: () => chain, lean: () => chain, exec: async () => value, catch: () => chain }; return chain; };
  const model = { findOne: (f: { userId: Types.ObjectId }) => ({ exec: async () => activity.find(a => a.userId.equals(f.userId)) ?? null }), db: {} };
  const nutritionService = { read: async (userId: string) => {
    const doc = own(nutrition, userId)[0];
    return doc ? JSON.parse(JSON.stringify({ _id: undefined, userId: doc.userId, meals: doc.meals.map(m => ({ id: m.id, date: m.date, scanSavedAt: (m as { scanSavedAt?: Date }).scanSavedAt, protein: m.protein, carbs: m.carbs, fat: m.fat })), scanSaveReceipts: doc.scanSaveReceipts, water: doc.water })) : { meals: [], water: [] };
  } };
  const workoutsService = {
    creditHistory: async (userId: string, timezone: string) => credit(userId, timezone),
    personalRecordDays: async (userId: string, timezone: string) => [...(personalRecordDays(own(workouts, userId).filter(w => w.status === 'completed') as never, timezone).get(userId) ?? [])],
    summary: async (userId: string) => summary(userId),
    trainingToday: async (userId: string, timezone: string, today: string) => trainingToday(own(workouts, userId).filter(w => w.status === 'active' || w.status === 'completed') as never, timezone, today),
    trainingLog: async (userId: string) => own(workouts, userId).filter(w => w.status === 'completed' && w.endedAt).sort((a, b) => +a.endedAt! - +b.endedAt!),
  };
  const leaderboard = { ensureRankerWeek: async () => undefined, get: async (_u: string, period: 'all' | 'week') => boards(caller)[period] };
  const usersModel = { findById: (userId: string) => q(users.find(u => String(u._id) === userId) ?? null) };
  const profilesModel = { findOne: (f: { userId: Types.ObjectId }) => q(profiles.find(p => p.userId.equals(f.userId)) ?? null) };
  return new ActivityService(model as never, nutritionService as never, workoutsService as never, leaderboard as never, usersModel as never, profilesModel as never);
}

describe.skipIf(!process.env.DUMP_FIXTURES)('dump activity fixtures', () => {
  it('writes Render answers per caller and requested timezone', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    const cases = [];
    for (const caller of [1, 2, 3]) for (const timezone of [undefined, 'Asia/Manila', 'Not/AZone']) {
      cases.push({ caller: String(id(caller)), timezone: timezone ?? null, state: JSON.parse(JSON.stringify(await service(caller).get(String(id(caller)), timezone))) });
    }
    vi.useRealTimers();
    const credits = Object.fromEntries([1, 2, 3].flatMap(n => ['UTC', 'Asia/Manila'].map(tz => [`${id(n)}|${tz}`, credit(String(id(n)), tz)])));
    const summaries = Object.fromEntries([1, 2, 3].map(n => [String(id(n)), summary(String(id(n)))]));
    writeFileSync(new URL('activity.json', DIR), JSON.stringify({ now: NOW, users, profiles, workouts, nutrition, activity, boards: { [String(id(1))]: boards(1), [String(id(2))]: boards(2), [String(id(3))]: boards(3) }, credits, summaries, cases }));
  });
});
