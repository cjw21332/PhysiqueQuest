import { mealMissionGoal, mealMissionPoints } from '../activity/meal-mission.js';
import { savedScanMealDates } from '../nutrition/saved-scan-meals.js';
import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { User } from '../auth/schemas/user.schema.js';
import { Settings } from '../settings/schemas/settings.schema.js';
import { Nutrition } from '../nutrition/schemas/nutrition.schema.js';
import { WorkoutSession } from '../workouts/schemas/workout-session.schema.js';
import { LeaderboardSnapshot } from './schemas/leaderboard-snapshot.schema.js';
import { workoutCreditFilter, WORKOUT_CREDIT_POINTS } from '../workouts/workout-contract.js';
import { personalRecordDays } from '../workouts/personal-records.js';
import { AccountLifecycleFence } from '../privacy/account-lifecycle-fence.js';
import { advanceRankerState, applyPenalties, assignRankerQuests, shiftWeek, type RankerState, type TableRow } from './ranker-quest.js';

export type LeaderboardPeriod = 'week' | 'month' | 'all';
/** The competition week (Monday 00:00 UTC) as YYYY-MM-DD; ranker quests and penalties are keyed by it. */
export const leaderboardWeek = (now = new Date()) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - (now.getUTCDay() + 6) % 7)).toISOString().slice(0, 10);

const PERIODS: LeaderboardPeriod[] = ['week', 'month', 'all'];

// Workout, meal and water points mirror the daily missions. A personal-record day adds 150 here and in XP;
// the daily "beat a previous best" bonus card (75) is a separate, display-only reward.
const WORKOUT_POINTS = WORKOUT_CREDIT_POINTS;

const WATER_DAY_POINTS = 40;

/** Points per user, plus the last day each one scored (YYYY-MM-DD), used to break ties. */
type ScoredPoints = Map<string, number> & { lastDay?: Map<string, string> };

/** Most points first; on equal points, whoever reached that total on an earlier day; then name, then id so every rank is distinct. */
function standingOrder(lastDay?: Map<string, string>) {
  return (a: { userId: string; name: string; points: number }, b: { userId: string; name: string; points: number }) =>
    b.points - a.points
    || (a.points > 0 ? (lastDay?.get(a.userId) ?? '9999-99-99').localeCompare(lastDay?.get(b.userId) ?? '9999-99-99') : 0)
    || a.name.localeCompare(b.name) || a.userId.localeCompare(b.userId);
}

export interface Standing {
  userId: string;
  name: string;
  points: number;
  rank: number;
  movement: number | 'same';
  isCurrentUser: boolean;
  /** Lost last week's ranker quest; shown for this week only. */
  fallen?: boolean;
}

@Injectable()
export class LeaderboardService {
  private readonly logger = new Logger(LeaderboardService.name);

  constructor(
    @InjectModel(LeaderboardSnapshot.name) private readonly snapshots: Model<LeaderboardSnapshot>,
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(Settings.name) private readonly settings: Model<Settings>,
    @InjectModel(Nutrition.name) private readonly nutrition: Model<Nutrition>,
    @InjectModel(WorkoutSession.name) private readonly workouts: Model<WorkoutSession>,
  ) {}

