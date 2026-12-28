import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

// The app imports without extensions; Node needs them.
registerHooks({ resolve: (specifier, context, next) => next(specifier.startsWith('./') && !/\.\w+$/.test(specifier) ? `${specifier}.ts` : specifier, context) });
const { areSuggestedDays, findSplit, recommendedSplit, splitFits, splitGroups, splitName, splitWeek, splitWeekdays, sessionMuscles, sessionWord } = await import('../lib/trainingSplits.ts');
const words = (id, count) => splitWeek(findSplit(id), splitWeekdays(id, count)).map(day => day ? sessionWord(day.title) : 'Rest').join(' ');
const ids = list => list.map(item => item.id);

test('each day count lists only its own splits, without twins, and keeps an earlier choice visible', () => {
  assert.deepEqual(ids(splitGroups(2).main), ['fb-ab-2', 'ul-2', 'push-pull-2']);
  assert.deepEqual(ids(splitGroups(3).main), ['fbeod', 'u-l-fb-3', 'ppl-3', 'u-l-u-3', 'l-u-l-3', 'fb-strength-3']);
  assert.ok(!ids(splitGroups(4).main).includes('fbeod'));
  assert.ok(ids(splitGroups(4, 'fbeod').main).includes('fbeod'));
  assert.ok(ids(splitGroups(3, 'fb-u-l-3').main).includes('fb-u-l-3'));
  assert.ok(splitFits('fbeod', 4) && splitFits('fb-u-l-3', 3) && !splitFits('ul-4', 3) && splitFits('', 7));
  assert.deepEqual(splitGroups(7).main, []);
});

test('a condition moves its gentle program out of the folded group', () => {
  const { forYou, gentle } = splitGroups(3, '', ['Knee injury']);
  assert.deepEqual(ids(forYou), ['knee-friendly-3']);
  assert.ok(!ids(gentle).includes('knee-friendly-3') && gentle.length === 4);
});

test('one listed split is recommended per day count, whatever the goal', () => {
  for (const goal of ['Strength', 'Build muscle', 'Weight loss', undefined]) for (const activity of ['Sedentary', 'Active', undefined]) for (let count = 1; count <= 6; count++) {
    const id = recommendedSplit(count, { goal, activity });
    assert.ok(ids(splitGroups(count).main).includes(id), `${count} ${goal} ${activity}: ${id}`);
  }
});

test('the week keeps its rest days and repeats sessions the way the planner does', () => {
  assert.equal(words('phul-4', 4), 'Upper Lower Rest Upper Lower Rest Rest');
  assert.equal(words('phat-5', 5), 'Upper Lower Rest Back Lower Chest Rest');
  assert.equal(words('fbeod', 3), 'Full Rest Full Rest Full Rest Rest');
  assert.deepEqual(splitWeek(findSplit('fbeod'), [0, 1, 3, 4]).filter(Boolean).map(day => day.title), ['Full Body A', 'Full Body B', 'Full Body A', 'Full Body B']);
  assert.equal(splitWeek(findSplit('ppl-3'), [1, 2, 6])[6].title, 'Legs');
  for (let count = 1; count <= 7; count++) assert.equal(splitWeekdays('', count).length, count);
});

test('suggested days can move, days the person picked cannot', () => {
  assert.ok(areSuggestedDays([0, 1, 3, 4]) && areSuggestedDays([0, 1, 2, 3, 4]));
  assert.ok(!areSuggestedDays([0, 1, 3]));
});

test('names drop the day count the list already shows, and muscles come from the exercises', () => {
  assert.equal(splitName(findSplit('fb-hf')), 'Full Body');
  assert.equal(splitName(findSplit('ppl-3')), 'PPL: Push / Pull / Legs');
  assert.equal(sessionMuscles(['bench', 'row_bb', 'ohp']), 'chest, back, shoulders');
});
