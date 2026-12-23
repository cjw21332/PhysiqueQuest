import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const player = read('./android/app/src/main/java/com/physiquequest/app/IntroOverlay.kt');

test('the player jumps to the moments the film was cut for', () => {
  const scene = read('./intro/intro.py').match(/FPS, HITS, LOCK, HOLD, GO, END = (\d+), \(([^)]+)\), ([\d.]+), ([\d.]+), ([\d.]+), ([\d.]+)/);
  const cut = read('./intro/finish.py').match(/FPS, HOLD, GO, END, SPARE, LOOP, CREAM = (\d+), ([\d.]+), ([\d.]+), ([\d.]+), (\d+), (\d+),/);
  const [fps, hits, lock, hold, go, end] = scene.slice(1);
  assert.deepEqual(cut.slice(1, 5), [fps, hold, go, end]);
  const ms = seconds => Math.round(Math.round(seconds * fps) / fps * 1000); // the film can only change on a whole frame
  const value = name => Number(player.match(new RegExp(`const val ${name} = (\\d+)`))[1]);
  const loop = ms(end) + cut[5] / fps * 1000;
  assert.deepEqual(['HOLD', 'GO', 'END', 'LOOP', 'LOOP_END'].map(value), [ms(hold), ms(go), ms(end), loop, loop + cut[6] / fps * 1000]);
  const felt = player.match(/HITS = listOf\(([^)]+)\)/)[1].split(',').map(Number);
  [...hits.split(','), lock].forEach((seconds, i) => assert.ok(Math.abs(felt[i] - seconds * 1000) <= 20, `hit ${i} is felt when it is seen`));
});

test('the intro plays however the app is opened, can be skipped, and always leaves', () => {
  const start = player.match(/fun start\(activity: Activity\)[\s\S]*?\n    \}\n/)[0];
  assert.equal(start.match(/return false/g).length, 1); // only an app that is not the release build goes without
  assert.doesNotMatch(player, /ACTION_MAIN|NOTIFICATION_RESPONSE_KEY|makeWay|TRANSITION_ANIMATION_SCALE/);
  assert.match(player, /ANIMATOR_DURATION_SCALE, 1f\) != 0f[\s\S]*postOnAnimation\(this\)/); // with animations off the fades are drawn by hand
  assert.match(player, /text = "Skip intro"[\s\S]*setOnClickListener \{ leave\(160\) \}/);
  assert.match(player, /fun leave[\s\S]*film\.visibility = INVISIBLE[\s\S]*fade\(this, 0f/); // the video never shows through the fade
  assert.match(player, /main\.postDelayed\(\{ leave\(200\) \}, LAST_RESORT\)/);
  assert.match(player, /surfaceDestroyed[^\n]*leave\(0\)/);
});
