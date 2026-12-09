// Catch-up for missed training days this week: today's session absorbs the missed days' muscle groups, scaled to how many days
// were missed, without cutting rest or overloading the week. The saved program is never changed, so later days run as planned.
// Kept import-free: unit tests load this file directly.
type PlanExercise = { exerciseId: string; name: string; group: string; targetMuscle: string; prescription?: string; restBetweenSets?: number; restAfterExercise?: number };
type PlanDay<E extends PlanExercise> = { index: number; title: string; isWorkoutDay: boolean; exercises: E[] };
type WorkoutLike = { status: string; startedAt: string; exerciseIds: string[] };

export type CatchUp<E extends PlanExercise> = { missed: { index: number; title: string }[]; exercises: (E & { catchUpFrom?: string })[]; totalSets: number; title: string };

const MAJOR = ['Legs', 'Back', 'Chest'];
const MINOR = ['Shoulders', 'Triceps', 'Biceps', 'Arms', 'Core'];
/** Working sets one session can hold before fatigue costs more than it builds (warm-up sets are extra and not counted). */
export const SESSION_SET_CAP = 24;
/** Catch-up sessions stack several muscle groups, so rest never drops below 2 min between sets and 3 min before the next exercise. */
export const CATCH_UP_REST = { sets: 120, next: 180 };

export function muscleGroup(exercise: Pick<PlanExercise, 'name' | 'group' | 'targetMuscle'>): string {
  const test = (text: string) =>
    /chest|pector/.test(text) ? 'Chest'
    : /delt|shoulder/.test(text) ? 'Shoulders'
    : /\blats?\b|back|trap|rhomboid|spine/.test(text) ? 'Back'
    : /quad|hamstring|glute|calf|calves|leg|adductor|abductor/.test(text) ? 'Legs'
    : /tricep/.test(text) ? 'Triceps'
    : /bicep|brachialis/.test(text) ? 'Biceps'
    : /forearm|\barms?\b/.test(text) ? 'Arms'
    : /\babs\b|core|waist|oblique|abdominal/.test(text) ? 'Core' : '';
  return test(`${exercise.group} ${exercise.targetMuscle}`.toLowerCase()) || test(exercise.name.toLowerCase()) || 'General';
}

/** Multi-joint lifts that train a whole muscle group; isolation words win so "leg curl" or "calf press" stay out. */
export function isCompound(name: string) {
  const value = name.toLowerCase();
  if (/curl|extension|raise|\bfly|flye|kickback|pushdown|push-down|crossover|pullover|shrug|calf|crunch|plank|twist|stretch/.test(value)) return false;
  return /press|squat|deadlift|\brows?\b|pull[- ]?ups?|chin[- ]?ups?|pulldown|pull-down|lunge|\bdips?\b|clean|snatch|thrust|push[- ]?ups?|step[- ]?ups?|good morning|romanian|swing/.test(value);
}

const setsOf = (exercise: PlanExercise) => Number(exercise.prescription?.match(/^(\d+)\s*[×x]/i)?.[1]) || 3;
const withSets = <E extends PlanExercise>(exercise: E, sets: number): E => ({ ...exercise, prescription: exercise.prescription && /^\d+\s*[×x]/i.test(exercise.prescription) ? exercise.prescription.replace(/^\d+/, String(sets)) : `${sets} × 8-12` });
const localDate = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const rank = (group: string) => { const index = [...MAJOR, ...MINOR].indexOf(group); return index < 0 ? 99 : index; };

