type Meal = { date?: string; calories: number | null; protein: number | null };
export const WATER_GOAL_GLASSES = 8; // same goal as Scan/WaterTracker.tsx

export type WeeklyInsight = {
  loggedDays: number; avgCalories: number | null; avgProtein: number | null; calorieTarget: number; proteinTarget: number;
  trainingDays: number; waterGoalDays: number; newRecords: number; highlight: string;
};

const shift = (day: string, by: number) => { const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + by); return d.toISOString().slice(0, 10); };

/** Last-7-days summary (today included) from data the app already loads. No AI involved. */
export function weeklyInsight(input: {
  today: string; meals: readonly Meal[]; water: readonly { date: string; glasses: number }[];
  trainingDates: readonly string[]; recordDates: readonly string[]; calorieTarget: number; proteinTarget: number;
}): WeeklyInsight {
  const days = new Set(Array.from({ length: 7 }, (_, i) => shift(input.today, -i)));
  const byDay = new Map<string, { calories: number; protein: number; hasCalories: boolean; hasProtein: boolean }>();
  for (const meal of input.meals) {
    if (!meal.date || !days.has(meal.date)) continue;
    const day = byDay.get(meal.date) ?? { calories: 0, protein: 0, hasCalories: false, hasProtein: false };
    if (meal.calories != null) { day.calories += meal.calories; day.hasCalories = true; }
    if (meal.protein != null) { day.protein += meal.protein; day.hasProtein = true; }
    byDay.set(meal.date, day);
  }
  const average = (key: 'calories' | 'protein', has: 'hasCalories' | 'hasProtein') => {
    const values = [...byDay.values()].filter(day => day[has]).map(day => day[key]);
    return values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : null;
  };
  const avgCalories = average('calories', 'hasCalories'), avgProtein = average('protein', 'hasProtein');
  const trainingDays = new Set(input.trainingDates.filter(day => days.has(day))).size;
  const waterGoalDays = input.water.filter(entry => days.has(entry.date) && entry.glasses >= WATER_GOAL_GLASSES).length;
  const newRecords = input.recordDates.filter(day => days.has(day)).length;
  const { calorieTarget, proteinTarget } = input;
  const highlight = newRecords > 0 ? `You set ${newRecords} new personal ${newRecords === 1 ? 'record' : 'records'} this week.`
    : byDay.size === 0 ? 'Log your meals to see your weekly nutrition here.'
    : avgProtein !== null && proteinTarget > 0 && avgProtein < proteinTarget * 0.8 ? `Protein averaged ${avgProtein} g of your ${proteinTarget} g target. Adding a protein source to one meal a day closes the gap.`
    : trainingDays >= 3 ? `${trainingDays} training days this week. Keep the rhythm going.`
    : avgCalories !== null && calorieTarget > 0 && Math.abs(avgCalories - calorieTarget) <= calorieTarget * 0.1 ? 'Your calories averaged close to your target. Nice consistency.'
    : trainingDays === 0 ? 'No training logged this week yet. One session gets the week started.'
    : 'Keep logging meals and workouts to see clearer weekly trends.';
  return { loggedDays: byDay.size, avgCalories, avgProtein, calorieTarget, proteinTarget, trainingDays, waterGoalDays, newRecords, highlight };
}