  async get(userId: string, period: LeaderboardPeriod, capture = true) {
    if (!PERIODS.includes(period)) throw new BadRequestException('Period must be week, month, or all');
    const now = new Date();
    const start = this.periodStart(period, now);
    const boundaryKey = this.boundaryKey(period, start);
    const generations = new Map<string, number>();
    for await (const row of this.snapshots.db.collection('account_lifecycle').find({ status: 'active' }, { projection: { generation: 1 } })) {
      if (row.generation === undefined || Number.isSafeInteger(row.generation)) generations.set(String(row._id), row.generation ?? 0);
    }

    if (capture) await this.ensureRankerWeek(now).catch(() => this.logger.warn('Ranker quest pass failed'));
    const [raw, hidden, previous, penalties] = await Promise.all([
      this.computePoints(start),
      this.hiddenUsers(),
      this.previousRanks(period, boundaryKey),
      period === 'week' ? this.penalties(boundaryKey) : Promise.resolve(new Map<string, number>()),
    ]);
    const points = applyPenalties(raw, penalties);
    const names = await this.names();

    const ranked = [...names.entries()]
      .map(([id, name]) => ({ userId: id, name, points: points.get(id) ?? 0 }))
      .sort(standingOrder(raw.lastDay))
      .map((entry, index) => ({ ...entry, rank: index + 1 }));

    if (!ranked.some(entry => entry.userId === userId)) {
      ranked.push({ userId, name: names.get(userId) ?? 'You', points: 0, rank: ranked.length + 1 });
    }

    const toStanding = (entry: { userId: string; name: string; points: number; rank: number }): Standing => {
      const priorRank = previous.get(entry.userId);
      const movement = priorRank === undefined || priorRank === entry.rank ? 'same' : priorRank - entry.rank;
      return { ...entry, movement, isCurrentUser: entry.userId === userId, ...(penalties.has(entry.userId) ? { fallen: true } : {}) };
    };

    const entries = ranked
      .filter(entry => entry.userId === userId || !hidden.has(entry.userId))
      .map(toStanding);
    const self = entries.find(entry => entry.isCurrentUser) ?? toStanding(ranked.find(entry => entry.userId === userId)!);
    const above = entries
      .filter(entry => entry.rank < self.rank)
      .sort((a, b) => b.rank - a.rank)[0];

    if (capture) void this.captureSnapshot(period, boundaryKey, ranked, generations)
      .catch(() => this.logger.warn('Failed to capture leaderboard history snapshot'));

    return {
      period,
      creditPolicyVersion: 2,
      creditPolicy: 'Workout credit is awarded once per training day. Historical totals use this rule too. Competition weeks start Monday at 00:00 UTC.',
      entries,
      self,
      context: above ? { previousName: above.name, pointsBehind: above.points - self.points } : null,
    };
  }

  /** Sum of period points per user from completed workouts, meals, and water; `end` closes a finished week. */
  private async computePoints(start: Date | null, end?: Date): Promise<ScoredPoints> {
    const [workouts, nutrition, recordSessions] = await Promise.all([
      this.workouts.aggregate<{ userId: string; day: string }>([
        { $match: { status: 'completed', endedAt: { $type: 'date' }, ...workoutCreditFilter } },
        { $group: { _id: { userId: '$userId', day: { $ifNull: ['$activityDate', { $dateToString: { date: '$endedAt', format: '%Y-%m-%d', timezone: { $ifNull: ['$timezone', 'UTC'] } } }] } }, firstAt: { $min: '$endedAt' } } },
        ...(start || end ? [{ $match: { firstAt: { ...(start ? { $gte: start } : {}), ...(end ? { $lt: end } : {}) } } }] : []),
        { $project: { _id: 0, userId: '$_id.userId', day: '$_id.day' } },
      ]),
      this.nutrition.find({}).select('userId meals.id meals.date meals.scanSavedAt meals.scanGroupId scanSaveReceipts.key scanSaveReceipts.mealIds water.date water.glasses').lean().exec(),
      this.workouts.find({ status: 'completed', 'sets.status': 'completed' }).select('userId endedAt timezone status sets').lean().exec(),
    ]);

    const points: ScoredPoints = new Map<string, number>();
    const lastDay = new Map<string, string>();
    const add = (id: string, value: number, day: string) => {
      points.set(id, (points.get(id) ?? 0) + value);
      if (day > (lastDay.get(id) ?? '')) lastDay.set(id, day);
    };
    points.lastDay = lastDay;

    for (const workout of workouts) {
      if (workout.day) add(String(workout.userId), WORKOUT_POINTS, workout.day);
    }

    const startDate = start ? start.toISOString().slice(0, 10) : '0000-00-00';
    const endDate = end ? end.toISOString().slice(0, 10) : '9999-99-99';
    const inPeriod = (date: string) => date >= startDate && date < endDate;
    for (const [id, days] of personalRecordDays(recordSessions)) for (const day of days) if (inPeriod(day)) add(id, 150, day);
    for (const record of nutrition as { userId: unknown; meals?: { id?: string; date: string; scanSavedAt?: Date | string; scanGroupId?: string }[]; scanSaveReceipts?: { key: string; mealIds: string[] }[]; water?: { date: string; glasses: number }[] }[]) {
      const id = String(record.userId);
      const mealDays = new Map<string, number>();
      for (const date of savedScanMealDates(record.meals ?? [], record.scanSaveReceipts)) {
        mealDays.set(date, (mealDays.get(date) ?? 0) + 1);
      }
      for (const [date, count] of mealDays) {
        const earned = mealMissionPoints(count, mealMissionGoal(date, mealDays));
        if (inPeriod(date) && earned > 0) add(id, earned, date);
      }
      for (const entry of record.water ?? []) if (entry.date && inPeriod(entry.date) && entry.glasses >= 8) add(id, WATER_DAY_POINTS, entry.date);
    }
    return points;
  }

