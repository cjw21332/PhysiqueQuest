import assert from 'node:assert/strict';
import test from 'node:test';
import { countAccuracy, formHold, formSessions, formTrend } from '../lib/formHistory.ts';
import { progressedWorkingSet } from '../lib/trainingProgress.ts';
import { readResults } from '../lib/trackedSet.ts';
import type { WorkoutSessionRecord, WorkoutSetResult } from '../lib/api';

type Form = NonNullable<WorkoutSetResult['form']>;
const clean = (full = 10): Form => ({ full, short: 0, clean: full, flagged: [] });
const kneesIn = (count: number): Form => ({ full: 10, short: 0, clean: 10 - count, flagged: Array.from({ length: count }, (_, i) => ({ rep: i + 1, issues: ['knee_valgus'] })) });
const session = (day: number, sets: Partial<WorkoutSetResult>[]): WorkoutSessionRecord => ({ _id: `w${day}`, exerciseIds: ['squat'], startedAt: `2026-01-${String(day).padStart(2, '0')}T08:00:00Z`, status: 'completed',
  sets: sets.map((set, index) => ({ setId: `squat:${index}`, exerciseId: 'squat', setIndex: index, reps: 10, loadKg: 40, status: 'completed', source: 'manual', detectedReps: 10, ...set })) });

test('shows a problem getting better between sessions', () => {
  const [trend] = formTrend(formSessions([session(1, [{ form: kneesIn(5) }]), session(5, [{ form: kneesIn(2) }])], 'squat'));
  assert.deepEqual([trend.label, trend.now, trend.before, trend.direction], ['knees in', 2, 5, 'better']);
  assert.deepEqual(formTrend(formSessions([session(1, [{ form: kneesIn(5) }])], 'squat')), []);
});
test('a small change is not called a trend', () => {
  assert.equal(formTrend(formSessions([session(1, [{ form: kneesIn(2) }]), session(5, [{ form: kneesIn(4) }])], 'squat'))[0].direction, 'worse');
  assert.equal(formTrend(formSessions([session(1, [{ form: kneesIn(2) }, { form: clean() }]), session(5, [{ form: kneesIn(3) }, { form: clean() }])], 'squat'))[0].direction, 'same');
});
test('accuracy compares the camera with what was saved', () => {
  const workouts = [session(1, [{ detectedReps: 11 }, {}, { detectedReps: 14 }, { detectedReps: undefined }])];
  assert.deepEqual(countAccuracy(workouts, 'squat'), { sets: 3, exact: 1, withinOne: 2, averageMiss: 1.7 });
  assert.equal(countAccuracy(workouts, 'curl'), null);
});
test('form is ignored when the camera had miscounted the set', () => {
  assert.equal(formSessions([session(1, [{ detectedReps: 14, form: kneesIn(8) }])], 'squat').length, 0);
});
test('poor form holds the weight and says why; clean or untracked sets still go up', () => {
  const suggest = (form?: Form) => progressedWorkingSet([session(1, [{}, {}]), session(4, [{ form }, { form }])], 'squat', 'dumbbell', '2026-01-08T08:00:00Z', false, { reps: 10, sets: 2 }, 'kg')!;
  assert.equal(suggest(clean()).weightKg, 41);
  assert.equal(suggest().weightKg, 41);
  const held = suggest({ full: 6, short: 4, clean: 6, flagged: [] });
  assert.equal(held.weightKg, 40);
  assert.match(held.note!, /flagged 8 of 20, mostly cut short\. Stay at this weight/);
  assert.equal(formHold([{ ...session(1, [{ form: kneesIn(1) }]).sets![0] }]), null);
});
test('a damaged report in the device draft is dropped', () => {
  const row = { full: 1, partial: 0, issues: [] };
  assert.deepEqual(Object.keys(readResults({ a: { ...row, form: clean(1) }, b: { ...row, form: { full: 1 } } })), ['a']);
});
