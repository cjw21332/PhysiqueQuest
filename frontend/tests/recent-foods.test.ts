import assert from 'node:assert/strict';
import test from 'node:test';
import { recentFoodNames } from '../sections/Scan/recentFoods.ts';

test('ranks account foods by frequency, then recency, within 30 days', () => {
  const meals = [
    { name: 'Egg', date: '2026-12-01', time: '07:00' },
    { name: 'egg', date: '2026-12-07', time: '07:00' },
    { name: 'Chicken adobo', date: '2026-12-06', time: '12:00' },
    { name: 'White rice', date: '2026-12-07', time: '12:00' },
    { name: 'Old food', date: '2026-10-01', time: '12:00' },
    { name: '  ', date: '2026-12-07' },
    { name: 'No date' },
  ];
  assert.deepEqual(recentFoodNames(meals, '2026-12-08'), ['egg', 'White rice', 'Chicken adobo']);
});

test('respects the limit and returns nothing for an empty diary', () => {
  const meals = Array.from({ length: 10 }, (_, i) => ({ name: `Food ${i}`, date: '2026-12-08', time: `0${i}:00` }));
  assert.equal(recentFoodNames(meals, '2026-12-08').length, 6);
  assert.deepEqual(recentFoodNames([], '2026-12-08'), []);
});