  /** Ranker penalties that apply to one competition week, by user. */
  private async penalties(week: string): Promise<Map<string, number>> {
    const penalties = new Map<string, number>();
    for await (const row of this.snapshots.db.collection('activity').find({ 'state.rankerQuest.penalty.week': week }, { projection: { userId: 1, 'state.rankerQuest.penalty': 1 } })) {
      const points = Number((row.state as { rankerQuest?: RankerState } | undefined)?.rankerQuest?.penalty?.points);
      if (points > 0) penalties.set(String(row.userId), points);
    }
    return penalties;
  }

  /** The final table of a finished competition week, ranked exactly like the live board. */
  private async weekTable(week: string): Promise<{ table: TableRow[]; hidden: Set<string> }> {
    const start = new Date(`${week}T00:00:00Z`), end = new Date(`${shiftWeek(week, 1)}T00:00:00Z`);
    const [raw, hidden, penalties, names] = await Promise.all([this.computePoints(start, end), this.hiddenUsers(), this.penalties(week), this.names()]);
    const points = applyPenalties(raw, penalties);
    const table = [...names.entries()].map(([userId, name]) => ({ userId, name, points: points.get(userId) ?? 0 }))
      .sort(standingOrder(raw.lastDay))
      .map((entry, index) => ({ ...entry, rank: index + 1 }));
    return { table, hidden };
  }

  /**
   * Once per competition week, for everyone at once: judge last week's ranker quests against last week's final table,
   * set penalties for this week, and hand out this week's quests. Each write is compare-and-set on the week, so a
   * second concurrent pass changes nothing. A marker (week key only, no user data) skips the work after it is done.
   */
  async ensureRankerWeek(now = new Date()) {
    const week = leaderboardWeek(now), markers = this.snapshots.db.collection<{ _id: string; at: Date }>('ranker_quest_weeks');
    if (await markers.findOne({ _id: week })) return;
    const previous = shiftWeek(week, -1);
    const { table, hidden } = await this.weekTable(previous);
    const carried: string[] = [];
    for await (const row of this.snapshots.db.collection('activity').find({ 'state.rankerQuest.current.week': { $lt: week } }, { projection: { userId: 1 } })) carried.push(String(row.userId));
    const quests = assignRankerQuests(table, hidden, week);
    const generations = new Map<string, number>();
    for await (const row of this.snapshots.db.collection('account_lifecycle').find({ status: 'active' }, { projection: { generation: 1 } })) {
      if (row.generation === undefined || Number.isSafeInteger(row.generation)) generations.set(String(row._id), row.generation ?? 0);
    }
    const subjects = new Set([...quests.keys(), ...carried]);
    for (const userId of subjects) {
      if (!Types.ObjectId.isValid(userId) || !generations.has(userId)) continue;
      const id = new Types.ObjectId(userId);
      await new AccountLifecycleFence(this.snapshots.db).withActiveWrite(userId, async session => {
        const activity = this.snapshots.db.collection('activity');
        const stored = (await activity.findOne({ userId: id }, { session, projection: { 'state.rankerQuest': 1 } }))?.state?.rankerQuest as RankerState | undefined;
        const next = advanceRankerState(stored, week, table, hidden, userId, quests.get(userId));
        if (next.processedWeek === stored?.processedWeek) return;
        await activity.updateOne({ userId: id, 'state.rankerQuest.processedWeek': { $ne: week } }, { $set: { 'state.rankerQuest': next }, $setOnInsert: { userId: id } }, { upsert: true, session });
      }, generations.get(userId)).catch(error => { if ((error as { code?: number })?.code !== 11000) this.logger.warn('Ranker quest update skipped'); });
    }
    await markers.insertOne({ _id: week, at: new Date() }).catch(() => undefined);
  }

