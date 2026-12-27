import assert from 'node:assert/strict';
import test from 'node:test';
import { weekCheckIn } from '../lib/weekCheckIn.ts';
import type { WorkoutSessionRecord, WorkoutSetResult } from '../lib/api';

// Sunday 2026-12-27: last week is Monday 14 to Sunday 20 December.
const form = (bad: number): WorkoutSetResult['form'] => ({ full: 10, short: 0, clean: 10 - bad, flagged: Array.from({ length: bad }, (_, i) => ({ rep: i + 1, issues: ['knee_valgus'] })) });
const workout = (day: string, bad?: number, extra: Partial<WorkoutSetResult> = {}): WorkoutSessionRecord => ({ _id: day, exerciseIds: ['sq'], exercises: [{ exerciseId: 'sq', name: 'barbell squat' }] as WorkoutSessionRecord['exercises'], startedAt: `${day}T10:00:00`, status: 'completed',
  sets: [{ setId: 'sq:0', exerciseId: 'sq', setIndex: 0, reps: 10, status: 'completed', source: 'manual', ...(bad !== undefined && { detectedReps: 10, form: form(bad) }), ...extra }] });
const meals = (days: number, protein = 160) => Array.from({ length: days }, (_, i) => ({ date: `2026-12-${14 + i}`, calories: 2000, protein }));
const base = { today: '2026-12-27', plannedDays: 2, workouts: [workout('2026-12-08'), workout('2026-12-14', 0), workout('2026-12-20', 1)], meals: meals(4), targets: { calories: 2000, protein: 150 }, sore: [] };
const run = (change: Partial<Parameters<typeof weekCheckIn>[0]> = {}) => weekCheckIn({ ...base, ...change });

test('sums up last Monday to Sunday, whatever day it is opened', () => {
  for (const today of ['2026-12-21', '2026-12-27']) assert.deepEqual(run({ today }), { from: '2026-12-14', to: '2026-12-20', workouts: '2 workouts, 2 sets', form: '19 of 20 camera reps clean. Most common: knees in', food: '2,000 kcal, 160 g protein a day, from 4 logged days',
    change: 'Keep your plan as it is', why: 'You trained on 2 days and nothing in your saved records needs changing.' });
});
test('gives one change, most important first, always with its reason', () => {
  const sore = [{ area: 'Knee' as const, exercise: 'Squat', at: '2026-12-18T09:00:00' }];
  const badForm = [workout('2026-12-08'), workout('2026-12-14', 5)], low = meals(4, 60);
  assert.equal(run({ sore, workouts: badForm, meals: low })!.change, 'Take it easy on your knee');
  assert.match(run({ sore })!.why, /hurt on Dec 18/);
  assert.equal(run({ workouts: [workout('2026-12-08')], meals: low })!.change, 'Do one workout this week');
  assert.deepEqual([run({ workouts: badForm, meals: low })!.change, run({ workouts: badForm })!.why], ['Clean up your Barbell Squat before adding weight', '5 of 10 camera reps needed work, mostly knees in.']);
  assert.equal(run({ plannedDays: 4, meals: low })!.why, 'You trained on 2 days. Your plan has 4.');
  assert.equal(run({ meals: low })!.why, 'You averaged 60 g of your 150 g target on the 4 days you logged food.');
});
test('says what is missing and does not advise on it', () => {
  const plain = [workout('2026-12-08'), workout('2026-12-14'), workout('2026-12-15')];
  assert.deepEqual([run({ workouts: plain, meals: [] })!.form, run({ meals: [] })!.food, run({ meals: null })!.food], ['No camera-tracked reps', 'Nothing logged', 'Could not be loaded']);
  assert.equal(run({ meals: meals(2, 20) })!.change, 'Keep your plan as it is', 'two days of food are too few');
  assert.equal(run({ meals: meals(4, 20), targets: null })!.change, 'Keep your plan as it is', 'no diet plan, no target');
  assert.equal(run({ workouts: [workout('2026-12-19')], plannedDays: 4 })!.change, 'Keep your plan as it is', 'a first week is not a missed one');
  assert.equal(run({ workouts: [workout('2026-12-08'), workout('2026-12-14', 8, { reps: 6 }), workout('2026-12-15')] })!.form, 'No camera-tracked reps', 'a miscounted set');
});
test('stays away when there is nothing to look back on', () => {
  assert.equal(run({ workouts: [], meals: [] }), null);
  assert.equal(run({ workouts: [workout('2026-12-23')], meals: [] }), null, 'this week only');
  assert.equal(run({ workouts: [workout('2026-12-15', undefined, { status: 'skipped' })], meals: [] }), null);
});
