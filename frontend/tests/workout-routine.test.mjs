import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import { readFileSync } from 'node:fs';

const load = async () => {
  const source = readFileSync(new URL('../sections/Coach/workoutRoutine.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
};
test('routine snapshots retain prescribed sets and timed sets do not fabricate reps', async () => {
  const { routineSnapshot, prescribedWork } = await load();
  assert.deepEqual(routineSnapshot([{ exerciseId: 'squat', name: 'Squat', equipment: 'Bodyweight', prescription: '3 × 12' }]), [{ exerciseId: 'squat', name: 'Squat', equipment: 'Bodyweight', prescription: '3 × 12', sets: 3 }]);
  assert.deepEqual(prescribedWork('3 × 45 s'), { reps: 0, durationSeconds: 45 });
  assert.deepEqual(prescribedWork('4 × 10'), { reps: 10 });
  assert.equal(routineSnapshot([{ exerciseId: 'a', name: 'A', equipment: '', prescription: '99 × 8' }])[0].sets, 10);
});
test('a bar-plus load is the added plates, so the bar is never subtracted again', async () => {
  const { plannedLoadKg, plannedOnBar, plannedLoadUnit } = await load();
  assert.equal(plannedLoadKg('3 × 8-10 @ Bar + 25 kg'), 25);
  assert.equal(plannedOnBar('3 × 8-10 @ Bar + 25 kg'), true);
  assert.equal(plannedOnBar('3 × 8-10 @ EZ bar + 10 kg'), true);
  assert.equal(plannedLoadKg('5 × 5 @ 70 kg'), 70);
  assert.equal(plannedOnBar('5 × 5 @ 70 kg'), false);
  assert.equal(plannedLoadUnit('3 × 15 @ Bar + 17 lbs'), 'lbs');
  assert.equal(plannedLoadUnit('3 × 15'), undefined);
});
test('progress distinguishes skipped from done and revisiting uses the same set slot', async () => {
  const { exerciseProgress } = await load();
  const exercise = { exerciseId: 'squat', sets: 2 };
  assert.equal(exerciseProgress(exercise, []), 'upcoming');
  assert.equal(exerciseProgress(exercise, [{ exerciseId: 'squat', setIndex: 0, status: 'completed' }]), 'in progress');
  assert.equal(exerciseProgress(exercise, [{ exerciseId: 'squat', setIndex: 0, status: 'skipped' }, { exerciseId: 'squat', setIndex: 1, status: 'skipped' }]), 'skipped');
  assert.equal(exerciseProgress(exercise, [{ exerciseId: 'squat', setIndex: 0, status: 'completed' }, { exerciseId: 'squat', setIndex: 1, status: 'completed' }]), 'completed');
});

test('only exercises loaded on a bar get a bar weight', async () => {
  const { defaultBarWeight } = await load();
  for (const name of ['Barbell squat Barbell', 'barbell bent over row', 'Front squat Barbell']) assert.equal(defaultBarWeight(name), 20, name);
  assert.equal(defaultBarWeight('Smith machine squat Smith machine'), 20);
  for (const name of ['EZ bar curl', 'ez-bar skullcrusher EZ Barbell', 'EZbar curl']) assert.equal(defaultBarWeight(name), 10, name);
  for (const name of ['T-bar row Barbell', 'lever t bar row Leverage machine', 'Tbar row', 'Trap bar deadlift Trap bar', 'Goblet squat Dumbbell', 'Leg press Machine']) assert.equal(defaultBarWeight(name), undefined, name);
});
