import type { WorkoutSessionRecord } from './api';
import type { SoreReport } from './soreAreas';
import { formCounts, formHold, formLabel } from './formHistory.ts';
import { formatLocalDate } from './localDate.mjs';
import { titleCase } from './titleCase.ts';
import { weeklyInsight } from '../sections/Home/weeklyInsight.ts';

type Meal = { date?: string; calories: number | null; protein: number | null };
export type CheckIn = { from: string; to: string; workouts: string; form: string; food: string; change: string; why: string };

const shift = (day: string, by: number) => { const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + by); return d.toISOString().slice(0, 10); };
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
/** Days of food needed before an average says anything about the week. */
const FOOD_DAYS = 3;

/** Last Monday to Sunday in brief, and one change with its reason. Fixed rules on saved records, no AI. Null when there is nothing to look back on. */
export function weekCheckIn({ today, workouts, plannedDays, meals, targets, sore }: {
  today: string; workouts: readonly WorkoutSessionRecord[]; plannedDays: number;
  /** Null when the food log could not be read, which is not the same as nothing logged. */ meals: readonly Meal[] | null;
  /** The person's own diet plan; without one there is no target to fall short of. */ targets: { calories: number; protein: number } | null; sore: readonly SoreReport[];
}): CheckIn | null {
  const from = shift(today, -((new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7) - 7), to = shift(from, 6);
  const done = workouts.filter(workout => workout.status === 'completed').map(workout => ({ workout, day: formatLocalDate(new Date(workout.startedAt)),
    sets: (workout.sets ?? []).filter(set => set.status === 'completed' && set.setType !== 'warmup') })).filter(row => row.sets.length && row.day <= to);
  if (!done.length && !meals?.some(meal => meal.date && meal.date <= to)) return null;

  const week = done.filter(row => row.day >= from), sets = week.flatMap(row => row.sets), days = new Set(week.map(row => row.day)).size;
  const food = weeklyInsight({ today: to, meals: meals ?? [], water: [], trainingDates: [], recordDates: [], calorieTarget: targets?.calories ?? 0, proteinTarget: targets?.protein ?? 0 });
  const form = formCounts(sets), [topIssue] = Object.entries(form.issues).sort(([, a], [, b]) => b - a);
  const names = new Map(week.flatMap(row => (row.workout.exercises ?? []).map(item => [item.exerciseId, titleCase(item.name)] as const)));
  const [worst] = [...new Set(sets.map(set => set.exerciseId))].flatMap(id => { const hold = formHold(sets.filter(set => set.exerciseId === id)); return hold ? [{ ...hold, name: names.get(id) ?? 'this exercise' }] : []; })
    .sort((a, b) => b.reps / b.of - a.reps / a.of);
  const pain = sore.at(-1);

  // One change only, the most important first: pain, no training, form, missed days, food.
  const [change, why] = pain ? [`Take it easy on ${pain.area === 'Somewhere else' ? titleCase(pain.exercise) : `your ${pain.area.toLowerCase()}`}`, `You said it hurt on ${dayLabel(formatLocalDate(new Date(pain.at)))} and have not marked it fine yet. See a health professional if the pain lasts or comes back.`]
    : !days ? ['Do one workout this week', 'You have no saved workout from last week. One session is enough to start again.']
    : worst ? [`Clean up your ${worst.name} before adding weight`, `${worst.reps} of ${worst.of} camera reps needed work, mostly ${worst.label}.`]
    // Someone who only started that week did not miss the days before it.
    : days < plannedDays && done.some(row => row.day < from) ? ['Fit in one more workout', `You trained on ${plural(days, 'day')}. Your plan has ${plannedDays}.`]
    : targets && targets.protein > 0 && food.loggedDays >= FOOD_DAYS && food.avgProtein !== null && food.avgProtein < targets.protein * 0.8 ? ['Add a protein food to one meal a day', `You averaged ${food.avgProtein} g of your ${targets.protein} g target on the ${food.loggedDays} days you logged food.`]
    : ['Keep your plan as it is', `You trained on ${plural(days, 'day')} and nothing in your saved records needs changing.`];

  return { from, to, change, why,
    workouts: week.length ? `${plural(week.length, 'workout')}, ${plural(sets.length, 'set')}` : 'None saved',
    form: form.reps ? `${form.clean} of ${form.reps} camera reps clean${topIssue ? `. Most common: ${formLabel(topIssue[0])}` : ''}` : 'No camera-tracked reps',
    food: !meals ? 'Could not be loaded' : !food.loggedDays ? 'Nothing logged'
      : [food.avgCalories !== null && `${food.avgCalories.toLocaleString('en-US')} kcal`, food.avgProtein !== null && `${food.avgProtein} g protein`].filter(Boolean).join(', ') + ` a day, from ${plural(food.loggedDays, 'logged day')}` };
}
export const dayLabel = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
