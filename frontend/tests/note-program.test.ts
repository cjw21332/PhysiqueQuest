import assert from 'node:assert/strict';
import test from 'node:test';
import { readNote } from '../lib/noteProgram.ts';
import { availableEquipment, completeNotes, headsOf, longerDuration, newDay, withAdditions, type CompleteOptions } from '../lib/noteSuggest.ts';

const noteToProgram = (text: string, id: string, dayId: (index: number) => string, days?: string[]) => readNote(text, id, dayId, days)?.program ?? null;
const read = (text: string, days?: string[]) => readNote(text, 'p', index => `d${index}`, days)!;
const shape = (text: string) => read(text).program.days.map(day => [day.title, day.exercises.map(row => `${row.name} ${row.sets}x${row.reps ?? '?'}${row.weight === undefined ? '' : ` ${row.weight}${row.unit}`}`)]);

// Transcribed from the user's phone note "Workout Program" (2026-11-25).
const NOTE = `Workout Program
PPLUL
PUSH
PULL
LEGS
UPPER
LOWER

PUSH DAY - 11/25/26
Start - 1:00 PM
End -  PM

3. Incline Chest Machine Press
Working set:
20 kg x 8 ✅
20 kg x 8 ✅
20 kg x 8 ✅

2. Dumbbell Shoulder Press
Working set:
15 kg x 8 ✅
15 kg x 8 ✅
12.5 kg x 10 ✅

1. Smith Machine Bench Press
Warmup set:
Smith machine bar x 10 ✅
Smith machine bar + 15 kg x 10 ✅

Working set:
Smith machine bar + 25 kg x 8 ✅
Smith machine bar + 25 kg x 10 ✅
smith machine bar + 25 kg x 10 ✅

4. Cable Lateral Raises
Working set:
17 lbs x 15 ✅
17 lbs x 13 ✅

6. Preacher Curl
Working set:
EZ bar+ 10 kg x 10 ✅
EZ bar + 15 kg x 8 ✅
EZ bar + 15 kg x 8 ✅

PULL DAY - 11/12/26
1. Wide Grip Lat Pulldown
Warmup set:
55 lbs x 15 ✅

Working set:
77 lbs x 8 ✅
77 lbs x 8 ✅
88 lbs x 8 ✅

Leg Day

Start - 1:25 pm
End - 3:19 pm

Stretching:
- 5 mins treadmill
- Front to back leg swings

1. Deadlift (Conventional or Sumo): 5 sets x 5 reps
Working set:
70 kg x 5 ✅
70 kg x 5 ✅

6. Roman Chair Leg Raise: 3 sets x 10-20 reps
12 reps ✅
10 reps ✅

UPPER DAY WORKOUT

CHEST

1. Smith Machine Bench Press
Warm-up sets:
Smith Machine Bar × 10 ✅

Working sets:
Bar + 20 kg × 10 ✅
Bar + 30 kg × 4 ✅

BACK

3. Chest-Supported T-Bar Row
Working sets:
30 kg × 12 ✅
32.5 kg × 10 ✅`;

