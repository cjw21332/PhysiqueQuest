import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import * as words from './notices.mjs';

const { CHECK_IN_ID, NEW_DAY, NUTRITION_ID, checkInTime, noticePath, nutritionCard } = words;

const targets = { calories: 2300, protein: 140, carbs: 240, fats: 70 };
const today = { day: '2026-12-23', calories: 1160.4, protein: 66, carbs: 138, fats: 34, targets };

test('the lock screen card names all four numbers in two short lines', () => {
  const card = nutritionCard(today);
  assert.deepEqual(card, { title: '1,160 of 2,300 kcal', body: 'Protein 66 · Carbs 138 · Fats 34 g', subtitle: 'Wed, Dec 23', data: { day: '2026-12-23', partial: false, calories: 1160, protein: 66, carbs: 138, fats: 34, targets } });
  // About 38 characters fit on a 360 dp phone; three-digit macros must still show the fats.
  assert.ok(nutritionCard({ ...today, protein: 210, carbs: 420, fats: 120 }).body.length <= 38);
  assert.equal(nutritionCard({ ...today, partial: true }).title, 'At least 1,160 of 2,300 kcal');
});

test('missing or unusable numbers show nothing instead of a zero', () => {
  for (const change of [{ calories: null }, { protein: undefined }, { carbs: NaN }, { fats: -1 }, { calories: '900' }, { targets: { ...targets, calories: 0 } }, { targets: { ...targets, fats: null } }, { targets: undefined }, { calories: 1e9 }, { day: 'today' }, { day: undefined }]) assert.equal(nutritionCard({ ...today, ...change }), null, JSON.stringify(change));
  assert.equal(nutritionCard(null), null);
  assert.equal(nutritionCard({ ...today, calories: 0, protein: 0, carbs: 0, fats: 0 }).title, '0 of 2,300 kcal');
});

test('the midnight card repeats every night, so it carries no date or number', () => {
  assert.doesNotMatch(`${NEW_DAY.title} ${NEW_DAY.body}`, /\d/);
});

test('a check-in needs to be on and have a real time', () => {
  assert.deepEqual(checkInTime({ enabled: true, hour: 20, minute: 0 }), { hour: 20, minute: 0 });
  for (const bad of [{ enabled: false, hour: 20, minute: 0 }, { enabled: true, hour: 24, minute: 0 }, { enabled: true, hour: 8, minute: 60 }, { enabled: true, hour: 8.5, minute: 0 }, { enabled: 'yes', hour: 8, minute: 0 }, {}, null]) assert.equal(checkInTime(bad), null);
});

test('taps open a fixed page for each notice', () => {
  assert.equal(noticePath(NUTRITION_ID), '/scan');
  assert.equal(noticePath(CHECK_IN_ID), '/home/notifications');
  assert.equal(noticePath('https://example.com'), '/home/notifications');
});

