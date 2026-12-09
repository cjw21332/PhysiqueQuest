import test from 'node:test';
import assert from 'node:assert/strict';
import { CATCH_UP_REST, SESSION_SET_CAP, catchUpSession, isCompound, muscleGroup } from '../lib/catchUp.ts';

const ex = (exerciseId: string, name: string, targetMuscle: string, prescription = '4 × 8-10') => ({ exerciseId, name, group: targetMuscle, targetMuscle, prescription, restBetweenSets: 30, restAfterExercise: 30 });
const day = (index: number, title: string, exercises: ReturnType<typeof ex>[]) => ({ index, title, isWorkoutDay: exercises.length > 0, exercises });
// PPLUL on Monday–Friday, weekend rest.
const week = [
  day(0, 'Push', [ex('bench', 'Barbell Bench Press', 'Pectorals'), ex('ohp', 'Overhead Press', 'Delts'), ex('fly', 'Cable Fly', 'Pectorals', '3 × 12'), ex('pushdown', 'Triceps Pushdown', 'Triceps', '3 × 12')]),
  day(1, 'Pull', [ex('row', 'Barbell Row', 'Lats'), ex('pullup', 'Pull-Up', 'Lats'), ex('curl', 'Barbell Curl', 'Biceps', '3 × 12')]),
  day(2, 'Legs', [ex('squat', 'Barbell Back Squat', 'Quads', '5 × 5'), ex('rdl', 'Romanian Deadlift', 'Hamstrings'), ex('legext', 'Leg Extension', 'Quads', '3 × 12'), ex('calf', 'Standing Calf Raise', 'Calves', '4 × 15')]),
  day(3, 'Upper', [ex('bench', 'Barbell Bench Press', 'Pectorals'), ex('row', 'Barbell Row', 'Lats'), ex('ohp', 'Overhead Press', 'Delts')]),
  day(4, 'Lower', [ex('squat', 'Barbell Back Squat', 'Quads'), ex('lunge', 'Walking Lunge', 'Quads')]),
  day(5, 'Rest', []),
  day(6, 'Rest', []),
];
const wednesday = new Date(2026, 11, 9, 9, 0); // Wed 9 Dec 2026, local time
const at = (dayIndex: number, ids: string[], status = 'completed') => ({ status, startedAt: new Date(2026, 11, 7 + dayIndex, 18, 0).toISOString(), exerciseIds: ids });
const groupCounts = (exercises: { name: string; group: string; targetMuscle: string }[]) => exercises.reduce<Record<string, number>>((counts, row) => ({ ...counts, [muscleGroup(row)]: (counts[muscleGroup(row)] ?? 0) + 1 }), {});

test('compound and muscle group detection keep isolation lifts out and split the arms', () => {
  assert.equal(isCompound('Barbell Back Squat'), true);
  assert.equal(isCompound('Romanian Deadlift'), true);
  assert.equal(isCompound('Leg Extension'), false);
  assert.equal(isCompound('Standing Calf Raise'), false);
  assert.equal(muscleGroup(ex('x', 'Overhead Press', 'Delts')), 'Shoulders');
  assert.equal(muscleGroup(ex('x', 'Triceps Pushdown', 'Triceps')), 'Triceps');
  assert.equal(muscleGroup(ex('x', 'Barbell Curl', 'Biceps')), 'Biceps');
});

test('a normal week offers no catch-up', () => {
  assert.equal(catchUpSession(week, [at(0, ['bench', 'ohp']), at(1, ['row', 'pullup'])], '60 min', wednesday), null);
});

test('two missed days (the standard): 2 lifts each for chest, back and legs, 1 each for shoulders, triceps and biceps', () => {
  const plan = catchUpSession(week, [], '60 min', wednesday)!;
  assert.deepEqual(plan.missed.map(row => row.title), ['Push', 'Pull']);
  assert.equal(plan.title, 'Legs + Push + Pull');
  assert.deepEqual(groupCounts(plan.exercises), { Legs: 2, Back: 2, Chest: 2, Shoulders: 1, Triceps: 1, Biceps: 1 });
  assert.deepEqual(plan.exercises.map(row => row.exerciseId), ['squat', 'rdl', 'row', 'pullup', 'bench', 'fly', 'ohp', 'pushdown', 'curl']);
  // Today's legs keep 3 sets; groups Thursday's Upper trains again take 2; arms take 3.
  assert.deepEqual(plan.exercises.map(row => row.prescription), ['3 × 5', '3 × 8-10', '2 × 8-10', '2 × 8-10', '2 × 8-10', '2 × 12', '2 × 8-10', '3 × 12', '3 × 12']);
  assert.equal(plan.totalSets, 22);
  assert.equal(plan.exercises.find(row => row.exerciseId === 'bench')?.catchUpFrom, 'Push');
});

