import { BadRequestException } from '@nestjs/common';
import { activityDate, shiftCalendarDate } from '../workouts/workout-contract.js';
import { primaryMuscle, type Pattern } from './muscles.js';

// 90D and 1Y are whole weeks (91 and 364 days), so every bar covers seven days and the previous period is equally long.
const RANGES = { '7D': { days: 7, step: 1 }, '30D': { days: 30, step: 1 }, '90D': { days: 91, step: 7 }, '1Y': { days: 364, step: 7 } } as const;
export type AnalyticsRange = keyof typeof RANGES;
export type Period = { range: AnalyticsRange; timezone: string; bucket: 'day' | 'week'; from: string; to: string; previousFrom: string; starts: string[] };

export function analyticsPeriod(range = '30D', timezone = 'UTC', now = new Date()): Period {
  if (!Object.hasOwn(RANGES, range)) throw new BadRequestException('Choose 7D, 30D, 90D or 1Y.');
  try { new Intl.DateTimeFormat('en', { timeZone: timezone }); } catch { throw new BadRequestException('Timezone is invalid'); }
  const { days, step } = RANGES[range as AnalyticsRange], to = activityDate(now, timezone), from = shiftCalendarDate(to, 1 - days);
  return { range: range as AnalyticsRange, timezone, bucket: step === 1 ? 'day' : 'week', from, to, previousFrom: shiftCalendarDate(from, -days),
    starts: Array.from({ length: days / step }, (_, index) => shiftCalendarDate(from, index * step)) };
}
/** The start of the bucket holding `day`. Dates are YYYY-MM-DD, so text order is date order. */
const bucketOf = (period: Period, day: string) => period.starts.findLast(start => start <= day)!;
const round = (value: number, places = 1) => Math.round(value * 10 ** places) / 10 ** places;
const share = (value: number, total: number) => total > 0 ? round(value / total * 100) : 0;
const header = ({ range, timezone, bucket, from, to }: Period) => ({ range, timezone, bucket, from, to });

export type StrengthRow = { exerciseId: string; name: string; day: string; topLoadKg: number | null; estimatedOneRepMaxKg: number | null; maxReps: number; totalReps: number };
const highest = (a: number | null, b: number | null) => a === null ? b : b === null ? a : Math.max(a, b);

/** Only buckets with logged sets: a rest week is a gap in a strength curve, not a lift of zero. */
export function strengthSeries(period: Period, rows: StrengthRow[]) {
  type Point = Omit<StrengthRow, 'exerciseId' | 'name' | 'day'> & { date: string };
  const exercises = new Map<string, { exerciseId: string; name: string; days: number; previousBest: number | null; points: Map<string, Point> }>();
  for (const { exerciseId, name, day, ...row } of [...rows].sort((a, b) => a.day.localeCompare(b.day))) {
    const item = exercises.get(exerciseId) ?? { exerciseId, name, days: 0, previousBest: null, points: new Map<string, Point>() };
    exercises.set(exerciseId, item);
    item.name = name;
    if (day < period.from) { item.previousBest = highest(item.previousBest, row.estimatedOneRepMaxKg); continue; }
    item.days++;
    const date = bucketOf(period, day), seen = item.points.get(date);
    item.points.set(date, seen ? { date, topLoadKg: highest(seen.topLoadKg, row.topLoadKg), estimatedOneRepMaxKg: highest(seen.estimatedOneRepMaxKg, row.estimatedOneRepMaxKg), maxReps: Math.max(seen.maxReps, row.maxReps), totalReps: seen.totalReps + row.totalReps } : { date, ...row });
  }
  const tidy = (value: number | null) => value === null ? null : round(value);
  return { ...header(period), exercises: [...exercises.values()].filter(item => item.points.size).sort((a, b) => b.days - a.days || a.name.localeCompare(b.name)).map(item => {
    const points = [...item.points.values()].map(point => ({ ...point, topLoadKg: tidy(point.topLoadKg), estimatedOneRepMaxKg: tidy(point.estimatedOneRepMaxKg) }));
    return { exerciseId: item.exerciseId, name: item.name, days: item.days, bestOneRepMaxKg: points.reduce<number | null>((best, point) => highest(best, point.estimatedOneRepMaxKg), null), previousBestOneRepMaxKg: tidy(item.previousBest), points };
  }) };
}

export type TrainingRow = { exerciseId: string; name: string; day: string; side: 'left' | 'right' | null; volumeKg: number; sets: number };
export type SessionRow = { day: string; sessions: number };

