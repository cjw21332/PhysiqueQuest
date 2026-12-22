import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { endOfDay, localDate, localDateString, recentRange, validCustomRange } from '../lib/progressDates.ts';

test('recent ranges include today and match the analytics periods', () => {
  const now = new Date(2026, 0, 5, 14), from = (range: '7D' | '30D' | '90D' | '1Y') => localDateString(recentRange(range, now).start);
  assert.equal(localDateString(recentRange('7D', now).end), '2026-01-05');
  assert.deepEqual([from('7D'), from('30D'), from('90D'), from('1Y')], ['2025-12-30', '2025-12-07', '2025-10-07', '2025-01-07']);
});
test('custom range stays between account creation and today', () => {
  const valid = (from: string, to: string) => validCustomRange(from, to, '2026-01-15', '2026-11-12');
  assert.equal(valid('2026-01-15', '2026-11-12'), true);
  assert.equal(valid('2026-01-14', '2026-11-12'), false);
  assert.equal(valid('2026-02-01', '2026-11-13'), false);
  assert.equal(valid('2026-05-01', '2026-04-01'), false);
  assert.equal(valid('', '2026-11-12'), false);
});
test('date inputs are local and invalid dates are rejected', () => {
  assert.equal(localDate('2026-02-30'), null);
  assert.equal(localDateString(localDate('2026-11-08')!), '2026-11-08');
  assert.equal(endOfDay(localDate('2026-11-08')!).getHours(), 23);
});
