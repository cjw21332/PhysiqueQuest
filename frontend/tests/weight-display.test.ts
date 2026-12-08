import assert from 'node:assert/strict';
import test from 'node:test';
import { convertWeightsInText } from '../lib/weightDisplay.ts';

test('converts every weight in a prescription to the chosen unit', () => {
  assert.equal(convertWeightsInText('2 × 8 @ 88 lbs', 'kg'), '2 × 8 @ 40 kg');
  assert.equal(convertWeightsInText('3 × 10 @ 32.5 kg', 'lbs'), '3 × 10 @ 72 lbs');
  assert.equal(convertWeightsInText('3 × 10 @ Bar + 25 kg', 'lbs'), '3 × 10 @ Bar + 55 lbs');
  assert.equal(convertWeightsInText('add 2.5 kg next session', 'lbs'), 'add 6 lbs next session');
});

test('leaves text unchanged when showing weights as logged or when already in that unit', () => {
  assert.equal(convertWeightsInText('2 × 8 @ 88 lbs', 'logged'), '2 × 8 @ 88 lbs');
  assert.equal(convertWeightsInText('2 × 8 @ 40 kg', 'kg'), '2 × 8 @ 40 kg');
  assert.equal(convertWeightsInText('Bodyweight', 'kg'), 'Bodyweight');
});