test('every big group opens with a compound so its warm-up sets apply, and rest is never cut', () => {
  const plan = catchUpSession(week, [], '60 min', wednesday)!;
  for (const group of ['Legs', 'Back', 'Chest']) assert.ok(isCompound(plan.exercises.find(row => muscleGroup(row) === group)!.name), `${group} starts with a compound`);
  assert.ok(plan.exercises.every(row => row.restBetweenSets >= CATCH_UP_REST.sets && row.restAfterExercise >= CATCH_UP_REST.next));
  assert.ok(plan.exercises.every(row => Number(row.prescription?.match(/^\d+/)?.[0]) >= 2), 'at least 2 sets per lift');
});

test('one missed day adds one compound per big group and skips small groups trained later this week', () => {
  // Push done Monday, Pull missed Tuesday. Biceps are not trained again this week, so the curl stays.
  const plan = catchUpSession(week, [at(0, ['bench', 'ohp', 'fly', 'pushdown'])], '60 min', wednesday)!;
  assert.deepEqual(plan.missed.map(row => row.title), ['Pull']);
  assert.deepEqual(plan.exercises.map(row => row.exerciseId), ['squat', 'rdl', 'row', 'curl']);
  // Missing Push instead: shoulders and chest return Thursday, triceps do not.
  const pushOnly = catchUpSession(week, [at(1, ['row', 'pullup', 'curl'])], '60 min', wednesday)!;
  assert.deepEqual(pushOnly.exercises.map(row => row.exerciseId), ['squat', 'rdl', 'bench', 'pushdown']);
});

test('three or more missed days keep the standard lift counts at 2 sets each, under the session cap', () => {
  const plan = catchUpSession(week, [], '60 min', new Date(2026, 11, 11, 9, 0))!; // Friday, Monday–Thursday missed
  assert.equal(plan.missed.length, 4);
  assert.deepEqual(groupCounts(plan.exercises), { Legs: 2, Back: 2, Chest: 2, Shoulders: 1, Triceps: 1, Biceps: 1 });
  assert.ok(plan.exercises.filter(row => row.catchUpFrom).every(row => row.prescription?.startsWith('2 ×')));
  assert.ok(plan.totalSets <= SESSION_SET_CAP);
});

test('a huge plan is trimmed to the session cap without dropping below 2 sets', () => {
  const big = week.map(item => item.index === 2 ? day(2, 'Legs', ['Squat', 'Front Squat', 'Hack Squat', 'Leg Press', 'Bulgarian Split Squat', 'Romanian Deadlift', 'Walking Lunge', 'Hip Thrust'].map((name, i) => ex(`l${i}`, name, 'Quads'))) : item);
  const plan = catchUpSession(big, [], '60 min', wednesday)!;
  assert.ok(plan.totalSets <= SESSION_SET_CAP, `${plan.totalSets} sets`);
  assert.ok(plan.exercises.every(row => Number(row.prescription?.match(/^\d+/)?.[0]) >= 2));
  for (const group of ['Back', 'Chest']) assert.ok(plan.exercises.some(row => muscleGroup(row) === group), `${group} still caught up`);
});

test('a finished catch-up or a moved day counts as done; nothing on Monday, rest days or once trained', () => {
  assert.equal(catchUpSession(week, [at(2, ['squat', 'rdl', 'row', 'bench', 'ohp'])], '60 min', new Date(2026, 11, 10, 9, 0)), null);
  assert.deepEqual(catchUpSession(week, [at(1, ['bench', 'ohp', 'fly'])], '60 min', wednesday)!.missed.map(row => row.title), ['Pull']);
  assert.equal(catchUpSession(week, [at(2, ['squat'])], '60 min', wednesday), null);
  assert.equal(catchUpSession(week, [], '60 min', new Date(2026, 11, 12, 9, 0)), null);
  assert.equal(catchUpSession(week, [], '60 min', new Date(2026, 11, 7, 9, 0)), null);
});

test('the account rest preference raises rest to at least the chosen value, never lowers it', async () => {
  const { restWithPreference } = await import('../lib/programSuggest.ts');
  assert.deepEqual(restWithPreference(30, 30, 120), { restSets: 120, restNext: 180 });
  assert.deepEqual(restWithPreference(240, 300, 120), { restSets: 240, restNext: 300 });
  assert.deepEqual(restWithPreference(30, 60, 0), { restSets: 30, restNext: 60 });
});
