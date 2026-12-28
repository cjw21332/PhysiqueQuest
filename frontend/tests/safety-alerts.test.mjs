import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
const source = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
test('Me omits the removed manual alert test while retaining persisted safety settings and the alert API', async () => {
  const me = await source('sections/Me Section/MeSection.tsx') + await source('sections/Me Section/Settings.tsx');
  const api = await source('lib/api.ts');
  assert.doesNotMatch(me, /sendSafetyAlert|Test emergency alert|Emergency alert log/);
  assert.match(me, /useSettings/);
  assert.match(me, /save\(\{ inactivity: !settings\.inactivity \}/);
  assert.match(api, /\/safety\/alerts/);
});

const light = hex => [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16) / 255).map(v => v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((sum, v, i) => sum + v * [.2126, .7152, .0722][i], 0);
const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((m, n) => n - m); return (x + .05) / (y + .05); };

test('the web alarm can be read in every state, and says who was told before the stop button', async () => {
  const css = await source('sections/Coach/emergency-alarm.css'), theme = await source('app/theme.css'), view = await source('sections/Coach/InactivityViews.tsx');
  const color = name => theme.match(new RegExp(`--${name}: (#[0-9a-f]{6})`))[1];
  const tones = [...css.matchAll(/--tone: var\(--([\w-]+)\)/g)].map(match => match[1]);
  assert.equal(tones.length, 3);
  for (const tone of tones) assert.ok(contrast(color('raised'), color(tone)) >= 4.5, tone);
  for (const name of ['ink', 'muted']) assert.ok(contrast(color('red-light'), color(name)) >= 4.5, name);
  assert.ok(contrast(color('red-text'), '#ffffff') >= 4.5);
  assert.ok(view.indexOf('className={`ea-status') > 0 && view.indexOf('className={`ea-status') < view.indexOf('className="ea-dock"'));
  assert.match(css, /\.ea-dock \{ position: sticky; bottom: 0;/);
  for (const handler of ['onPointerDown={beginHold}', 'onPointerUp={cancelHold}', 'onPointerLeave={cancelHold}', 'onPointerCancel={cancelHold}', 'onBlur={cancelHold}']) assert.ok(view.includes(handler), handler);
});

test('the phone alarm can be read in every state and keeps its hold, its stop and its help for whoever finds it', async () => {
  const phone = await source('../mobile/PoseAlarmScreen.tsx');
  const L = Object.fromEntries([...phone.match(/const L = \{([^}]*)\}/)[1].matchAll(/(\w+): '(#[0-9a-f]{6})'/g)].map(match => [match[1], match[2]]));
  for (const tone of ['text', 'muted', 'green', 'red']) assert.ok(contrast(L.raised, L[tone]) >= 4.5, tone);
  for (const tone of ['text', 'muted']) assert.ok(contrast(L.bg, L[tone]) >= 4.5, tone);
  assert.ok(contrast(L.red, '#ffffff') >= 4.5);
  assert.match(phone, /HOLD_MS = 3000/);
  assert.match(phone, /onPressIn=\{beginHold\} onPressOut=\{clearHold\}/);
  assert.match(phone, /completed\.current = true;[\s\S]*onStop\(\);/);
  assert.match(phone, /If you found this phone/);
  assert.match(phone, /The alarm has no sound/);
});