test('a phone workout note becomes a PPLUL draft program with working-set weights', () => {
  const program = noteToProgram(NOTE, 'prog_test', index => `day_${index}`, ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']);
  assert.ok(program);
  assert.equal(program.name, 'Workout Program');
  assert.deepEqual(program.days.map(day => [day.title, day.weekday]), [['Push', 0], ['Pull', 1], ['Legs', 2], ['Upper', 3]]);
  assert.deepEqual(readNote(NOTE, 'p', index => `d${index}`)!.missing, ['Lower']);

  const push = program.days[0].exercises;
  assert.deepEqual(push.map(item => item.name), ['Smith Machine Bench Press', 'Dumbbell Shoulder Press', 'Incline Chest Machine Press', 'Cable Lateral Raises', 'Preacher Curl']);
  assert.deepEqual({ weight: push[4].weight, loadBase: push[4].loadBase, reps: push[4].reps }, { weight: 15, loadBase: 'EZ bar', reps: '8-10' }, '"EZ bar + 15 kg" keeps its EZ bar');
  // "Smith machine bar + 25 kg": 25 kg of plates on the bar, not 25 kg in total.
  assert.deepEqual({ sets: push[0].sets, reps: push[0].reps, weight: push[0].weight, loadBase: push[0].loadBase, unit: push[0].unit, equipment: push[0].equipment }, { sets: 3, reps: '8-10', weight: 25, loadBase: 'Bar', unit: 'kg', equipment: 'Smith machine' });
  assert.equal(push[1].loadBase, undefined, 'dumbbells have no bar');
  assert.deepEqual({ sets: push[3].sets, weight: push[3].weight, unit: push[3].unit }, { sets: 2, weight: 17, unit: 'lbs' });

  const pulldown = program.days[1].exercises[0];
  assert.deepEqual({ sets: pulldown.sets, reps: pulldown.reps, weight: pulldown.weight, unit: pulldown.unit }, { sets: 3, reps: '8', weight: 88, unit: 'lbs' });

  const legs = program.days[2].exercises;
  assert.deepEqual(legs.map(item => [item.name, item.sets, item.reps]), [['Deadlift', 5, '5'], ['Roman Chair Leg Raise', 3, '10-20']]);
  assert.equal(legs[1].weight, undefined);

  const upper = program.days[3].exercises;
  assert.deepEqual(upper.map(item => [item.name, item.targetMuscle, item.weight, item.loadBase]), [['Smith Machine Bench Press', 'Chest', 30, 'Bar'], ['Chest-Supported T-Bar Row', 'Back', 32.5, undefined]]);
  assert.ok(program.days.every(day => day.exercises.every(item => item.restSets === 30 && item.exerciseId.length <= 80)));
});

test('notes without exercises produce no program', () => {
  assert.equal(noteToProgram('Groceries\nmilk\neggs', 'p', i => `d${i}`), null);
});

test('notes in other styles are read too', () => {
  assert.deepEqual(shape('Monday: Chest & Triceps\n- Bench press 3x8 60kg\n- Tricep pushdown 4 x 10-12 @ 25 kg\n\nThu - Back and Biceps\n• Lat Pulldown 3 sets x 10 reps\n• Barbell row: 60kg 3x8'), [
    ['Chest + Triceps', ['Bench Press 3x8 60kg', 'Tricep Pushdown 4x10-12 25kg']],
    ['Back + Biceps', ['Lat Pulldown 3x10', 'Barbell Row 3x8 60kg']],
  ]);
  assert.deepEqual(read('Monday: Chest & Triceps\n- Bench press 3x8\nThu - Back\n- Barbell row 3x8').program.days.map(day => day.weekday), [0, 3]);
  // A name on its own line, weights without a unit, and no day at all.
  assert.deepEqual(shape('Bench press\n60 x 8\n60 x 8\n65 x 6\nGoblet squat\n24kg 12 reps\n24kg 12 reps'), [['Workout', ['Bench Press 3x6-8 65kg', 'Goblet Squat 2x12 24kg']]]);
  assert.deepEqual(shape('Day 1\n1. Squat 5x5 100kg\nDay 2\n1. Deadlift 1x5 140kg').map(day => day[0]), ['Day 1', 'Day 2']);
});

test('markdown, other apps, rep lists and Tagalog days are read', () => {
  assert.deepEqual(shape('## Push\n**Bench Press** - 4x8 - 80kg\n* Incline DB press 3x10 @ 24kg\n* Dips 3xAMRAP'), [['Push', ['Bench Press 4x8 80kg', 'Incline Dumbbell Press 3x10 24kg', 'Dips 3xAMRAP']]]);
  const strong = read('Chest Day\n\nBench Press (Barbell)\nSet 1: 60 kg x 10\nSet 2: 65 kg x 6\n\nChest Press (Machine)\nSet 1: 30 kg x 12').program.days;
  assert.deepEqual(strong.map(day => day.exercises.map(row => [row.name, row.sets, row.weight, row.equipment])), [[['Bench Press', 2, 65, 'Barbell'], ['Chest Press', 1, 30, 'Machine']]]);
  assert.deepEqual(shape('Upper\nBench press: 8, 8, 6 @ 60kg\nLat pulldown: 12, 10, 10 @ 45kg'), [['Upper', ['Bench Press 3x6-8 60kg', 'Lat Pulldown 3x10-12 45kg']]]);
  const linggo = read('Lunes - Dibdib at triceps\n1. Bench press\n40kg x 10\nMiyerkules - Likod\n1. Lat pulldown\n35kg x 12').program.days;
  assert.deepEqual(linggo.map(day => [day.title, day.weekday]), [['Chest + Triceps', 0], ['Back', 2]]);
});

test('the same day logged on several dates is one day, as last trained', () => {
  assert.deepEqual(shape('Push Day - 11/12/26\n1. Bench Press\n50 kg x 8\n50 kg x 8\n2. Dips\n10 reps\n\nPush Day - 11/25/26\n1. Bench Press\n55 kg x 8\n55 kg x 7'), [['Push', ['Bench Press 2x7-8 55kg', 'Dips 1x10']]]);
});

const complete = (text: string, checked: string[] = [], more: Partial<CompleteOptions> = {}) => {
  const { program, missing } = read(text), { tools, bench } = availableEquipment(program, checked);
  const result = completeNotes(program, missing, { tools, bench, setsFor: () => 3, ...more });
  return { ...result, program, tools, bench, of: (title: string) => { const id = program.days.find(day => day.title === title)?.id ?? newDay(title); return result.additions.filter(item => item.day === id).map(item => `${item.head}: ${item.name}`); } };
};

test('the owner\'s own note: biceps on push, so triceps on pull, and every head is reached', () => {
  const result = complete(NOTE);
  assert.deepEqual(result.of('Push'), ['Biceps, long head: Incline Dumbbell Curl', 'Brachialis: Dumbbell Hammer Curl'], 'chest, shoulders and the short head are already there');
  assert.ok(result.of('Pull').includes('Triceps, side head: Cable Triceps Pushdown') && result.of('Pull').includes('Triceps, long head: Overhead Cable Triceps Extension'), result.of('Pull').join());
  assert.ok(result.of('Pull').some(item => item.startsWith('Upper back')));
  assert.ok(!result.additions.some(item => item.day === 'd1' && /Biceps|Brachialis/.test(item.head)));
  assert.ok(!result.of('Pull').some(item => item.startsWith('Lower back')), 'the deadlift on leg day has it');
  assert.deepEqual(result.newDays, ['Lower']);
  assert.ok(result.of('Lower').length >= 5);
});

test('only dumbbells and a floor: nothing asks for a bench', () => {
  const result = complete('Push\n1. Dumbbell Lateral Raise 3x12 8kg\nPull\n1. Dumbbell Curl 3x12 10kg', ['Dumbbells'], { scheduleDays: 2 });
  assert.equal(result.bench, false);
  assert.deepEqual(result.of('Push'), ['Middle chest: Dumbbell Floor Press', 'Front delts: Standing Dumbbell Shoulder Press', 'Upper chest: Standing Dumbbell Upward Fly', 'Triceps, side head: Dumbbell Triceps Kickback', 'Triceps, long head: Overhead Dumbbell Triceps Extension']);
  assert.deepEqual(result.of('Pull').map(item => item.split(':')[0]), ['Lats', 'Upper back', 'Rear delts', 'Traps', 'Biceps, long head', 'Brachialis', 'Lower back']);
  assert.ok(result.additions.every(item => ['Dumbbells', 'Bodyweight'].includes(item.equipment) && !/bench|incline|seated|chest-supported/i.test(item.name)));
  // A bench in the notes counts.
  assert.equal(complete('Push\n1. Dumbbell Bench Press 3x8 20kg', ['Dumbbells']).bench, true);
});

test('equipment is the notes plus Training preference, and most of a gym means a full gym', () => {
  assert.deepEqual(complete('Push\n1. Cable Fly 3x12 10kg', ['Dumbbells']).tools, ['Cable', 'Dumbbells']);
  assert.equal(availableEquipment(read(NOTE).program).fullGym, true);
  assert.equal(availableEquipment(read('Push\n1. Cable Fly 3x12 10kg').program).fullGym, false);
  assert.ok(complete('Push\n1. Push-Up 3x12', ['Full gym']).tools.includes('Barbell'));
});

test('nothing written is changed, and what is added is not there twice', () => {
  const { program, additions, newDays } = complete(NOTE);
  const done = withAdditions(program, additions, newDays, () => 'd9', () => ({ sets: 3, reps: '8-12', unit: 'kg', restSets: 120, restNext: 180 }), [0, 1, 2, 3, 4]);
  program.days.forEach((day, index) => assert.deepEqual(done.days[index].exercises.slice(0, day.exercises.length), day.exercises));
  assert.deepEqual(done.days.map(day => [day.title, day.weekday]), [['Push', 0], ['Pull', 1], ['Legs', 2], ['Upper', 3], ['Lower', 4]]);
  assert.ok(done.days.every(day => new Set(day.exercises.map(row => row.name.toLowerCase())).size === day.exercises.length && new Set(day.exercises.map(row => row.exerciseId)).size === day.exercises.length));
});

test('recovery: a full day gets nothing more, and no muscle gets too much', () => {
  const heavy = 'Push\n' + ['Bench Press', 'Incline Press', 'Cable Fly', 'Shoulder Press', 'Lateral Raise', 'Dips'].map((name, index) => `${index + 1}. ${name} 4x10 20kg`).join('\n');
  assert.deepEqual(complete(heavy, ['Full gym']).additions, [], '24 sets are enough for one day');
  for (const text of [NOTE, 'Push\n1. Bench 1x8 40kg\nPull\n1. Row 1x8 40kg\nLegs\n1. Squat 1x5 60kg']) {
    const { program, additions, newDays } = complete(text, ['Full gym']);
    for (const day of [...program.days.map(day => ({ id: day.id, sets: day.exercises.reduce((sum, row) => sum + row.sets, 0) })), ...newDays.map(title => ({ id: newDay(title), sets: 0 }))]) assert.ok(day.sets + additions.filter(item => item.day === day.id).length * 3 <= 24);
  }
  // One set of bench is not enough chest for a push day.
  assert.ok(complete('Push\n1. Bench Press 1x8 40kg\n2. Incline Press 1x8 30kg', ['Full gym']).of('Push').some(item => /chest/.test(item)));
});

test('the schedule decides whether a new day fits, and the health profile what is in it', () => {
  const two = 'Push\n1. Bench Press 3x8 40kg\nPull\n1. Barbell Row 3x8 40kg';
  assert.deepEqual(complete(two, [], { scheduleDays: 2 }).newDays, []);
  assert.deepEqual(complete('Push\n1. Shoulder Press 3x8 14kg\nPull\n1. Barbell Curl 3x8 20kg').newDays, ['Legs'], 'a push day without chest is filled, not doubled');
  assert.deepEqual(complete(two, [], { scheduleDays: 3 }).newDays, ['Legs']);
  assert.deepEqual(complete('Bench press 3x8 60kg').newDays, [], 'one workout stays one workout');
  const careful = complete(two, ['Full gym'], { conditions: ['Knee injury', 'Shoulder impingement'] }).additions.map(item => item.name).join();
  assert.doesNotMatch(careful, /Squat|Leg Press|Leg Extension|Shoulder Press|Lateral Raise|Overhead/);
});

test('every suggestion trains the head it is suggested for', () => {
  for (const day of ['Push', 'Pull', 'Legs', 'Upper', 'Full Body', 'Shoulders', 'Arms']) for (const tool of ['Barbell', 'Dumbbells', 'Cable', 'Machine', 'Smith machine', 'Resistance bands', 'Kettlebell', 'Pull-up bar']) {
    const { program } = read(`${day}\n1. Neck Harness 1x10`);
    for (const bench of [true, false]) {
      const { additions } = completeNotes(program, [], { tools: [tool], bench, setsFor: () => 3 });
      const again = completeNotes({ ...program, days: [{ ...program.days[0], exercises: additions.map(item => ({ ...program.days[0].exercises[0], sets: 3, name: item.name })) }] }, [], { tools: [tool], bench, setsFor: () => 3 });
      assert.ok(additions.every(item => headsOf(item.name).length), day);
      assert.ok(again.additions.every(item => !additions.some(other => other.head === item.head)), `${day} with ${tool}: ${again.additions.map(item => item.head)}`);
    }
  }
});

test('the session length grows only when a workout runs over', () => {
  assert.equal(longerDuration(45, '45 min'), null);
  assert.equal(longerDuration(55, '45 min'), '60 min');
  assert.equal(longerDuration(75, '60 min'), '60+ min');
  assert.equal(longerDuration(120, '60+ min'), null);
});