export function catchUpSession<E extends PlanExercise>(days: PlanDay<E>[], workouts: WorkoutLike[], _duration?: string, now = new Date()): CatchUp<E> | null {
  const todayIndex = (now.getDay() + 6) % 7;
  const today = days[todayIndex];
  if (!today?.isWorkoutDay || !today.exercises.length || todayIndex === 0) return null;
  const dateOf = (index: number) => { const date = new Date(now); date.setDate(now.getDate() - todayIndex + index); return localDate(date); };
  const weekDates = days.map(day => dateOf(day.index));
  const done = workouts.filter(workout => workout.status === 'completed').map(workout => ({ ids: workout.exerciseIds, day: weekDates.indexOf(localDate(new Date(workout.startedAt))) })).filter(workout => workout.day >= 0);
  if (done.some(workout => workout.day === todayIndex)) return null;

  const planIds = days.map(day => new Set(day.exercises.map(exercise => exercise.exerciseId)));
  // A workout covers an earlier day when it holds one of that day's exercises its own day's plan lacks (a moved day or a finished catch-up).
  // It covers its own date when it shares that day's plan, or when it matches no other day (a custom workout).
  const covers = (workout: { ids: string[]; day: number }, index: number) => {
    const other = (k: number) => k < workout.day && workout.ids.some(id => planIds[k].has(id) && !planIds[workout.day].has(id));
    if (index !== workout.day) return other(index);
    return workout.ids.some(id => planIds[index].has(id)) || !days.some(day => other(day.index));
  };
  const missed = days.filter(day => day.index < todayIndex && day.isWorkoutDay && day.exercises.length && !done.some(workout => covers(workout, day.index)));
  if (!missed.length) return null;

  const groupsOf = (day?: PlanDay<E>) => new Set(day?.isWorkoutDay ? day.exercises.map(muscleGroup) : []);
  const todayGroups = groupsOf(today);
  const tomorrowGroups = groupsOf(days[todayIndex + 1]);
  const laterGroups = new Set(days.filter(day => day.index > todayIndex).flatMap(day => [...groupsOf(day)]));
  const missedGroups = new Set(missed.flatMap(day => [...groupsOf(day)]).filter(group => group !== 'General' && !todayGroups.has(group)));
  const heavy = missed.length >= 3;

  // How many lifts each group gets. 1 missed day: one compound per big group, small groups only if not trained again this week.
  // 2+ missed days (the standard): at least 2 lifts for chest, back and legs, 1 for shoulders, triceps and biceps.
  const quota = (group: string) => {
    if (todayGroups.has(group)) return MAJOR.includes(group) ? 2 : 1;
    if (MAJOR.includes(group)) return missed.length >= 2 ? 2 : 1;
    return missed.length === 1 && laterGroups.has(group) ? 0 : 1;
  };
  // Candidate lifts per group, nearest source first (today, then the missed days, then the rest of the week), compounds before isolation.
  const sources = [today, ...missed, ...days.filter(day => day !== today && !missed.includes(day))];
  const candidates = (group: string) => {
    const from = todayGroups.has(group) ? undefined : missed.find(day => groupsOf(day).has(group))?.title;
    return sources.flatMap(day => day.exercises.filter(exercise => muscleGroup(exercise) === group).map(exercise => ({ exercise, from })))
      .sort((a, b) => Number(!isCompound(a.exercise.name)) - Number(!isCompound(b.exercise.name)));
  };

  type Pick = { exercise: E; group: string; from?: string; sets: number; first: boolean };
  const picks: Pick[] = [];
  const groups = [...new Set([...todayGroups, ...missedGroups])].filter(group => group !== 'General').sort((a, b) => Number(!todayGroups.has(a)) - Number(!todayGroups.has(b)) || rank(a) - rank(b));
  for (const group of groups) {
    const want = todayGroups.has(group) ? Math.max(quota(group), today.exercises.filter(exercise => muscleGroup(exercise) === group && isCompound(exercise.name)).length) : quota(group);
    let taken = 0;
    for (const candidate of candidates(group)) {
      if (taken >= want) break;
      if (picks.some(pick => pick.exercise.exerciseId === candidate.exercise.exerciseId)) continue;
      // Today's own lifts keep 3 sets; caught-up lifts drop to 2 after 3+ missed days or when the group is trained again tomorrow.
      const sets = todayGroups.has(group) ? 3 : heavy || tomorrowGroups.has(group) ? 2 : 3;
      picks.push({ exercise: candidate.exercise, group, from: candidate.from, sets, first: taken === 0 });
      taken++;
    }
  }

  // Fatigue: keep working sets at or under the session cap, never below 2 sets per lift or the first lift of a missed group.
  const total = () => picks.reduce((sum, pick) => sum + pick.sets, 0);
  for (let index = picks.length - 1; total() > SESSION_SET_CAP && index >= 0; index--) if (picks[index].from && picks[index].sets > 2) picks[index].sets = 2;
  for (let index = picks.length - 1; total() > SESSION_SET_CAP && index >= 0; index--) if (picks[index].sets > 2) picks[index].sets = 2;
  const droppable = (pick: Pick) => pick.from !== undefined && laterGroups.has(pick.group) && (!pick.first || MINOR.includes(pick.group));
  for (let index = picks.length - 1; total() > SESSION_SET_CAP && index >= 0; index--) if (droppable(picks[index])) picks.splice(index, 1);

  const exercises = picks.map(pick => ({
    ...withSets(pick.exercise, pick.sets),
    restBetweenSets: Math.max(pick.exercise.restBetweenSets ?? 0, CATCH_UP_REST.sets),
    restAfterExercise: Math.max(pick.exercise.restAfterExercise ?? 0, CATCH_UP_REST.next),
    ...(pick.from ? { catchUpFrom: pick.from } : {}),
  }));
  const covered = missed.filter(day => picks.some(pick => pick.from === day.title));
  return { missed: missed.map(day => ({ index: day.index, title: day.title })), exercises, totalSets: total(), title: [today.title, ...covered.map(day => day.title)].join(' + ') };
}
