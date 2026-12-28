import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { barPath, smoothPath, targetZone, zeroAxis } from '../lib/chartGeometry.ts';

test('a smooth line keeps every logged point and never overshoots it', () => {
  const points: [number, number][] = [[0, 10], [10, 10], [20, 80], [30, 40], [30, 45], [60, 5]];
  const path = smoothPath(points), numbers = path.match(/-?[\d.]+/g)!.map(Number);
  for (const [x, y] of points) assert.ok(path.includes(`${x} ${y}`));
  assert.ok(numbers.every(Number.isFinite));
  // Control points of each piece stay between its two ends.
  points.slice(1).forEach(([, y], i) => {
    const [c1, c2] = [numbers[2 + i * 6 + 1], numbers[2 + i * 6 + 3]], low = Math.min(y, points[i][1]) - 0.01, high = Math.max(y, points[i][1]) + 0.01;
    assert.ok(c1 >= low && c1 <= high && c2 >= low && c2 <= high, `piece ${i}`);
  });
  assert.equal(smoothPath([]), '');
  assert.equal(smoothPath([[1, 2]]), 'M1 2');
});

test('bars, axis and target zones handle their edges', () => {
  assert.ok(!barPath(0, 100, 20, 100, 6).includes('NaN'));
  assert.deepEqual(zeroAxis(0).ticks, [1, 0]);
  assert.ok(zeroAxis(2350).high >= 2350);
  assert.deepEqual([1799, 1800, 2200, 2201].map(value => targetZone(value, 2000)), ['below', 'near', 'near', 'over']);
});
