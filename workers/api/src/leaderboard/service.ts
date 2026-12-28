// Port of backend leaderboard/leaderboard.service.ts (LeaderboardService.get, computePoints, ensureRankerWeek,
// captureSnapshot) against the Worker's Db interface. It runs inside MongoHolder (src/holder.ts), whose CPU budget
// is its own: on the Free plan the scans and scoring would not fit the 10 ms a Worker request gets.
// Mongoose-only behaviour reproduced: `.lean()` reads (no defaults), LeaderboardSnapshot `timestamps: true`.
import { ObjectId } from 'bson';
import type { Db, Doc, FencedOp } from '../db';
import { defineModel } from '../model';
import { mealMissionGoal, mealMissionPoints } from '../activity/meal-mission';
import { savedScanMealDates } from '../nutrition/saved-scan-meals';
import { workoutCreditFilter, WORKOUT_CREDIT_POINTS } from '../workouts/contract';
import { personalRecordDays } from '../workouts/personal-records';
import { advanceRankerState, applyPenalties, assignRankerQuests, shiftWeek, type RankerState, type TableRow } from './ranker-quest';

export type LeaderboardPeriod = 'week' | 'month' | 'all';
/** The competition week (Monday 00:00 UTC) as YYYY-MM-DD; ranker quests and penalties are keyed by it. */
export const leaderboardWeek = (now = new Date()) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - (now.getUTCDay() + 6) % 7)).toISOString().slice(0, 10);

export const PERIODS: LeaderboardPeriod[] = ['week', 'month', 'all'];
const WORKOUT_POINTS = WORKOUT_CREDIT_POINTS;
const WATER_DAY_POINTS = 40;
const Snapshot = defineModel({ defaults: {} }); // LeaderboardSnapshot: timestamps, no defaults

type ScoredPoints = Map<string, number> & { lastDay?: Map<string, string> };

function standingOrder(lastDay?: Map<string, string>) {
  return (a: { userId: string; name: string; points: number }, b: { userId: string; name: string; points: number }) =>
    b.points - a.points
    || (a.points > 0 ? (lastDay?.get(a.userId) ?? '9999-99-99').localeCompare(lastDay?.get(b.userId) ?? '9999-99-99') : 0)
    || a.name.localeCompare(b.name) || a.userId.localeCompare(b.userId);
}

export interface Standing { userId: string; name: string; points: number; rank: number; movement: number | 'same'; isCurrentUser: boolean; fallen?: boolean }
export type Board = { period: LeaderboardPeriod; creditPolicyVersion: 2; creditPolicy: string; entries: Standing[]; self: Standing; context: { previousName: string; pointsBehind: number } | null };

const warn = (message: string) => console.warn(message);

type PublicStanding = Omit<Standing, 'isCurrentUser'>;
type Ranked = { userId: string; name: string; points: number; rank: number };
/** One computed board. `rows` holds only what every member may see; the rest stays with the request that computed it. */
type Computed = { rows: PublicStanding[]; ranked: Ranked[]; standing: (entry: Ranked) => PublicStanding };

/** Everybody asks for the same board, so the holder keeps the last one this long. */
const BOARD_MS = 5_000;
// shortcut: a rank that moved within this time before a week ends, with no visit after it, keeps its older snapshot
// (only the up/down arrow of the next week reads it). Lower it if the arrows ever need to be exact.
const CAPTURE_EVERY_MS = 5 * 60_000;

/**
 * What one MongoHolder remembers between requests: the public rows of each board (never a hidden member's points) and
 * whether this week's ranker pass is done. `drop()` runs after every committed write that can move points.
 */
export function boardMemory() {
  const boards = new Map<LeaderboardPeriod, { boundaryKey: string; until: number; rows: Promise<PublicStanding[]> }>();
  return {
    boards,
    captured: new Map<string, number>(),
    week: null as { week: string; pass: Promise<void> } | null,
    drop: () => boards.clear(),
  };
}

/** Whether these committed steps can change what a board shows. Saving sets inside an unfinished workout cannot. */
export const movesBoard = (ops: FencedOp[]) => ops.some(o => {
  if (o.op === 'findOne') return false;
  if (o.coll !== 'workout_sessions') return ['nutrition', 'settings', 'users'].includes(o.coll);
  const set = 'update' in o && !Array.isArray(o.update) ? { ...(o.update.$setOnInsert as Doc | undefined), ...(o.update.$set as Doc | undefined) } : {};
  return ('doc' in o ? o.doc.status : set.status ?? o.filter.status) !== 'active';
});

