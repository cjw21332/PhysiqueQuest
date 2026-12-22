import { primaryMuscle } from '../src/analytics/muscles.js';
import { analyticsPeriod, nutritionSeries, strengthSeries, trainingSeries } from '../src/analytics/series.js';
import { queryValidationMiddleware } from '../src/common/query-validation.middleware.js';

const now = new Date('2026-12-23T12:00:00Z');
const training = (day: string, exerciseId: string, name: string, sets: number, volumeKg: number, side: 'left' | 'right' | null = null) => ({ day, exerciseId, name, sets, volumeKg, side });

describe('analytics periods', () => {
  it.each([['7D', 7, 'day'], ['30D', 30, 'day'], ['90D', 13, 'week'], ['1Y', 52, 'week']] as const)('%s has %i %s buckets and an equally long previous period', (range, count, bucket) => {
    const period = analyticsPeriod(range, 'UTC', now);
    expect(period.starts).toHaveLength(count);
    expect(period.bucket).toBe(bucket);
    expect(period.starts[0]).toBe(period.from);
    expect(Date.parse(period.to) + 86_400_000 - Date.parse(period.from)).toBe(Date.parse(period.from) - Date.parse(period.previousFrom));
  });
  it('uses the calendar day of the requested timezone', () => {
    expect(analyticsPeriod('7D', 'Asia/Manila', new Date('2026-12-22T17:00:00Z')).to).toBe('2026-12-23');
  });
  it('rejects unknown ranges and timezones', () => {
    for (const range of ['2D', 'toString', '']) expect(() => analyticsPeriod(range, 'UTC', now)).toThrow('Choose 7D');
    expect(() => analyticsPeriod('7D', 'Nowhere/Land', now)).toThrow('Timezone');
  });
});

describe('primary muscle', () => {
  it('prefers recorded targets, then marks name matches as estimated, then gives up', () => {
    expect(primaryMuscle('Bench press', ['pectorals'])).toMatchObject({ muscle: 'Chest', slug: 'chest', estimated: false });
    expect(primaryMuscle('Machine', ['lower back'])).toMatchObject({ slug: 'lower-back' });
    expect(primaryMuscle('Machine', ['abductors'])).toMatchObject({ slug: 'gluteal' });
    expect(primaryMuscle('Lying leg curl', ['Legs'])).toMatchObject({ slug: 'hamstring', estimated: true });
    expect(primaryMuscle('My carry', ['Full body'])).toBeNull();
  });
});

describe('analytics series', () => {
  const period = analyticsPeriod('7D', 'UTC', now);
  it('zero-fills training for a new user', () => {
    const result = trainingSeries(period, [], [], new Map());
    expect(result.buckets).toHaveLength(7);
    expect(result.buckets.every(bucket => bucket.volumeKg === 0 && bucket.sets === 0 && bucket.muscles.length === 0)).toBe(true);
    expect(result).toMatchObject({ totals: { volumeKg: 0, sets: 0, sessions: 0 }, muscles: [], map: [] });
    expect(result.balance.map(row => row.share)).toEqual([0, 0, 0, 0]);
  });
  it('separates periods, muscles and sides, and keeps unknown exercises visible', () => {
    const result = trainingSeries(period, [
      training('2026-12-10', 'bench', 'Bench', 2, 500), training('2026-12-22', 'bench', 'Bench', 4, 1000), training('2026-12-23', 'curl', 'Biceps curl', 1, 100, 'left'), training('2026-12-23', 'x', 'Carry', 1, 50),
    ], [{ day: '2026-12-10', sessions: 1 }, { day: '2026-12-22', sessions: 2 }], new Map([['bench', ['pectorals']]]));
    expect(result.totals).toEqual({ volumeKg: 1150, sets: 6, sessions: 2 });
    expect(result.previous).toEqual({ volumeKg: 500, sets: 2, sessions: 1 });
    expect(result.muscles.map(row => [row.muscle, row.sets, row.estimated])).toEqual([['Chest', 4, false], ['Biceps', 1, true], ['Unclassified', 1, false]]);
    expect(result.map).toEqual([{ slug: 'chest', side: null, sets: 4, intensity: 4 }, { slug: 'biceps', side: 'left', sets: 1, intensity: 1 }]);
    expect(result.balance).toEqual([{ label: 'Push', value: 4, share: 80 }, { label: 'Pull', value: 1, share: 20 }, { label: 'Legs', value: 0, share: 0 }, { label: 'Core', value: 0, share: 0 }]);
  });
  it('leaves rest days out of strength curves and merges days into weeks', () => {
    const row = (day: string, load: number | null, max: number | null) => ({ exerciseId: 'bench', name: 'Bench', day, topLoadKg: load, estimatedOneRepMaxKg: max, maxReps: 8, totalReps: 24 });
    const weekly = analyticsPeriod('90D', 'UTC', now), result = strengthSeries(weekly, [row('2026-08-01', 50, 60), row('2026-12-18', 60, 76), row('2026-12-20', 62.5, 75), row('2026-11-20', null, null)]);
    expect(result.exercises[0]).toMatchObject({ days: 3, bestOneRepMaxKg: 76, previousBestOneRepMaxKg: 60 });
    expect(result.exercises[0].points).toHaveLength(2);
    expect(result.exercises[0].points[0].topLoadKg).toBeNull();
    expect(result.exercises[0].points[1]).toMatchObject({ topLoadKg: 62.5, estimatedOneRepMaxKg: 76, totalReps: 48 });
  });
  it('averages only days with known calories and splits macros by energy', () => {
    const day = (value: string, calories: number, caloriesKnown: number) => ({ day: value, meals: 1, incomplete: caloriesKnown ? 0 : 1, calories, caloriesKnown, protein: 100, carbs: 100, fat: 0 });
    const result = nutritionSeries(period, [day('2026-12-22', 2000, 1), day('2026-12-23', 0, 0)]);
    expect(result).toMatchObject({ averageCalories: 2000, previousAverageCalories: null, incompleteMeals: 1, loggedDays: 2 });
    expect(result.split.map(row => [row.share, row.previousShare])).toEqual([[50, null], [50, null], [0, null]]);
    // One meal without calories hides the day's real total, so that day must not lower the average.
    expect(nutritionSeries(period, [day('2026-12-22', 2000, 1), { ...day('2026-12-23', 300, 1), meals: 2 }]).averageCalories).toBe(2000);
    expect(nutritionSeries(period, [])).toMatchObject({ averageCalories: null, loggedDays: 0 });
  });
});

it('the query allowlist accepts range and timezone on every analytics route', () => {
  for (const path of ['strength', 'training', 'nutrition']) {
    const next = vi.fn();
    queryValidationMiddleware({ method: 'GET', path: `/api/analytics/${path}`, query: { range: '7D', timezone: 'UTC' } } as any, {} as any, next);
    expect(next).toHaveBeenCalledOnce();
  }
});
