import assert from 'node:assert/strict';
import test from 'node:test';
import { createEmergencyAlert, emergencyMessage, mapMessage, textableNumber } from './emergencyAlert.mjs';

function setup(results) {
  const log = { texts: 0, status: [], relayed: [], timers: [] };
  const alert = createEmergencyAlert({
    sendText: async () => { log.texts++; return results.shift(); },
    setStatus: status => log.status.push(status), relay: event => log.relayed.push(event),
    wait: (run, ms) => { if (ms === 8000) run(); else log.timers.push(run); },
  });
  return { alert, log };
}
const details = { number: '+639171234567', message: 'm' };

test('a sent text is shown, recorded once, and owns the status', async () => {
  const { alert, log } = setup(['sent']);
  await alert.alarm(details);
  assert.equal(alert.ownsStatus, true);
  log.timers.forEach(run => run());
  assert.deepEqual([log.texts, log.status, log.relayed], [1, ['pending', 'sent'], [{ type: 'alarm', phoneText: 'sent' }]]);
});

test('a definite failure is tried three times; an unclear one never again', async () => {
  const failing = setup(['failed', 'failed', 'failed', 'sent']);
  await failing.alert.alarm(details);
  assert.deepEqual([failing.log.texts, failing.log.status.at(-1), failing.log.relayed], [3, 'failed', [{ type: 'alarm', phoneText: 'failed' }]]);
  const unclear = setup(['unknown', 'sent']);
  await unclear.alert.alarm(details);
  assert.deepEqual([unclear.log.texts, unclear.log.status.at(-1), unclear.log.relayed], [1, 'unknown', [{ type: 'alarm', phoneText: 'unknown' }]]);
});

test('stopping the alarm ends the retries and still records the alarm before the stop', async () => {
  let release; const log = { texts: 0, relayed: [] };
  const alert = createEmergencyAlert({ sendText: async () => { log.texts++; return 'failed'; }, setStatus: () => {}, relay: event => log.relayed.push(event.type), wait: (run, ms) => { if (ms === 8000) release = run; } });
  const running = alert.alarm(details);
  await new Promise(resolve => setImmediate(resolve));
  alert.stop(); release(); await running;
  assert.deepEqual([log.texts, log.relayed], [1, ['alarm', 'stop']]);
});

test('without a usable number nothing is texted and the page decides the status', async () => {
  const { alert, log } = setup([]);
  await alert.alarm({ number: null, message: 'm' });
  assert.deepEqual([log.texts, alert.ownsStatus, log.relayed], [0, false, [{ type: 'alarm' }]]);
});

test('numbers are cleaned; emergency lines, short codes and text are refused', () => {
  assert.equal(textableNumber('0917 123-4567'), '09171234567');
  assert.equal(textableNumber('+63 (917) 123 4567'), '+639171234567');
  for (const bad of ['911', '117', '2366', '', 'call me', '+63917123456789012', null, undefined]) assert.equal(textableNumber(bad), null);
});

test('the message names the person, the exercise and the time, and claims no emergency', () => {
  const text = emergencyMessage({ person: ' Juan ', exercise: 'Bench Press', at: '3:42 PM' });
  assert.match(text, /Juan stopped moving during Bench Press at 3:42 PM/);
  assert.match(text, /does not confirm an emergency/);
  assert.match(emergencyMessage({ exercise: 'Squat', at: '9:00' }), /Someone using PhysiqueQuest/);
});

test('an alarm recorded while a text is still going out never claims it failed', async () => {
  const relayed = [], timers = [];
  let answer; const alert = createEmergencyAlert({ sendText: () => new Promise(resolve => { answer = resolve; }), setStatus: () => {}, relay: event => relayed.push(event), wait: run => timers.push(run) });
  const running = alert.alarm(details);
  timers[0](); answer('sent'); await running;
  assert.deepEqual(relayed, [{ type: 'alarm', phoneText: 'unknown' }]);
});

test('the time keeps the text in the plain SMS alphabet', () => {
  assert.match(emergencyMessage({ person: 'Juan', exercise: 'Squat', at: '3:42\u202fPM' }), /^[\x20-\x7e]+$/);
});

test('the location is plain coordinates, never a link, and is left out when unknown', () => {
  const base = { person: 'Juan', exercise: 'Squat', at: '3:42 PM' };
  const text = emergencyMessage({ ...base, location: { lat: 14.599512, lng: 120.984222, accuracyMeters: 17.2 } });
  assert.match(text, /Location for Google Maps: 14\.599512, 120\.984222, within 18 m\./);
  assert.doesNotMatch(text, /https?:|www\.|\.com|\.ph\b/);
  assert.ok(text.length <= 306, `two SMS parts at most, got ${text.length}`);
  for (const location of [undefined, null, { lat: NaN, lng: 1 }]) assert.equal(emergencyMessage({ ...base, location }), emergencyMessage(base));
});

