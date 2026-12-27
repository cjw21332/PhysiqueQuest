import assert from 'node:assert/strict';
import test from 'node:test';
import { soreReportFor, type SoreArea } from '../lib/soreAreas.ts';

const sore = (area: SoreArea, exercise = 'x') => [{ area, exercise, at: '2026-12-27T00:00:00Z' }];
const hidden = (name: string, area: SoreArea, muscle = '') => Boolean(soreReportFor({ name, muscle }, sore(area)));

test('hides what loads the sore area and keeps what does not', () => {
  const cases: [SoreArea, string[], string[]][] = [
    ['Knee', ['Barbell Full Squat', 'dumbbell step-up', 'sled 45° leg press', 'Half Knee Bends', 'jump rope skipping'], ['barbell bench press', 'dumbbell biceps curl', 'cable seated row']],
    ['Shoulder', ['dumbbell lateral raise', 'push-up', 'Pull-ups', 'barbell bench press', 'upward facing dog'], ['barbell full squat', 'dumbbell hammer curl', 'lying leg curl']],
    ['Lower back', ['barbell deadlift', 'barbell bent over row', 'kettlebell swing', 'sit-up'], ['dumbbell bench press', 'dumbbell biceps curl', 'lever leg extension']],
    ['Wrist', ['push-up', 'barbell curl', 'Barbell Rollout'], ['lying leg curl', 'barbell full squat']],
    ['Elbow', ['triceps dips floor', 'cable pushdown', 'chin-up'], ['barbell full squat', 'dumbbell lateral raise']],
    ['Ankle', ['standing calf raise', 'walking lunge'], ['dumbbell bench press', 'dumbbell biceps curl']],
    ['Hip', ['barbell hip thrust', 'barbell deadlift'], ['dumbbell bench press', 'dumbbell biceps curl']],
    ['Neck', ['dumbbell shrug', 'crunch floor', 'Barbell Full Squat'], ['dumbbell biceps curl', 'lying leg curl']],
  ];
  for (const [area, out, kept] of cases) { for (const name of out) assert.ok(hidden(name, area), `${area} hides ${name}`); for (const name of kept) assert.ok(!hidden(name, area), `${area} keeps ${name}`); }
});
test('the muscle decides when the name says nothing', () => assert.ok(hidden('Isolation machine', 'Knee', 'quads')));
test('the exercise that hurt is always out; an unnamed spot rules out only that one', () => {
  assert.ok(soreReportFor({ name: 'Dumbbell  Biceps-Curl' }, sore('Knee', 'dumbbell biceps curl')));
  assert.ok(soreReportFor({ name: 'Plank' }, sore('Somewhere else', 'plank')));
  assert.equal(soreReportFor({ name: 'Squat' }, sore('Somewhere else', 'plank')), undefined);
});