test('Android has a one-colour status bar icon and may keep exact time', () => {
  const manifest = readFileSync(new URL('./android/app/src/main/AndroidManifest.xml', import.meta.url), 'utf8');
  assert.match(manifest, /expo\.modules\.notifications\.default_notification_icon" android:resource="@drawable\/ic_notice"/);
  assert.match(manifest, /USE_EXACT_ALARM/); // without it Android may show the check-in up to an hour late
  assert.match(readFileSync(new URL('./android/app/src/main/res/drawable/ic_notice.xml', import.meta.url), 'utf8'), /fillColor="#FFFFFFFF"/);
});

test('our receiver takes over every event the notification library listens for', () => {
  const actions = xml => [...xml.matchAll(/<action android:name="([^"]+)"/g)].map(match => match[1]);
  const receiver = (xml, name) => xml.match(new RegExp(`<receiver[^>]*android:name="${name}"[\\s\\S]*?</receiver>`))[0];
  const library = readFileSync(new URL('../node_modules/expo-notifications/android/src/main/AndroidManifest.xml', import.meta.url), 'utf8');
  const ours = readFileSync(new URL('./android/app/src/main/AndroidManifest.xml', import.meta.url), 'utf8');
  const own = ['android.intent.action.TIMEZONE_CHANGED', 'android.intent.action.TIME_SET']; // they move midnight
  assert.deepEqual(actions(receiver(ours, '\\.NoticesReceiver')).sort(), [...actions(receiver(library, '\\.service\\.NotificationsService')), ...own].sort());
  assert.match(ours, /expo\.modules\.notifications\.service\.NotificationsService" tools:node="remove"/);
  assert.match(readFileSync(new URL('./android/app/src/main/java/com/physiquequest/app/NutritionCard.kt', import.meta.url), 'utf8'), new RegExp(`ID = "${NUTRITION_ID}"`));
});

/** phoneNotices.ts against a pretend phone that remembers what is showing and what is scheduled. */
function phone({ granted = true, canAskAgain = true, allows = true } = {}) {
  const state = { granted, prompts: 0, showing: new Map(), scheduled: new Map() };
  const library = {
    AndroidImportance: { DEFAULT: 5 }, AndroidNotificationVisibility: { PUBLIC: 1 }, SchedulableTriggerInputTypes: { DAILY: 'daily' },
    setNotificationHandler(handler) { state.handler = handler.handleNotification; },
    setNotificationChannelAsync: async () => null,
    getPermissionsAsync: async () => ({ granted: state.granted, canAskAgain }),
    requestPermissionsAsync: async () => { state.prompts++; state.granted = allows; return { granted: allows, canAskAgain: allows }; },
    scheduleNotificationAsync: async ({ identifier = 'test', content, trigger }) => { (trigger.type ? state.scheduled : state.showing).set(identifier, { ...content, ...trigger }); },
    cancelScheduledNotificationAsync: async id => { state.scheduled.delete(id); },
    dismissNotificationAsync: async id => { state.showing.delete(id); },
  };
  const exports = {}, source = ts.transpileModule(readFileSync(new URL('./phoneNotices.ts', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  vm.runInNewContext(source, { exports, require: name => ({ 'expo-notifications': library, 'react-native': { Platform: { OS: 'android' }, Linking: {} }, './notices.mjs': words })[name] });
  return { state, ...exports };
}
const plain = value => JSON.parse(JSON.stringify(value));

test('the card replaces itself, stays put, makes no sound, and turns into the new-day card at midnight', async () => {
  const { state, handleNotice } = phone();
  await handleNotice({ type: 'lock-nutrition', on: true, ...today });
  await handleNotice({ type: 'lock-nutrition', on: true, ...today, calories: 1700 });
  assert.equal(state.showing.size, 1);
  assert.deepEqual([state.showing.get(NUTRITION_ID).title, state.showing.get(NUTRITION_ID).sticky, state.showing.get(NUTRITION_ID).autoDismiss], ['1,700 of 2,300 kcal', true, false]);
  const reset = state.scheduled.get(NUTRITION_ID);
  assert.deepEqual([reset.title, reset.type, reset.hour, reset.minute], ['New day', 'daily', 0, 0]);
  // NutritionCard.kt draws from these: the same numbers for the card, a restart and midnight.
  for (const notice of [state.showing.get(NUTRITION_ID), reset]) assert.deepEqual(plain(notice.data), { day: today.day, partial: false, calories: 1700, protein: 66, carbs: 138, fats: 34, targets });
  assert.deepEqual(plain(await state.handler({ request: { identifier: NUTRITION_ID } })), { shouldShowBanner: false, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false });
  assert.equal((await state.handler({ request: { identifier: CHECK_IN_ID } })).shouldPlaySound, true);
});

test('nothing shows without permission, and only an explicit ask opens the prompt', async () => {
  const { state, handleNotice } = phone({ granted: false });
  await handleNotice({ type: 'lock-nutrition', on: true, ...today });
  await handleNotice({ type: 'daily-check-in', enabled: true, hour: 20, minute: 0 });
  assert.deepEqual(plain(await handleNotice({ type: 'notice-status' })), { granted: false, canAsk: true });
  assert.deepEqual([state.showing.size, state.scheduled.size, state.prompts], [0, 0, 0]);
  assert.deepEqual(plain(await handleNotice({ type: 'notice-status', ask: true })), { granted: true, canAsk: true });
  assert.equal(state.prompts, 1);
  const refused = phone({ granted: false, canAskAgain: false });
  assert.deepEqual(plain(await refused.handleNotice({ type: 'notice-status', ask: true })), { granted: false, canAsk: false });
  assert.equal(refused.state.prompts, 0);
});

test('a bad number leaves the last good card alone', async () => {
  const { state, handleNotice } = phone();
  await handleNotice({ type: 'lock-nutrition', on: true, ...today });
  await handleNotice({ type: 'lock-nutrition', on: true, ...today, protein: null });
  assert.equal(state.showing.get(NUTRITION_ID).title, '1,160 of 2,300 kcal');
});

test('the check-in repeats daily at one time, and signing out clears everything', async () => {
  const { state, handleNotice, clearNotices } = phone();
  await handleNotice({ type: 'daily-check-in', enabled: true, hour: 20, minute: 0 });
  await handleNotice({ type: 'daily-check-in', enabled: true, hour: 6, minute: 30 });
  assert.deepEqual([state.scheduled.size, state.scheduled.get(CHECK_IN_ID).hour, state.scheduled.get(CHECK_IN_ID).minute], [1, 6, 30]);
  void handleNotice({ type: 'lock-nutrition', on: true, ...today });
  await clearNotices(); // queued behind the card that was still being shown
  assert.deepEqual([state.showing.size, state.scheduled.size], [0, 0]);
});

test('the phone files match the app: fats use the chart colour and Call links can find the dialler', () => {
  const file = path => readFileSync(new URL(path, import.meta.url), 'utf8');
  const fat = file('../frontend/app/theme.css').match(/--chart-fat: (#[0-9a-f]{6})/)[1];
  for (const mode of ['values', 'values-night']) assert.match(file(`android/app/src/main/res/${mode}/colors.xml`), new RegExp(`card_fats">${fat}<`));
  assert.match(file('android/app/src/main/AndroidManifest.xml'), /<queries>[\s\S]*intent\.action\.DIAL"\/>\s*<data android:scheme="tel"[\s\S]*<\/queries>/);
});
