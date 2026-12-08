import assert from 'node:assert/strict';
import test from 'node:test';
import { weeklyInsight } from '../sections/Home/weeklyInsight.ts';

const base = { today: '2026-12-08', meals: [], water: [], trainingDates: [], recordDates: [], calorieTarget: 2000, proteinTarget: 150 };

test('averages only days with logged food inside the last 7 days', () => {
  const result = weeklyInsight({ ...base, meals: [
    { date: '2026-12-08', calories: 1000, protein: 60 }, { date: '2026-12-08', calories: 800, protein: 40 },
    { date: '2026-12-02', calories: 2200, protein: null },
    { date: '2026-12-01', calories: 5000, protein: 300 }, // 8 days ago: outside the window
  ] });
  assert.equal(result.loggedDays, 2);
  assert.equal(result.avgCalories, 2000);
  assert.equal(result.avgProtein, 100);
  assert.match(result.highlight, /Protein averaged 100 g of your 150 g/);
});

test('counts training days, water-goal days and records in the window', () => {
  const result = weeklyInsight({ ...base, trainingDates: ['2026-12-08', '2026-12-08', '2026-12-05', '2026-11-30'], water: [{ date: '2026-12-07', glasses: 8 }, { date: '2026-12-06', glasses: 5 }], recordDates: ['2026-12-04'] });
  assert.equal(result.trainingDays, 2);
  assert.equal(result.waterGoalDays, 1);
  assert.equal(result.newRecords, 1);
  assert.equal(result.highlight, 'You set 1 new personal record this week.');
});

test('asks for logging when the week is empty', () => {
  const result = weeklyInsight(base);
  assert.equal(result.avgCalories, null);
  assert.equal(result.highlight, 'Log your meals to see your weekly nutrition here.');
});
