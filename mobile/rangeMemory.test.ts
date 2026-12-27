import { expect, it } from 'vitest';
import { rangeMemory } from './rangeMemory';

it('keeps a range for one workout, per exercise', () => {
  rangeMemory.set('Squat', { left: 80 }, 0);
  expect(rangeMemory.get('Squat', 60 * 60 * 1000)).toEqual({ left: 80 });
  expect(rangeMemory.get('Curl', 0)).toBeUndefined();
  expect(rangeMemory.get('Squat', 4 * 60 * 60 * 1000)).toBeUndefined();
  rangeMemory.forget('Squat');
  expect(rangeMemory.get('Squat', 0)).toBeUndefined();
});