  private async names(): Promise<Map<string, string>> {
    // Admin accounts run the app; they are not competitors, so they are left out of rankings and ranker quests.
    const users = await this.users.find({ isActive: { $ne: false }, deletedAt: null, role: { $ne: 'admin' } }).select('name').lean().exec();
    return new Map((users as { _id: unknown; name?: string }[]).map(user => [String(user._id), user.name ?? 'Athlete']));
  }

  /** Users who turned off leaderboard visibility in privacy settings. */
  private async hiddenUsers(): Promise<Set<string>> {
    const records = await this.settings.find({ 'values.showLeaderboard': false }).select('userId values.showLeaderboard').lean().exec();
    return new Set(
      (records as { userId: unknown; values?: Record<string, unknown> }[])
        .filter(record => record.values?.showLeaderboard === false)
        .map(record => String(record.userId)),
    );
  }

  /** Ranks captured for the most recent boundary before the current one. */
  private async previousRanks(period: LeaderboardPeriod, boundaryKey: string): Promise<Map<string, number>> {
    const snapshot = await this.snapshots.find({ period, creditPolicyVersion: 2, boundaryKey: { $lt: boundaryKey } }).sort({ boundaryKey: -1, rank: 1 }).limit(500).lean().exec();
    if (!snapshot.length) return new Map();
    const latest = (snapshot[0] as { boundaryKey: string }).boundaryKey;
    return new Map(
      (snapshot as { boundaryKey: string; subjectId: unknown; rank: number }[])
        .filter(record => record.boundaryKey === latest)
        .map(record => [String(record.subjectId), record.rank]),
    );
  }

  private async captureSnapshot(period: LeaderboardPeriod, boundaryKey: string, ranked: { userId: string; rank: number; points: number }[], generations: Map<string, number>) {
    if (!ranked.length) return;
    // Every app open lands here: write only ranks that changed, or each open rewrites a row for every user and collides with their requests.
    const stored = await this.snapshots.find({ period, boundaryKey, creditPolicyVersion: 2 }).select('subjectId rank points').lean().exec() as { subjectId: unknown; rank: number; points: number }[];
    const same = new Set(stored.map(row => `${String(row.subjectId)}:${row.rank}:${row.points}`));
    for (const entry of ranked.filter(entry => Types.ObjectId.isValid(entry.userId))) {
      if (!generations.has(entry.userId) || same.has(`${entry.userId}:${entry.rank}:${entry.points}`)) continue;
      await new AccountLifecycleFence(this.snapshots.db).withActiveWrite(entry.userId, async session => this.snapshots.updateOne(
        { period, boundaryKey, subjectId: new Types.ObjectId(entry.userId) },
        { $set: { rank: entry.rank, points: entry.points, creditPolicyVersion: 2 } }, { upsert: true, session },
      ), generations.get(entry.userId)).catch(() => this.logger.warn('Leaderboard snapshot invalidated or unavailable'));
    }
  }

  private periodStart(period: LeaderboardPeriod, now: Date): Date | null {
    if (period === 'all') return null;
    if (period === 'month') return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const day = now.getUTCDay();
    const mondayOffset = (day + 6) % 7;
    const monday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - mondayOffset));
    return monday;
  }

  private boundaryKey(period: LeaderboardPeriod, start: Date | null): string {
    if (period === 'all' || !start) return 'all';
    if (period === 'month') return start.toISOString().slice(0, 7);
    return start.toISOString().slice(0, 10);
  }
}