export function trainingSeries(period: Period, rows: TrainingRow[], sessions: SessionRow[], recorded: Map<string, string[]>) {
  const totals = { volumeKg: 0, sets: 0 }, previous = { volumeKg: 0, sets: 0 };
  const buckets = new Map(period.starts.map(start => [start, { start, volumeKg: 0, sets: 0, muscles: new Map<string, { volumeKg: number; sets: number }>() }]));
  const muscles = new Map<string, { volumeKg: number; sets: number; estimated: boolean }>();
  const slugs = new Map<string, { both: number; left: number; right: number }>();
  const patterns: Record<Pattern, number> = { Push: 0, Pull: 0, Legs: 0, Core: 0 };
  const add = (to: { volumeKg: number; sets: number }, row: TrainingRow) => { to.volumeKg += row.volumeKg; to.sets += row.sets; };
  for (const row of rows) {
    if (row.day < period.from) { add(previous, row); continue; }
    const target = primaryMuscle(row.name, recorded.get(row.exerciseId)), muscle = target?.muscle ?? 'Unclassified';
    const bucket = buckets.get(bucketOf(period, row.day))!;
    add(totals, row); add(bucket, row);
    if (!bucket.muscles.has(muscle)) bucket.muscles.set(muscle, { volumeKg: 0, sets: 0 });
    add(bucket.muscles.get(muscle)!, row);
    if (!muscles.has(muscle)) muscles.set(muscle, { volumeKg: 0, sets: 0, estimated: false });
    add(muscles.get(muscle)!, row);
    if (!target) continue;
    if (target.estimated) muscles.get(muscle)!.estimated = true;
    patterns[target.pattern] += row.sets;
    const tally = slugs.get(target.slug) ?? { both: 0, left: 0, right: 0 };
    tally[row.side ?? 'both'] += row.sets;
    slugs.set(target.slug, tally);
  }
  type Region = { slug: string; side: 'left' | 'right' | null; sets: number };
  const map = [...slugs].flatMap(([slug, { both, left, right }]): Region[] => left === right
    ? [{ slug, side: null, sets: both + left + right }]
    : ([['left', both + left], ['right', both + right]] as const).filter(([, sets]) => sets > 0).map(([side, sets]) => ({ slug, side, sets })));
  const busiest = Math.max(0, ...map.map(row => row.sets)), classified = Object.values(patterns).reduce((sum, sets) => sum + sets, 0);
  const count = (current: boolean) => sessions.reduce((sum, row) => (row.day >= period.from) === current ? sum + row.sessions : sum, 0);
  const list = (source: Map<string, { volumeKg: number; sets: number }>) => [...source].map(([muscle, value]) => ({ muscle, ...value, volumeKg: round(value.volumeKg) })).sort((a, b) => b.sets - a.sets || a.muscle.localeCompare(b.muscle));
  return {
    ...header(period),
    totals: { volumeKg: round(totals.volumeKg), sets: totals.sets, sessions: count(true) },
    previous: { volumeKg: round(previous.volumeKg), sets: previous.sets, sessions: count(false) },
    buckets: [...buckets.values()].map(bucket => ({ ...bucket, volumeKg: round(bucket.volumeKg), muscles: list(bucket.muscles) })),
    muscles: list(muscles).map(row => ({ ...row, share: share(row.sets, totals.sets), estimated: muscles.get(row.muscle)!.estimated })),
    // Sets compared with the busiest muscle, 1 to 4. The app records no fatigue or soreness, so this is training load only.
    map: map.sort((a, b) => b.sets - a.sets || a.slug.localeCompare(b.slug)).map(row => ({ ...row, intensity: Math.ceil(row.sets / busiest * 4) })),
    balance: (Object.keys(patterns) as Pattern[]).map(label => ({ label, value: patterns[label], share: share(patterns[label], classified) })),
  };
}

export type NutritionRow = { day: string; meals: number; incomplete: number; calories: number; caloriesKnown: number; protein: number; carbs: number; fat: number };
const KCAL = { protein: 4, carbs: 4, fat: 9 } as const;

export function nutritionSeries(period: Period, rows: NutritionRow[]) {
  const buckets = new Map(period.starts.map(start => [start, { start, calories: 0, meals: 0 }]));
  const current = rows.filter(row => row.day >= period.from), before = rows.filter(row => row.day < period.from);
  for (const row of current) { const bucket = buckets.get(bucketOf(period, row.day))!; bucket.calories += row.calories; bucket.meals += row.meals; }
  // A day with any unknown value is left out, never counted as if the missing part were zero.
  const average = (days: NutritionRow[]) => { const known = days.filter(day => day.caloriesKnown === day.meals); return known.length ? Math.round(known.reduce((sum, day) => sum + day.calories, 0) / known.length) : null; };
  const split = (days: NutritionRow[]) => {
    const grams = { protein: 0, carbs: 0, fat: 0 };
    for (const day of days) if (!day.incomplete) for (const key of ['protein', 'carbs', 'fat'] as const) grams[key] += day[key];
    const total = grams.protein * KCAL.protein + grams.carbs * KCAL.carbs + grams.fat * KCAL.fat;
    return { grams, total };
  };
  const now = split(current), past = split(before);
  return {
    ...header(period),
    loggedDays: current.length, incompleteMeals: current.reduce((sum, row) => sum + row.incomplete, 0),
    averageCalories: average(current), previousAverageCalories: average(before),
    buckets: [...buckets.values()].map(bucket => ({ ...bucket, calories: Math.round(bucket.calories) })),
    split: ([['Protein', 'protein'], ['Carbs', 'carbs'], ['Fat', 'fat']] as const).map(([label, key]) => ({ label, value: round(now.grams[key]), share: share(now.grams[key] * KCAL[key], now.total), previousShare: past.total > 0 ? share(past.grams[key] * KCAL[key], past.total) : null })),
  };
}
