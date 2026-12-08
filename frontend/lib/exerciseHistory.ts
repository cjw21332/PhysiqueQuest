// Recent sessions of one exercise, newest first, for the library's History tab.
type SetLike = { exerciseId: string; reps: number; loadKg?: number; loadValue?: number; loadUnit?: 'kg' | 'lbs'; durationSeconds?: number; status: 'completed' | 'skipped'; setType?: string };
type WorkoutLike = { _id: string; status: string; startedAt: string; endedAt?: string; sets?: SetLike[] };

export type ExerciseSession = { id: string; date: string; sets: string[] };

const describe = (set: SetLike) => {
  const load = set.loadValue !== undefined ? `${set.loadValue} ${set.loadUnit ?? 'kg'}` : set.loadKg ? `${set.loadKg} kg` : '';
  const work = set.durationSeconds && !set.reps ? `${set.durationSeconds} s` : `${set.reps} reps`;
  return load ? `${work} @ ${load}` : work;
};

export function exerciseHistory(workouts: WorkoutLike[], exerciseId: string, limit = 5): ExerciseSession[] {
  return workouts
    .filter(workout => workout.status === 'completed')
    .map(workout => ({ id: workout._id, date: workout.endedAt || workout.startedAt, sets: (workout.sets ?? []).filter(set => set.exerciseId === exerciseId && set.status === 'completed' && set.setType !== 'warmup').map(describe) }))
    .filter(session => session.sets.length)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, limit);
}
