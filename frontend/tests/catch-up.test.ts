import test from 'node:test';
import assert from 'node:assert/strict';
import { catchUpSession, isCompound, muscleGroup } from '../lib/catchUp.ts';

const ex = (exerciseId: string, name: string, targetMuscle: string, prescription = '4 × 8-10') => ({ exerciseId, name, group: targetMuscle, targetMuscle, prescription });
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
const at = (day: number, ids: string[], status = 'completed') => ({ status, startedAt: new Date(2026, 11, 7 + day, 18, 0).toISOString(), exerciseIds: ids });

test('compound and muscle group detection keep isolation lifts out', () => {
  assert.equal(isCompound('Barbell Back Squat'), true);
  assert.equal(isCompound('Romanian Deadlift'), true);
  assert.equal(isCompound('Pull-Up'), true);
  assert.equal(isCompound('Leg Extension'), false);
  assert.equal(isCompound('Standing Calf Raise'), false);
  assert.equal(isCompound('Seated Leg Curl'), false);
  assert.equal(muscleGroup(ex('x', 'Overhead Press', 'Delts')), 'Shoulders');
  assert.equal(muscleGroup(ex('x', 'Pull-Up', 'Lats')), 'Back');
});

test('a normal week offers no catch-up', () => {
  assert.equal(catchUpSession(week, [at(0, ['bench', 'ohp']), at(1, ['row', 'pullup'])], '60 min', wednesday), null);
});

test('missed Push and Pull fold into Legs day as compound lifts within budget', () => {
  const plan = catchUpSession(week, [], '60 min', wednesday)!;
  assert.deepEqual(plan.missed.map(row => row.title), ['Push', 'Pull']);
  assert.equal(plan.title, 'Legs + Push + Pull');
  assert.deepEqual(plan.exercises.map(row => row.exerciseId), ['squat', 'rdl', 'row', 'bench', 'ohp']);
  assert.ok(plan.exercises.every(row => isCompound(row.name)), 'only compound lifts');
  assert.ok(plan.exercises.every(row => /^[23] ×/.test(row.prescription ?? '')), '2-3 sets each');
  // Thursday (Upper) trains chest, back and shoulders again, so the caught-up lifts take 2 sets.
  assert.deepEqual(plan.exercises.map(row => row.prescription), ['3 × 5', '3 × 8-10', '2 × 8-10', '2 × 8-10', '2 × 8-10']);
  assert.ok(plan.totalSets <= 5 + 4 + 3 + 4, 'never more sets than the normal Legs session');
  assert.equal(plan.exercises.find(row => row.exerciseId === 'bench')?.catchUpFrom, 'Push');
});

test('a finished catch-up or a moved day counts as done', () => {
  const thursday = new Date(2026, 11, 10, 9, 0);
  // Wednesday's catch-up held Push and Pull lifts that the Legs plan lacks, so Thursday asks for nothing.
  assert.equal(catchUpSession(week, [at(2, ['squat', 'rdl', 'row', 'bench', 'ohp'])], '60 min', thursday), null);
  // Monday's Push done on Tuesday covers Monday; Tuesday itself is still missed.
  assert.deepEqual(catchUpSession(week, [at(1, ['bench', 'ohp', 'fly'])], '60 min', wednesday)!.missed.map(row => row.title), ['Pull']);
});

test('nothing when today is already trained, a rest day or Monday', () => {
  assert.equal(catchUpSession(week, [at(2, ['squat'])], '60 min', wednesday), null);
  assert.equal(catchUpSession(week, [], '60 min', new Date(2026, 11, 12, 9, 0)), null);
  assert.equal(catchUpSession(week, [], '60 min', new Date(2026, 11, 7, 9, 0)), null);
});

test('a 20 minute session missing four days still keeps today plus the weakest groups', () => {
  const friday = new Date(2026, 11, 11, 9, 0);
  const plan = catchUpSession(week, [], '20 min', friday)!;
  assert.equal(plan.missed.length, 4);
  assert.equal(plan.exercises.length, 3);
  assert.equal(muscleGroup(plan.exercises[0]), 'Legs');
  assert.ok(plan.exercises.slice(1).every(row => row.catchUpFrom), 'the other slots catch up missed groups');
});
