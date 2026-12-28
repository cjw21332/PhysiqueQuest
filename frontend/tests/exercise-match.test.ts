import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createLibrary, linkToLibrary, searchOpen, withOpenExercises } from '../lib/openLibrary.ts';
import { EXERCISES } from '../lib/programCatalog.ts';
import { nativePatterns } from '../../backend/src/pose-tracker/exercise-registry.ts';

const data = JSON.parse(readFileSync(new URL('../public/open-exercises.json', import.meta.url), 'utf8'));
const library = createLibrary(data);
const named = (name: string, equipment = '') => library.find(name, equipment);

test('finds the exercise a gym name means', () => {
  for (const [written, meant] of Object.entries({
    'Overhand Dumbbell Row': 'Dumbbell Bent-Over Row', 'Underhand DB Row': 'Dumbbell Reverse-Grip Row', 'DB RDL': 'Dumbbell Romanian Deadlift', Skullcrushers: 'Barbell Lying Triceps Extension',
    'Lat Pulldowns': 'Lat Pulldown', 'Pull ups': 'Pull-Up', Bench: 'Barbell Bench Press', 'Rope Pushdown': 'Cable Rope Triceps Pushdown', 'Barbell Row': 'Barbell Bent-Over Row', 'Hammer Curls': 'Dumbbell Hammer Curl', Deadlift: 'Barbell Deadlift',
  })) assert.equal(named(written)?.name.toLowerCase(), meant.toLowerCase(), written);
});

test('a name that leaves out the movement, or has no demo with its equipment, gets the closest one', () => {
  assert.deepEqual([named('Overhead Triceps', 'Dumbbells')?.name, named('Overhead Triceps', 'Dumbbells')?.exact], ['Dumbbell Overhead Triceps Extension', false]);
  assert.deepEqual([named('Standing Low-To-High Dumbbell Fly', 'Dumbbells')?.name, named('Standing Low-To-High Dumbbell Fly')?.exact], ['Cable Low-to-High Fly', false]);
});

test('never takes another movement, stated equipment or position', () => {
  assert.equal(named('Neck Harness'), null);
  assert.equal(named('Zercher Moonwalk'), null);
  for (const [name, wrong] of [['Dumbbell Row', /barbell|cable|upright/i], ['Leg Curl', /biceps|ball/i], ['Incline Dumbbell Press', /decline|barbell/i], ['Cable Lateral Raise', /dumbbell|front/i], ['Reverse Grip Bench Press', /close/i], ['Seated Calf Raise', /standing/i], ['Front Raise', /lateral|calf/i], ['Cable Crossover Reverse Fly', /chest/i]] as const) assert.doesNotMatch(named(name)?.name ?? '', wrong, name);
});

test('every exercise of the app\'s own programs has a demo, steps and a movement the camera knows', () => {
  for (const row of Object.values(EXERCISES)) {
    const found = named(row.name, row.equipment);
    assert.ok(found, row.name);
    if (found.record) { assert.match(found.record.gifUrl!, /^https:.+\.webp$/); assert.ok(found.record.instructions!.length); }
  }
  for (const row of data.open) assert.ok(nativePatterns.has(row.pattern), row.id);
  assert.ok(Math.max(...data.open.map((row: { id: string }) => row.id.length + 5)) <= 80);
});

test('a note takes library ids once per day and keeps the names that were written', () => {
  const row = (exerciseId: string, name: string) => ({ exerciseId, name, equipment: 'Dumbbells' });
  const linked = linkToLibrary({ days: [{ exercises: [row('note-a', 'Overhand Dumbbell Row'), row('note-b', 'Dumbbell Bent Over Rows'), row('note-c', 'Neck Harness')] }, { exercises: [row('note-d', 'Dumbbell Bent Over Row')] }] }, library);
  const [first, second] = linked.days;
  assert.equal(first.exercises[0].name, 'Overhand Dumbbell Row');
  assert.ok(library.has(first.exercises[0].exerciseId));
  assert.equal(first.exercises[1].exerciseId, 'note-b'); // the same exercise twice in a day keeps its own sets
  assert.equal(first.exercises[2].exerciseId, 'note-c');
  assert.equal(new Set(first.exercises.map(item => item.exerciseId)).size, 3);
  assert.equal(second.exercises[0].exerciseId, first.exercises[0].exerciseId);
});

test('search and paging run through both libraries without repeats', () => {
  assert.equal(searchOpen(library, { search: 'overhand dumbbell row' })[0].name, 'Dumbbell Bent-Over Row');
  const server = (page: number) => ({ items: page === 1 ? [{ _id: 'one', name: 'One' }, { _id: 'two', name: 'Two' }] : [{ _id: 'three', name: 'Three' }], total: 3, page, limit: 2, pages: 2 });
  const pages = [1, 2, 3].map(page => withOpenExercises({ ...server(page), items: page > 2 ? [] : server(page).items }, library, { page, limit: 2 }));
  assert.equal(pages[0].total, 3 + library.records.length);
  const ids = pages.flatMap(page => page.items.map(item => item._id));
  assert.equal(ids.length, 6); assert.equal(new Set(ids).size, 6);
});

test('an older picture that is gone gets the open demo', () => {
  const [id] = Object.keys(data.stand);
  assert.match(library.repair({ _id: id, name: 'x', gifUrl: 'https://static.exercisedb.dev/media/x.gif' }).gifUrl!, /\.webp$/);
  assert.equal(library.repair({ _id: 'constructor', name: 'x' }).gifUrl, undefined);
});
