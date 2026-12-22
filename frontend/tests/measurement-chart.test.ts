import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { measurementAxis } from '../lib/measurementChart.ts';

test('measurement axis uses half units for small changes and includes all values', () => {
  const axis = measurementAxis([84.5, 86])!;
  assert.deepEqual(axis.ticks, [86, 85.5, 85, 84.5]);
  const single = measurementAxis([85])!;
  assert.ok(single.low < 85 && single.high > 85);
  const mixed = measurementAxis([70.234, 74.6])!;
  assert.ok(mixed.low <= 70.234 && mixed.high >= 74.6);
  assert.equal(measurementAxis([]), null);
});
