import { analyticsPeriod, nutritionSeries, strengthSeries, trainingSeries, type NutritionRow, type Period, type SessionRow, type StrengthRow, type TrainingRow } from './series.js';

/** Where the rows come from: Mongoose on Render, the database holder in the Cloudflare Worker (backend-analytics in workers/api). */
export type AnalyticsSource = {
  workouts<T>(pipeline: Record<string, unknown>[]): Promise<T[]>;
  nutrition<T>(pipeline: Record<string, unknown>[]): Promise<T[]>;
  /** Target muscles by exercise id. */
  muscles(exerciseIds: string[]): Promise<Map<string, string[]>>;
};

const DAY_MS = 86_400_000;
/** This user's completed workouts in the period and the one before it, each with its calendar `day` (as in WorkoutsService.summary). */
function sessionStages(owner: unknown, period: Period): Record<string, unknown>[] {
  // endedAt is an instant and `day` a local date, so the indexed match is two days wider than the exact one below.
  return [
    { $match: { userId: owner, status: 'completed', origin: { $ne: 'recorded-set' }, endedAt: { $gte: new Date(Date.parse(period.previousFrom) - 2 * DAY_MS), $lte: new Date(Date.parse(period.to) + 2 * DAY_MS) } } },
    { $set: { day: { $ifNull: ['$activityDate', { $dateToString: { date: '$endedAt', format: '%Y-%m-%d', timezone: { $ifNull: ['$timezone', period.timezone] } } }] } } },
    { $match: { day: { $gte: period.previousFrom, $lte: period.to } } },
  ];
}
const exerciseName = { $ifNull: [{ $first: { $map: { input: { $filter: { input: '$exercises', as: 'item', cond: { $eq: ['$$item.exerciseId', '$sets.exerciseId'] } } }, as: 'item', in: '$$item.name' } } }, '$sets.exerciseId'] };
const load = { $ifNull: ['$sets.loadKg', 0] };

/** `owner` is the user's ObjectId. */
export function analyticsQueries(source: AnalyticsSource, owner: unknown) {
  /** Normal working sets only, the rule the Exercises screen already uses. */
  async function strength(range?: string, timezone?: string) {
    const period = analyticsPeriod(range, timezone);
    const rows = await source.workouts<StrengthRow>([
      ...sessionStages(owner, period),
      { $unwind: '$sets' },
      { $match: { 'sets.status': 'completed', 'sets.reps': { $gt: 0 }, 'sets.setType': { $in: [null, 'normal'] } } },
      { $group: {
        _id: { exerciseId: '$sets.exerciseId', day: '$day' }, name: { $last: exerciseName },
        topLoadKg: { $max: { $cond: [{ $gt: [load, 0] }, '$sets.loadKg', null] } },
        // Epley, from sets of up to 12 reps, as on the workout screen. A single is its own maximum.
        estimatedOneRepMaxKg: { $max: { $cond: [{ $and: [{ $gt: [load, 0] }, { $lte: ['$sets.reps', 12] }] }, { $cond: [{ $eq: ['$sets.reps', 1] }, '$sets.loadKg', { $multiply: ['$sets.loadKg', { $add: [1, { $divide: ['$sets.reps', 30] }] }] }] }, null] } },
        maxReps: { $max: '$sets.reps' }, totalReps: { $sum: '$sets.reps' },
      } },
      { $project: { _id: 0, exerciseId: '$_id.exerciseId', day: '$_id.day', name: 1, topLoadKg: 1, estimatedOneRepMaxKg: 1, maxReps: 1, totalReps: 1 } },
      { $sort: { day: 1, exerciseId: 1 } },
    ]);
    return strengthSeries(period, rows);
  }

  /** Every completed set except warm-ups. Timed holds count as sets with no volume. */
  async function training(range?: string, timezone?: string) {
    const period = analyticsPeriod(range, timezone);
    const [result] = await source.workouts<{ rows: TrainingRow[]; sessions: SessionRow[] }>([
      ...sessionStages(owner, period),
      { $facet: {
        rows: [
          { $unwind: '$sets' },
          { $match: { 'sets.status': 'completed', 'sets.setType': { $ne: 'warmup' }, $or: [{ 'sets.reps': { $gt: 0 } }, { 'sets.durationSeconds': { $gt: 0 } }] } },
          { $group: { _id: { exerciseId: '$sets.exerciseId', day: '$day', side: { $ifNull: ['$sets.side', null] } }, name: { $last: exerciseName }, volumeKg: { $sum: { $multiply: [load, { $ifNull: ['$sets.reps', 0] }] } }, sets: { $sum: 1 } } },
          { $project: { _id: 0, exerciseId: '$_id.exerciseId', day: '$_id.day', side: '$_id.side', name: 1, volumeKg: 1, sets: 1 } },
          { $sort: { day: 1, exerciseId: 1 } },
        ],
        sessions: [{ $match: { sets: { $elemMatch: { status: 'completed' } } } }, { $group: { _id: '$day', sessions: { $sum: 1 } } }, { $project: { _id: 0, day: '$_id', sessions: 1 } }, { $sort: { day: 1 } }],
      } },
    ]);
    const rows = result?.rows ?? [];
    return trainingSeries(period, rows, result?.sessions ?? [], await source.muscles([...new Set(rows.map(row => row.exerciseId))]));
  }

  async function nutrition(range?: string, timezone?: string) {
    const period = analyticsPeriod(range, timezone);
    const rows = await source.nutrition<NutritionRow>([
      { $match: { userId: owner } },
      { $unwind: '$meals' },
      { $match: { 'meals.date': { $gte: period.previousFrom, $lte: period.to } } },
      { $group: {
        _id: '$meals.date', meals: { $sum: 1 },
        incomplete: { $sum: { $cond: [{ $in: [null, [{ $ifNull: ['$meals.protein', null] }, { $ifNull: ['$meals.carbs', null] }, { $ifNull: ['$meals.fat', null] }]] }, 1, 0] } },
        calories: { $sum: '$meals.calories' }, caloriesKnown: { $sum: { $cond: [{ $isNumber: '$meals.calories' }, 1, 0] } },
        protein: { $sum: '$meals.protein' }, carbs: { $sum: '$meals.carbs' }, fat: { $sum: '$meals.fat' },
      } },
      { $project: { _id: 0, day: '$_id', meals: 1, incomplete: 1, calories: 1, caloriesKnown: 1, protein: 1, carbs: 1, fat: 1 } },
      { $sort: { day: 1 } },
    ]);
    return nutritionSeries(period, rows);
  }

  return { strength, training, nutrition };
}
