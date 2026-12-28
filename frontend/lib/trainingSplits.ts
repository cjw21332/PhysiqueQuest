import { ATHLETES, EXERCISES, HEALTH_PROGRAMS, SPLITS, templateDays, type ProgramTemplate } from './programCatalog';

/** Day counts a split is built for: "3-4" → [3, 4]. Ids match the backend planner's TRAINING_SPLITS. */
function dayCounts(template: ProgramTemplate) {
  const [low, high = low] = template.daysPerWeek.split('-').map(Number);
  return Array.from({ length: high - low + 1 }, (_, index) => low + index);
}
const fits = (count: number) => (template: ProgramTemplate) => dayCounts(template).includes(count);

/** Every program the app has (splits, athlete programs, condition-friendly programs) that fits this many days a week. */
export function splitsForDays(count: number) {
  return [...SPLITS, ...ATHLETES, ...HEALTH_PROGRAMS].filter(fits(count));
}

/** True when the chosen split still fits the selected days. */
export function splitFits(split: string | undefined, count: number) {
  return !split || splitsForDays(count).some(template => template.id === split);
}

export const findSplit = (id: string | undefined) => [...SPLITS, ...ATHLETES, ...HEALTH_PROGRAMS].find(template => template.id === id);

/** The list already says how many days, so "Upper / Lower (2 days)" reads "Upper / Lower". */
export const splitName = (template: ProgramTemplate) => template.name.replace(/ \([^)]*days?\)$/, '');

/** Same week as another split at that day count. Still valid, and still shown to someone who chose it. */
const isTwin = (id: string, count: number) => id === 'fb-u-l-3' || (id === 'fbeod' && count === 4);

/** The splits for one day count in the groups the picker shows; `forYou` are the gentle ones for a reported condition. */
export function splitGroups(count: number, chosen = '', conditions: readonly string[] = []) {
  const matches = (template: ProgramTemplate) => Boolean(template.forConditions?.some(condition => conditions.includes(condition)));
  const gentle = HEALTH_PROGRAMS.filter(fits(count));
  return {
    forYou: gentle.filter(matches),
    main: SPLITS.filter(fits(count)).filter(template => template.id === chosen || !isTwin(template.id, count)),
    athletes: ATHLETES.filter(fits(count)),
    gentle: gentle.filter(template => !matches(template)),
  };
}

/**
 * One suggestion per day count. Each trains every muscle at least twice a week, which ACSM's 2026 guidance asks for.
 * People new to training get full-body days (more practice, fewer sets at once); strength at 6 days repeats the main lifts more often.
 */
export function recommendedSplit(count: number, { goal, activity }: { goal?: string; activity?: string } = {}) {
  const starting = activity === 'Sedentary' || activity === 'Light';
  return { 1: 'fb-1', 2: 'fb-ab-2', 3: 'fbeod', 4: starting ? 'fb-4' : 'ul-4', 5: 'ppl-ul-5', 6: goal === 'Strength' ? 'ul-6' : 'ppl-6' }[count] ?? '';
}

const SPREAD: Record<number, number[]> = { 1: [2], 2: [0, 3], 3: [0, 2, 4], 4: [0, 1, 3, 4], 5: [0, 1, 2, 4, 5], 6: [0, 1, 2, 3, 4, 5], 7: [0, 1, 2, 3, 4, 5, 6] };

/** Weekdays (0 = Monday) a split is meant for, with its rest days spread the way it needs. Without a split, a plain spread. */
export function splitWeekdays(split: string | undefined, count: number): number[] {
  const own = findSplit(split)?.days.map(day => day.weekday) ?? [];
  return own.length === count ? own : SPREAD[count] ?? [];
}

/** True while the days are still a suggestion, so another split may move them. Days the person picked stay. */
export function areSuggestedDays(weekdays: readonly number[]) {
  const key = [...weekdays].sort().join();
  return ['', ...splitsForDays(weekdays.length).map(template => template.id)].some(id => splitWeekdays(id, weekdays.length).join() === key);
}

export type SplitDay = { weekday: number; title: string; items: string[] } | null;

/** Monday to Sunday with the session on each day, or null for rest: the same rotation the coach planner uses. */
export function splitWeek(template: ProgramTemplate, weekdays: readonly number[]): SplitDay[] {
  const days = templateDays(template), titles = days.map(day => day.title);
  // "A, B, A" repeats every two days, so a fourth day is B again.
  const period = titles.findIndex((_, length) => length > 0 && titles.every((title, index) => title === titles[index % length]));
  const rotation = period > 0 ? days.slice(0, period) : days;
  let next = 0;
  return Array.from({ length: 7 }, (_, weekday) => weekdays.includes(weekday) ? { ...rotation[next++ % rotation.length], weekday } : null);
}

/** One word for a day mark: "Upper Heavy" → "Upper", "Shoulders + Arms" → "Delts" (the full title is in the details). */
export function sessionWord(title: string) {
  const word = title.match(/\b(Full|Upper|Lower)\b/)?.[0] ?? title.split(/[\s+]+/)[0];
  return word === 'Shoulders' ? 'Delts' : word;
}

const MUSCLES: [RegExp, string][] = [[/chest/i, 'chest'], [/lats|back|chain/i, 'back'], [/delts|shoulder/i, 'shoulders'], [/quads/i, 'quads'], [/hamstring|chain/i, 'hamstrings'], [/glutes/i, 'glutes'], [/calves/i, 'calves'], [/biceps|brachialis/i, 'biceps'], [/triceps/i, 'triceps'], [/abs|core/i, 'abs']];

/** "chest, back, shoulders": what the session trains, read from its exercises. */
export function sessionMuscles(items: readonly string[]) {
  const trained = items.map(key => EXERCISES[key]?.muscle ?? '');
  return MUSCLES.filter(([pattern]) => trained.some(muscle => pattern.test(muscle))).map(([, name]) => name).join(', ');
}
