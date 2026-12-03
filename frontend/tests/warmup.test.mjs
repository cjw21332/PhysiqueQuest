import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import { readFileSync } from 'node:fs';

const compile = (file, replace = source => source) => {
  const source = replace(readFileSync(new URL(`../lib/${file}`, import.meta.url), 'utf8'));
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext } });
  return `data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`;
};
const load = () => import(compile('warmup.ts', source => source.replace("'./programSuggest'", `'${compile('programSuggest.ts')}'`)));

const row = (exerciseId, name, equipment, prescription = '3 × 8-10') => ({ exerciseId, name, equipment, prescription });

test('a push day warms the upper body and ramps only the first exercise', async () => {
  const { warmupRoutine, warmupSetPlan } = await load();
  const push = [row('a', 'Barbell Bench Press', 'Barbell'), row('b', 'Incline Dumbbell Press', 'Dumbbell'), row('c', 'Lateral Raise', 'Dumbbell'), row('d', 'Triceps Pushdown', 'Cable')];
  const moves = warmupRoutine(push).map(move => move.name);
  assert.equal(moves[0], 'Easy cardio');
  assert.ok(moves.includes('Arm circles') && !moves.includes('Bodyweight squats'));
  const plan = warmupSetPlan(push);
  assert.deepEqual(Object.keys(plan), ['a']);
  assert.equal(plan.a.length, 3, 'heavy barbell lift ramps in three steps');
});

test('a full-body day ramps once per family and skips bodyweight, timed and core work', async () => {
  const { warmupRoutine, warmupSetPlan, rampWeight } = await load();
  const full = [row('p', 'Push-Up', 'Bodyweight'), row('s', 'Goblet Squat', 'Dumbbell'), row('l', 'Leg Press', 'Machine'), row('d', 'Dumbbell Bench Press', 'Dumbbell'), row('r', 'Seated Cable Row', 'Cable'), row('k', 'Plank', 'Bodyweight', '3 × 30 sec'), row('c', 'Dumbbell Curl', 'Dumbbell')];
  assert.deepEqual(Object.keys(warmupSetPlan(full)), ['s', 'd', 'r']);
  const moves = warmupRoutine(full).map(move => move.name);
  assert.ok(moves.includes('Leg swings') && moves.includes('Arm circles') && moves.includes('Thoracic rotations'));
  assert.equal(new Set(moves).size, moves.length, 'no duplicate moves');
  assert.equal(rampWeight(60, 40, 'kg'), 25);
  assert.equal(rampWeight(135, 50, 'lbs'), 70);
  assert.equal(rampWeight(0, 50, 'kg'), undefined);
});
