import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
const source = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
test('video review stays on the phone and reports never fabricate a score', async () => {
  const camera = await source('sections/Coach/CameraCheck.tsx');
  const api = await source('lib/api.ts');
  const report = await source('sections/Coach/WorkoutReport.tsx');
  const breakdown = await source('sections/Coach/VideoBreakdown.tsx');
  assert.doesNotMatch(camera + breakdown, /analyzePose|fetch\(|\bapi\./, 'the video is never uploaded');
  assert.match(camera, /Your video stays on this phone/);
  assert.match(breakdown, /value === null \? 'Hidden'/, 'a joint the camera cannot see is never given a number');
  assert.match(api, /\/pose\/status/);
  assert.doesNotMatch(report, /form score/i);
  assert.doesNotMatch(report, /\d+%/);
});