test('stopping while the location is still being found sends nothing', async () => {
  let found; const { alert, log } = setup(['sent']);
  const running = alert.alarm({ number: details.number, message: () => new Promise(resolve => { found = resolve; }) });
  alert.stop(); found('m'); await running;
  assert.equal(log.texts, 0);
});

// Follow-up helper: every wait is held until the test releases it, so a stop can land exactly during the 10 s pause.
function followSetup(results) {
  const log = { sent: [], status: [], relayed: [], waits: [] };
  const alert = createEmergencyAlert({
    sendText: async (_, text) => { log.sent.push(text); return results.shift() ?? 'sent'; },
    setStatus: status => log.status.push(status), relay: event => log.relayed.push(event),
    wait: (run, ms) => { if (ms === 8000) run(); else if (ms === 10000) log.waits.push(run); },
  });
  return { alert, log };
}
const tick = () => new Promise(resolve => setImmediate(resolve));
const link = 'Map: https://maps.google.com/?q=14.599512,120.984222';

test('the map link goes out once, after a sent alert, as a second text', async () => {
  const { alert, log } = followSetup(['sent', 'sent']);
  let calls = 0;
  const running = alert.alarm({ ...details, followUp: async () => { calls++; return link; } });
  await tick(); log.waits[0](); await running;
  assert.deepEqual([log.sent, calls, log.status, log.relayed], [['m', link], 1, ['pending', 'sent'], [{ type: 'alarm', phoneText: 'sent' }]]);
});

test('no map link after a failed or unclear alert, or without a location', async () => {
  for (const result of [['failed', 'failed', 'failed'], ['unknown']]) {
    const { alert, log } = followSetup(result);
    await alert.alarm({ ...details, followUp: async () => link });
    assert.equal(log.waits.length, 0);
    assert.equal(log.sent.every(text => text === 'm'), true);
  }
  const { alert, log } = followSetup(['sent']);
  const running = alert.alarm({ ...details, followUp: async () => null });
  await tick(); log.waits[0](); await running;
  assert.deepEqual(log.sent, ['m']);
});

test('stopping during the wait, or before the follow-up answers, sends no map link', async () => {
  const early = followSetup(['sent']);
  const running = early.alert.alarm({ ...details, followUp: async () => link });
  await tick(); early.alert.stop(); early.log.waits[0](); await running;
  assert.deepEqual(early.log.sent, ['m']);
  const late = followSetup(['sent']); let answer;
  const second = late.alert.alarm({ ...details, followUp: () => new Promise(resolve => { answer = resolve; }) });
  await tick(); late.log.waits[0](); await tick(); late.alert.stop(); answer(link); await second;
  assert.deepEqual(late.log.sent, ['m']);
});

test('a failing map link changes neither the status nor the record and is not retried', async () => {
  for (const mode of ['rejects', 'throws']) {
    const { alert, log } = followSetup(['sent', 'failed', 'sent']);
    const running = alert.alarm({ ...details, followUp: mode === 'throws' ? async () => { throw new Error('x'); } : async () => link });
    await tick(); log.waits[0](); await running;
    assert.deepEqual([log.status, log.relayed], [['pending', 'sent'], [{ type: 'alarm', phoneText: 'sent' }]]);
    assert.equal(log.sent.filter(text => text === link).length, mode === 'throws' ? 0 : 1);
  }
});

test('the main text never holds a link; the map text is a short link with the exact spot', () => {
  const main = emergencyMessage({ person: 'Juan', exercise: 'Squat', at: '3:42 PM', location: { lat: 14.599512, lng: 120.984222, accuracyMeters: 9 } });
  assert.doesNotMatch(main, /https?:|www\.|maps\./);
  const map = mapMessage({ lat: 14.5995123, lng: -120.9842227, accuracyMeters: 8.2 });
  assert.equal(map, 'Map: https://maps.google.com/?q=14.599512,-120.984223, within 9 m');
  assert.match(map, /^[\x20-\x7e]+$/);
  for (const bad of [null, undefined, { lat: NaN, lng: 1 }]) assert.equal(mapMessage(bad), null);
});

test('a new session drops an old alarm that is still waiting to be recorded', async () => {
  const relayed = [], timers = [];
  const alert = createEmergencyAlert({ sendText: () => new Promise(() => {}), setStatus: () => {}, relay: event => relayed.push(event), wait: run => timers.push(run) });
  void alert.alarm(details);
  alert.reset(); timers.forEach(run => run());
  assert.deepEqual(relayed, []);
});
