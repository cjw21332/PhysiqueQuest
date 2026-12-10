import { ATHLETES, HEALTH_PROGRAMS, SESSIONS, SPLITS, type ProgramTemplate } from './programCatalog';

/** Day counts a split is built for: "3-4" → [3, 4]. Ids match the backend planner's TRAINING_SPLITS. */
function dayCounts(template: ProgramTemplate) {
  const [low, high = low] = template.daysPerWeek.split('-').map(Number);
  return Array.from({ length: high - low + 1 }, (_, index) => low + index);
}

/** Every program the app has (splits, athlete programs, condition-friendly programs) that fits this many days a week. */
export function splitsForDays(count: number) {
  return [...SPLITS, ...ATHLETES, ...HEALTH_PROGRAMS].filter(template => dayCounts(template).includes(count));
}

/** True when the chosen split still fits the selected days, so a day change can clear a stale choice. */
export function splitFits(split: string | undefined, count: number) {
  return !split || splitsForDays(count).some(template => template.id === split);
}

/**
 * "Mon Push · Tue Pull · Thu Legs": the split's sessions laid onto the chosen training days in week order,
 * the same way the coach planner rotates them (workoutIndex % rotation length).
 */
export function splitWeekPreview(template: ProgramTemplate, weekdays: readonly string[]) {
  const sessions = [...template.days].sort((a, b) => a.weekday - b.weekday).map(day => day.title ?? SESSIONS[day.session]?.title ?? day.session);
  if (!sessions.length || !weekdays.length) return '';
  return weekdays.map((day, index) => `${day.slice(0, 3)} ${sessions[index % sessions.length]}`).join(' · ');
}

/** "Push · Pull · Legs": the distinct sessions in the order the week runs them. */
export function splitSequence(template: ProgramTemplate) {
  return [...new Set(template.days.map(day => day.title ?? SESSIONS[day.session]?.title ?? day.session))].join(' · ');
}

const MARKS: Record<string, string> = {
  'fb-1': '1×', 'fb-ab-2': 'A/B', 'ul-2': 'U/L', fbeod: 'FB', 'fb-u-l-3': 'FUL', 'u-l-fb-3': 'ULF', 'ppl-3': 'PPL', 'ul-4': 'U/L', 'ant-post-4': 'A/P',
  'fb-4': 'FB', 'ppl-ul-5': 'PPL+', 'bro-5': 'BRO', 'fb-hf': 'FB', 'ul-6': 'U/L', 'ppl-6': 'PPL', 'arnold-6': 'ARN',
};
const CONDITION_MARKS: Record<string, string> = { 'Knee injury': 'KNEE', 'Lower back pain': 'BACK', 'Shoulder impingement': 'SHLD', Hypertension: 'HRT', 'Heart condition': 'HRT', Asthma: 'AIR' };

/** Short badge text for a split: its structure (PPL, U/L, A/P), an athlete's initials, or the condition it protects. */
export function splitMark(template: ProgramTemplate) {
  if (template.athlete) return template.athlete.split(/\s+/).map(word => word[0]).join('').slice(0, 2).toUpperCase();
  const condition = template.forConditions?.[0];
  if (condition) return CONDITION_MARKS[condition] ?? condition.slice(0, 4).toUpperCase();
  return MARKS[template.id] ?? template.name.split(/[\s/]+/).filter(Boolean).map(word => word[0]).join('').slice(0, 3).toUpperCase();
}
