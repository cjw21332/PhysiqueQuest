import assert from 'node:assert/strict';
import test from 'node:test';
import { goalCalorieEstimate, goalPace } from '../lib/goalProjection.ts';

const profile = { age: '30', weight: '70', weightUnit: 'kg', height: '170', heightUnit: 'cm', gender: 'Male', activity: 'Moderate' };

test('calorie estimate matches the dietary-plan formula and goal offsets', () => {
  assert.equal(goalCalorieEstimate(profile, 'General fitness'), 2510);
  assert.equal(goalCalorieEstimate(profile, 'Weight loss'), 2060);
  assert.equal(goalCalorieEstimate(profile, 'Build muscle'), 3010);
  assert.equal(goalCalorieEstimate({ ...profile, age: '16' }, 'Weight loss'), null);
  assert.equal(goalCalorieEstimate(profile, ''), null);
});

test('pace reports remaining weight, weekly change and a fast-pace warning', () => {
  assert.deepEqual(goalPace(80, 75, '2027-01-26', '2026-12-08'), { remaining: 5, perWeek: 0.7, fast: false, past: false, days: 49 });
  assert.equal(goalPace(80, 70, '2026-12-22', '2026-12-08')?.fast, true);
  assert.equal(goalPace(80, 75, '2026-12-01', '2026-12-08')?.past, true);
  assert.equal(goalPace(83, 75, '2026-12-10', '2026-12-09')?.days, 1);
  assert.equal(goalPace(80, 75, '', '2026-12-08'), null);
});
