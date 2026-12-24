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

test('every landing is heard when it is seen, and nothing breaks up', () => {
  const [, , hits, lock] = read('./intro/intro.py').match(/FPS, HITS, LOCK, HOLD, GO, END = (\d+), \(([^)]+)\), ([\d.]+)/);
  const file = readFileSync(new URL('./android/app/src/main/res/raw/intro_open.wav', import.meta.url));
  assert.deepEqual([file.toString('latin1', 0, 4), file.readUInt16LE(22), file.readUInt32LE(24), file.readUInt16LE(34), file.toString('latin1', 36, 40)], ['RIFF', 2, 48000, 16, 'data']); // IntroSound.kt skips exactly these 44 bytes
  const sound = new Int16Array(file.buffer.slice(file.byteOffset + 44, file.byteOffset + file.length));
  const power = (from, to) => { let sum = 0; const a = Math.round(from * 48000) * 2, b = Math.round(to * 48000) * 2; for (let i = a; i < b; i++) sum += sound[i] ** 2; return sum / (b - a); };
  for (const at of [...hits.split(','), lock].map(Number)) assert.ok(power(at, at + .02) > 4 * power(at - .03, at - .005), `the landing at ${at} s is heard`);
  assert.ok(sound.every(value => Math.abs(value) < 32000));
});

test('the sound follows the film, respects silent mode and music, and stops with the intro', () => {
  const sound = read('./android/app/src/main/java/com/physiquequest/app/IntroSound.kt');
  assert.match(sound, /\(audio\.ringerMode == AudioManager\.RINGER_MODE_NORMAL \|\| disturb\) && !audio\.isMusicActive/);
  assert.match(player, /sound\.opens \{ try \{ film\.currentPosition \}/);
  assert.match(player, /fun leave\([\s\S]*?sound\.stop\(/);
});