export function leaderboardService(db: Db, memory = boardMemory()) {
  /** `lastCapture`: the latest fire-and-forget snapshot write, so tests (and the holder) can wait for it. */
  const service = { lastCapture: Promise.resolve() as Promise<unknown>, get, ensureRankerWeek };

  async function activeGenerations() {
    const generations = new Map<string, number>();
    for (const row of await db.collection('account_lifecycle').find({ status: 'active' }, { projection: { generation: 1 } })) {
      if (row.generation === undefined || Number.isSafeInteger(row.generation)) generations.set(String(row._id), (row.generation as number | undefined) ?? 0);
    }
    return generations;
  }

  async function get(userId: string, period: LeaderboardPeriod, capture = true): Promise<Board> {
    const now = new Date();
    const start = periodStart(period, now);
    const boundaryKey = boundaryKeyOf(period, start);
    if (capture) await ensureRankerWeek(now).catch(() => warn('Ranker quest pass failed'));

    const held = memory.boards.get(period);
    let mine: Computed | undefined;
    let rows: PublicStanding[];
    if (held && held.boundaryKey === boundaryKey && now.getTime() < held.until) rows = await held.rows;
    else {
      const computing = compute(period, start, boundaryKey, now, capture);
      const entry = { boundaryKey, until: now.getTime() + BOARD_MS, rows: computing.then(board => board.rows) };
      memory.boards.set(period, entry);
      // A failed board is not kept.
      entry.rows.catch(() => { if (memory.boards.get(period) === entry) memory.boards.delete(period); });
      mine = await computing;
      rows = mine.rows;
    }
    // Hidden members, admins and brand-new accounts are not among the public rows: theirs is computed for them alone.
    if (!rows.some(row => row.userId === userId)) {
      const { ranked, standing } = mine ?? await compute(period, start, boundaryKey, now, false);
      const own = ranked.find(entry => entry.userId === userId) ?? { userId, name: 'You', points: 0, rank: ranked.length + 1 };
      rows = [...rows.filter(row => row.rank < own.rank), standing(own), ...rows.filter(row => row.rank > own.rank)];
    }
    const entries = rows.map(({ fallen, ...row }): Standing => ({ ...row, isCurrentUser: row.userId === userId, ...(fallen ? { fallen } : {}) }));
    const self = entries.find(entry => entry.isCurrentUser)!;
    const above = entries.filter(entry => entry.rank < self.rank).sort((a, b) => b.rank - a.rank)[0];

    return {
      period, creditPolicyVersion: 2,
      creditPolicy: 'Workout credit is awarded once per training day. Historical totals use this rule too. Competition weeks start Monday at 00:00 UTC.',
      entries, self, context: above ? { previousName: above.name, pointsBehind: above.points - self.points } : null,
    };
  }

  async function compute(period: LeaderboardPeriod, start: Date | null, boundaryKey: string, now: Date, capture: boolean): Promise<Computed> {
    // The all-time board has no earlier period, so its snapshots are never read (previousRanks) and none are written.
    const key = `${period}:${boundaryKey}`;
    const due = capture && period !== 'all' && now.getTime() - (memory.captured.get(key) ?? 0) >= CAPTURE_EVERY_MS;
    if (due) memory.captured.set(key, now.getTime());
    const generations = due ? await activeGenerations() : null;
    const [raw, hidden, previous, penalties, names] = await Promise.all([
      computePoints(start), hiddenUsers(), period === 'all' ? new Map<string, number>() : previousRanks(period, boundaryKey),
      period === 'week' ? penaltiesFor(boundaryKey) : new Map<string, number>(), namesOf(),
    ]);
    const points = applyPenalties(raw, penalties);
    const ranked = [...names.entries()]
      .map(([id, name]) => ({ userId: id, name, points: points.get(id) ?? 0 }))
      .sort(standingOrder(raw.lastDay))
      .map((entry, index) => ({ ...entry, rank: index + 1 }));
    if (generations) service.lastCapture = captureSnapshot(period, boundaryKey, ranked, generations).catch(() => { memory.captured.delete(key); warn('Failed to capture leaderboard history snapshot'); });

    const standing = (entry: Ranked): PublicStanding => {
      const priorRank = previous.get(entry.userId);
      return { ...entry, movement: priorRank === undefined || priorRank === entry.rank ? 'same' : priorRank - entry.rank, ...(penalties.has(entry.userId) ? { fallen: true } : {}) };
    };
    return { rows: ranked.filter(entry => !hidden.has(entry.userId)).map(standing), ranked, standing };
  }

  async function computePoints(start: Date | null, end?: Date): Promise<ScoredPoints> {
    const [workouts, nutrition, recordSessions] = await Promise.all([
      db.collection('workout_sessions').aggregate([
        { $match: { status: 'completed', endedAt: { $type: 'date' }, ...workoutCreditFilter } },
        { $group: { _id: { userId: '$userId', day: { $ifNull: ['$activityDate', { $dateToString: { date: '$endedAt', format: '%Y-%m-%d', timezone: { $ifNull: ['$timezone', 'UTC'] } } }] } }, firstAt: { $min: '$endedAt' } } },
        ...(start || end ? [{ $match: { firstAt: { ...(start ? { $gte: start } : {}), ...(end ? { $lt: end } : {}) } } }] : []),
        { $project: { _id: 0, userId: '$_id.userId', day: '$_id.day' } },
      ]),
      db.collection('nutrition').find({}, { projection: { userId: 1, 'meals.id': 1, 'meals.date': 1, 'meals.scanSavedAt': 1, 'meals.scanGroupId': 1, 'scanSaveReceipts.key': 1, 'scanSaveReceipts.mealIds': 1, 'water.date': 1, 'water.glasses': 1 } }),
      db.collection('workout_sessions').find({ status: 'completed', 'sets.status': 'completed' }, { projection: { userId: 1, endedAt: 1, timezone: 1, status: 1, sets: 1 } }),
    ]);

    const points: ScoredPoints = new Map<string, number>();
    const lastDay = new Map<string, string>();
    const add = (id: string, value: number, day: string) => {
      points.set(id, (points.get(id) ?? 0) + value);
      if (day > (lastDay.get(id) ?? '')) lastDay.set(id, day);
    };
    points.lastDay = lastDay;
    for (const workout of workouts as { userId: unknown; day?: string }[]) if (workout.day) add(String(workout.userId), WORKOUT_POINTS, workout.day);

    const startDate = start ? start.toISOString().slice(0, 10) : '0000-00-00';
    const endDate = end ? end.toISOString().slice(0, 10) : '9999-99-99';
    const inPeriod = (date: string) => date >= startDate && date < endDate;
    for (const [id, days] of personalRecordDays(recordSessions as never)) for (const day of days) if (inPeriod(day)) add(id, 150, day);
    for (const record of nutrition as { userId: unknown; meals?: { id?: string; date: string; scanSavedAt?: Date | string; scanGroupId?: string }[]; scanSaveReceipts?: { key: string; mealIds: string[] }[]; water?: { date: string; glasses: number }[] }[]) {
      const id = String(record.userId);
      const mealDays = new Map<string, number>();
      for (const date of savedScanMealDates(record.meals ?? [], record.scanSaveReceipts)) mealDays.set(date, (mealDays.get(date) ?? 0) + 1);
      for (const [date, count] of mealDays) {
        const earned = mealMissionPoints(count, mealMissionGoal(date, mealDays));
        if (inPeriod(date) && earned > 0) add(id, earned, date);
      }
      for (const entry of record.water ?? []) if (entry.date && inPeriod(entry.date) && entry.glasses >= 8) add(id, WATER_DAY_POINTS, entry.date);
    }
    return points;
  }

  async function penaltiesFor(week: string): Promise<Map<string, number>> {
    const penalties = new Map<string, number>();
    for (const row of await db.collection('activity').find({ 'state.rankerQuest.penalty.week': week }, { projection: { userId: 1, 'state.rankerQuest.penalty': 1 } })) {
      const points = Number((row.state as { rankerQuest?: RankerState } | undefined)?.rankerQuest?.penalty?.points);
      if (points > 0) penalties.set(String(row.userId), points);
    }
    return penalties;
  }

  async function weekTable(week: string): Promise<{ table: TableRow[]; hidden: Set<string> }> {
    const start = new Date(`${week}T00:00:00Z`), end = new Date(`${shiftWeek(week, 1)}T00:00:00Z`);
    const [raw, hidden, penalties, names] = await Promise.all([computePoints(start, end), hiddenUsers(), penaltiesFor(week), namesOf()]);
    const points = applyPenalties(raw, penalties);
    const table = [...names.entries()].map(([userId, name]) => ({ userId, name, points: points.get(userId) ?? 0 }))
      .sort(standingOrder(raw.lastDay)).map((entry, index) => ({ ...entry, rank: index + 1 }));
    return { table, hidden };
  }

  /**
   * Once per competition week, for everyone at once. Render reads and writes each subject inside one transaction;
   * here the read comes first and the write is a fenced compare-and-set on the week (Render's own filter), so a
   * second concurrent pass changes nothing. E11000 (the upsert colliding on the unique userId) is a skip, as on Render.
   */
  function ensureRankerWeek(now = new Date()): Promise<void> {
    const week = leaderboardWeek(now);
    if (memory.week?.week === week) return memory.week.pass;
    const entry = memory.week = { week, pass: rankerPass(week) };
    entry.pass.catch(() => { if (memory.week === entry) memory.week = null; });
    return entry.pass;
  }

  async function rankerPass(week: string) {
    const markers = db.collection('ranker_quest_weeks');
    if (await markers.findOne({ _id: week })) return;
    const previous = shiftWeek(week, -1);
    const { table, hidden } = await weekTable(previous);
    const carried: string[] = [];
    for (const row of await db.collection('activity').find({ 'state.rankerQuest.current.week': { $lt: week } }, { projection: { userId: 1 } })) carried.push(String(row.userId));
    const quests = assignRankerQuests(table, hidden, week);
    const generations = await activeGenerations();
    const subjects = new Set([...quests.keys(), ...carried]);
    for (const userId of subjects) {
      if (!ObjectId.isValid(userId) || !generations.has(userId)) continue;
      const id = new ObjectId(userId);
      try {
        const stored = ((await db.collection('activity').findOne({ userId: id }, { projection: { 'state.rankerQuest': 1 } }))?.state as { rankerQuest?: RankerState } | undefined)?.rankerQuest;
        const next = advanceRankerState(stored, week, table, hidden, userId, quests.get(userId));
        if (next.processedWeek === stored?.processedWeek) continue;
        await db.fenced(userId, generations.get(userId), [{ op: 'findOneAndUpdate', coll: 'activity', upsert: true,
          filter: { userId: id, 'state.rankerQuest.processedWeek': { $ne: week } }, update: { $set: { 'state.rankerQuest': next }, $setOnInsert: { userId: id } } }]);
      } catch (error) { if ((error as { code?: number })?.code !== 11000 && !String(error).includes('E11000')) warn('Ranker quest update skipped'); }
    }
    await markers.insertOne({ _id: week, at: new Date() }).catch(() => undefined);
    memory.drop();
  }

  async function namesOf(): Promise<Map<string, string>> {
    // Admin accounts run the app; they are not competitors, so they are left out of rankings and ranker quests.
    const users = await db.collection('users').find({ isActive: { $ne: false }, deletedAt: null, role: { $ne: 'admin' } }, { projection: { name: 1 } });
    return new Map(users.map(user => [String(user._id), (user.name as string | undefined) ?? 'Athlete']));
  }

  async function hiddenUsers(): Promise<Set<string>> {
    const records = await db.collection('settings').find({ 'values.showLeaderboard': false }, { projection: { userId: 1, 'values.showLeaderboard': 1 } });
    return new Set(records.filter(record => (record.values as Doc | undefined)?.showLeaderboard === false).map(record => String(record.userId)));
  }

  async function previousRanks(period: LeaderboardPeriod, boundaryKey: string): Promise<Map<string, number>> {
    const snapshot = await db.collection('leaderboard_snapshots').find({ period, creditPolicyVersion: 2, boundaryKey: { $lt: boundaryKey } }, { sort: { boundaryKey: -1, rank: 1 }, limit: 500 });
    if (!snapshot.length) return new Map();
    const latest = snapshot[0].boundaryKey;
    return new Map(snapshot.filter(record => record.boundaryKey === latest).map(record => [String(record.subjectId), record.rank as number]));
  }

  /** Model.updateOne upsert per ranked user, each in its own fence: Mongoose adds updatedAt, and createdAt on insert. */
  async function captureSnapshot(period: LeaderboardPeriod, boundaryKey: string, ranked: { userId: string; rank: number; points: number }[], generations: Map<string, number>) {
    // Only ranks that changed: rewriting every user on every app open collides with their requests and keeps the holder awake.
    const stored = await db.collection('leaderboard_snapshots').find({ period, boundaryKey, creditPolicyVersion: 2 }, { projection: { subjectId: 1, rank: 1, points: 1 } });
    const same = new Set(stored.map(row => `${String(row.subjectId)}:${row.rank}:${row.points}`));
    for (const entry of ranked.filter(entry => ObjectId.isValid(entry.userId))) {
      if (!generations.has(entry.userId) || same.has(`${entry.userId}:${entry.rank}:${entry.points}`)) continue;
      const result = await db.fenced(entry.userId, generations.get(entry.userId), [{ op: 'findOneAndUpdate', coll: 'leaderboard_snapshots', upsert: true,
        filter: { period, boundaryKey, subjectId: new ObjectId(entry.userId) },
        update: Snapshot.upsert({ $set: { rank: entry.rank, points: entry.points, creditPolicyVersion: 2 } }, 'updateOne') }]).catch(() => null);
      if (!result?.ok) warn('Leaderboard snapshot invalidated or unavailable');
    }
  }

  return service;
}

function periodStart(period: LeaderboardPeriod, now: Date): Date | null {
  if (period === 'all') return null;
  if (period === 'month') return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const mondayOffset = (now.getUTCDay() + 6) % 7;
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - mondayOffset));
}

function boundaryKeyOf(period: LeaderboardPeriod, start: Date | null): string {
  if (period === 'all' || !start) return 'all';
  if (period === 'month') return start.toISOString().slice(0, 7);
  return start.toISOString().slice(0, 10);
}
