// Catch-up for missed training days this week: today's session absorbs the missed days' muscle groups with compound lifts,
// within today's time and set budget. The saved program is never changed, so later days run as planned.
// Kept import-free: unit tests load this file directly.
type PlanExercise = { exerciseId: string; name: string; group: string; targetMuscle: string; prescription?: string };
type PlanDay<E extends PlanExercise> = { index: number; title: string; isWorkoutDay: boolean; exercises: E[] };
type WorkoutLike = { status: string; startedAt: string; exerciseIds: string[] };

export type CatchUp<E extends PlanExercise> = { missed: { index: number; title: string }[]; exercises: (E & { catchUpFrom?: string })[]; totalSets: number; title: string };

// Mirrors EXERCISES_BY_DURATION in backend/src/coach/coach-planner.ts.
const EXERCISES_PER_DURATION: Record<string, number> = { '20 min': 3, '30 min': 4, '45 min': 6, '60 min': 8 };
const GROUP_ORDER = ['Legs', 'Back', 'Chest', 'Shoulders', 'Arms', 'Core'];

export function muscleGroup(exercise: PlanExercise): string {
  const test = (text: string) =>
    /chest|pector/.test(text) ? 'Chest'
    : /delt|shoulder/.test(text) ? 'Shoulders'
    : /\blats?\b|back|trap|rhomboid|spine/.test(text) ? 'Back'
    : /quad|hamstring|glute|calf|calves|leg|adductor|abductor/.test(text) ? 'Legs'
    : /bicep|tricep|forearm|\barms?\b/.test(text) ? 'Arms'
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

export function catchUpSession<E extends PlanExercise>(days: PlanDay<E>[], workouts: WorkoutLike[], duration: string, now = new Date()): CatchUp<E> | null {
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
  const isDone = (index: number) => done.some(workout => covers(workout, index));
  const missed = days.filter(day => day.index < todayIndex && day.isWorkoutDay && day.exercises.length && !isDone(day.index));
  if (!missed.length) return null;

  const budget = EXERCISES_PER_DURATION[duration] ?? 6;
  const setCap = Math.max(today.exercises.reduce((sum, exercise) => sum + setsOf(exercise), 0), 6);
  const todayGroups = new Set(today.exercises.map(muscleGroup));
  const groupOf = new Map(days.flatMap(day => day.exercises.map(exercise => [exercise.exerciseId, muscleGroup(exercise)] as const)));
  // How often each group is trained this week without the catch-up: completed sessions plus today and the days still ahead.
  const weeklyHits = new Map<string, number>();
  const hit = (groups: Iterable<string>) => { for (const group of new Set(groups)) weeklyHits.set(group, (weeklyHits.get(group) ?? 0) + 1); };
  for (const workout of done) hit(workout.ids.map(id => groupOf.get(id) ?? 'General'));
  for (const day of days.filter(day => day.index >= todayIndex && day.isWorkoutDay)) hit(day.exercises.map(muscleGroup));
  const tomorrowGroups = new Set((days[todayIndex + 1]?.isWorkoutDay ? days[todayIndex + 1].exercises : []).map(muscleGroup));

  // One compound per missed group that today does not already train, preferring lifts not in today's plan.
  const missedPicks: { exercise: E; group: string; from: string }[] = [];
  for (const day of missed) {
    for (const exercise of day.exercises.filter(item => isCompound(item.name)).sort((a, b) => Number(planIds[todayIndex].has(a.exerciseId)) - Number(planIds[todayIndex].has(b.exerciseId)))) {
      const group = muscleGroup(exercise);
      if (group === 'General' || todayGroups.has(group) || missedPicks.some(pick => pick.group === group || pick.exercise.exerciseId === exercise.exerciseId)) continue;
      missedPicks.push({ exercise, group, from: day.title });
    }
  }
  missedPicks.sort((a, b) => Number((weeklyHits.get(a.group) ?? 0) >= 2) - Number((weeklyHits.get(b.group) ?? 0) >= 2) || GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group));
  const todayCompounds = today.exercises.filter(exercise => isCompound(exercise.name));
  const todayLifts = todayCompounds.length ? todayCompounds : today.exercises.slice(0, 1);
  const keptMissed = missedPicks.slice(0, Math.max(0, budget - 1));
  const keptToday = todayLifts.slice(0, Math.max(1, budget - keptMissed.length));

  const plan = [
    ...keptToday.map(exercise => ({ exercise, sets: 3, from: undefined as string | undefined })),
    ...keptMissed.map(pick => ({ exercise: pick.exercise, sets: tomorrowGroups.has(pick.group) ? 2 : 3, from: pick.from })),
  ];
  // Fatigue: never more working sets than today's normal session; trim catch-up lifts first, never below 2 sets.
  for (let index = plan.length - 1; plan.reduce((sum, row) => sum + row.sets, 0) > setCap && index >= 0; index--) if (plan[index].sets > 2) plan[index].sets = 2;
  const exercises = plan.map(row => ({ ...withSets(row.exercise, row.sets), ...(row.from ? { catchUpFrom: row.from } : {}) }));
  const covered = missed.filter(day => keptMissed.some(pick => pick.from === day.title));
  return {
    missed: missed.map(day => ({ index: day.index, title: day.title })),
    exercises,
    totalSets: plan.reduce((sum, row) => sum + row.sets, 0),
    title: [today.title, ...covered.map(day => day.title)].join(' + '),
  };
}
