// Camera, permission and safety checks on the paths the app has now: Start workout, then track, log or review a video.
// Everything is stubbed: no backend, no real camera upload, no real contact.
//
// Removed with their screen ("Live camera setup", gone since 1.9.9), so there is nothing left to drive:
// readiness rows and announcements, "Enable camera"/"Retry camera checks"/"Start session"/"Continue without camera",
// the native camera-readiness protocol (stale, invalid and oversized events), and web stream teardown on blur, hide,
// mute, ended, rejected play, denied permission, late stream and bitmap release. The hook behind them (useCameraStream)
// is only reached from the admin tracker tester today. Server video analysis (pose/status, pose/analyze, type and
// 20 MB limits, retry) was replaced by analysis on the phone.
import { test, expect } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
const exercises = [{ exerciseId: 'BJ0Hz5L', name: 'dumbbell bent over row', equipment: 'Dumbbell', prescription: '2 × 10 @ 10 kg', sets: 2, tracking: 'Manual' }];
const video = fileURLToPath(new URL('../../public/opening-app-animation.mp4', import.meta.url));

async function fixture(page, { app = false } = {}) {
  const requests = [];
  await page.addLocatorHandler(page.locator('button:enabled', { hasText: 'Skip warm-up sets' }), skip => skip.click());
  await page.addInitScript(() => {
    sessionStorage.setItem('pq-whats-new-shown', '1');
    localStorage.setItem('physiquequest-auth', JSON.stringify({ id: 'camera-user', token: 'test' }));
    window.cameraAsked = 0;
    navigator.mediaDevices.getUserMedia = async () => { window.cameraAsked++; throw new DOMException('Denied', 'NotAllowedError'); };
    window.nativeMessages = [];
  });
  await page.route('**/api/**', async route => {
    const request = route.request(), path = new URL(request.url()).pathname;
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    requests.push({ path, method: request.method(), data: request.postData() });
    let json = {};
    if (path.includes('/auth/session/')) json = { access_token: 'test', expires_in: 3600, user: { id: 'camera-user', name: 'Student', email: 'student@example.test', emailVerified: true } };
    else if (path.endsWith('/profile')) json = { name: 'Student', age: '21', contactName: 'Stub contact', contactPhone: '00000000000' };
    else if (path.endsWith('/workouts/active')) json = null;
    else if (path.endsWith('/coach/plan')) json = { weekLabel: 'This week', libraryReady: true, programVersion: 'a'.repeat(64), days: Array.from({ length: 7 }, (_, index) => ({ index, label: 'Day', name: 'Day', isWorkoutDay: true, title: 'Workout', exercises })) };
    else if (path.endsWith('/workouts') && request.method() === 'POST') json = { _id: 'camera-workout', ...request.postDataJSON(), exercises, sets: [], status: 'active', revision: 0 };
    else if (path.endsWith('/workouts')) json = [];
    return route.fulfill({ json, headers });
  });
  await page.goto('/coach');
  await expect(page.getByRole('button', { name: 'Start workout', exact: true })).toBeEnabled({ timeout: 30000 });
  // The phone app's bridge, added once signed in: at load it would open the app's own launch flow.
  if (app) await page.evaluate(() => { window.ReactNativeWebView = { postMessage: message => window.nativeMessages.push(JSON.parse(message)) }; });
  return requests;
}
// Workouts are journaled on the phone first, so the open session is the evidence that one started.
async function inSession(page) {
  await expect(page).toHaveURL(/\/coach\/session$/);
  await expect(page.getByRole('status').filter({ hasText: '0 of 2 sets' })).toBeVisible();
}
const messages = (page, type) => page.evaluate(type => window.nativeMessages.filter(m => m.type === type), type);
const skipWarmUp = page => page.getByRole('button', { name: 'Skip warm-up' }).click();

async function openReview(page) {
  await page.getByRole('button', { name: 'Start workout', exact: true }).click();
  await page.getByRole('button', { name: /Review a video/ }).click();
  await expect(page.getByRole('heading', { name: 'See what to fix on every rep' })).toBeVisible();
}

test('a browser cannot track with the camera and never asks for it', async ({ page }) => {
  const requests = await fixture(page);
  await page.getByRole('button', { name: 'Start workout', exact: true }).click();
  await expect(page.getByRole('button', { name: /Track with camera/ })).toBeDisabled();
  await expect(page.getByText('Needs the PhysiqueQuest phone app.')).toBeVisible();
  expect(await page.evaluate(() => window.cameraAsked)).toBe(0);
  await expect(page).toHaveURL(/\/coach$/);
});

test('manual logging keeps the camera and the inactivity monitor off', async ({ page }) => {
  await fixture(page, { app: true });
  await page.getByRole('button', { name: 'Start workout', exact: true }).click();
  await page.getByRole('button', { name: /Log manually/ }).click();
  await skipWarmUp(page);
  await expect(page.getByRole('button', { name: /Track set/ })).toHaveCount(0);
  await inSession(page);
  await expect(page.getByRole('heading', { name: 'Dumbbell Bent Over Row' })).toBeVisible();
  expect(await messages(page, 'inactivity-start')).toHaveLength(0);
  expect(await messages(page, 'posetracker-native-start')).toHaveLength(0);
  expect(await page.evaluate(() => window.cameraAsked)).toBe(0);
});

test('tracking needs consent, starts the phone camera once and stops it when the workout ends', async ({ page }) => {
  const requests = await fixture(page, { app: true });
  await page.getByRole('button', { name: 'Start workout', exact: true }).click();
  await page.getByRole('button', { name: /Track with camera/ }).click();
  await skipWarmUp(page);
  const track = page.getByRole('button', { name: /Track set 1/ });
  await expect(track).toBeDisabled();
  expect(await messages(page, 'posetracker-native-start')).toHaveLength(0);
  await page.getByRole('checkbox', { name: /I agree to camera tracking/ }).check();
  await track.dblclick();
  await expect.poll(async () => (await messages(page, 'posetracker-native-start')).length).toBe(1);
  expect((await messages(page, 'posetracker-native-start'))[0]).toMatchObject({ exercise: 'BJ0Hz5L', contactName: 'Stub contact', age: 21 });
  expect(await messages(page, 'inactivity-start')).toHaveLength(0);
  expect(requests.filter(r => r.path.includes('emergency') || r.path.includes('safety'))).toEqual([]);
  await page.evaluate(() => window.dispatchEvent(new Event('physiquequest:session-ended')));
  await expect.poll(async () => (await messages(page, 'posetracker-native-stop')).length).toBe(1);
});

test('feeling unwell warns and blocks camera tracking', async ({ page }) => {
  await fixture(page, { app: true });
  await page.getByRole('button', { name: 'Start workout', exact: true }).click();
  await page.getByRole('button', { name: /Track with camera/ }).click();
  await skipWarmUp(page);
  await page.getByRole('checkbox', { name: /I agree to camera tracking/ }).check();
  await page.getByRole('group', { name: 'How do you feel right now?' }).getByRole('button', { name: /unwell/i }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Do not train through chest pain' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Track set 1/ })).toBeDisabled();
});

for (const method of ['click', 'keyboard']) test(`a video is picked by ${method} and stays on the phone`, async ({ page }) => {
  const requests = await fixture(page);
  await openReview(page);
  const button = page.getByRole('button', { name: 'Choose a video', exact: true });
  const chooser = page.waitForEvent('filechooser');
  if (method === 'keyboard') { await button.focus(); await page.keyboard.press('Enter'); } else await button.click();
  await (await chooser).setFiles(video);
  await expect(page.locator('.vb-stage video')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Choose another video' })).toBeVisible();
  expect(requests.filter(r => r.path.includes('/pose'))).toEqual([]);
  expect(requests.filter(r => r.method !== 'GET' && (r.data?.length ?? 0) > 2000)).toEqual([]);
  expect(await page.evaluate(() => window.cameraAsked)).toBe(0);
  for (const width of [320, 390]) { await page.setViewportSize({ width, height: 844 }); expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true); }
});

test('an unreadable video says so and can be replaced', async ({ page }) => {
  await fixture(page);
  await openReview(page);
  await page.getByLabel('Choose a video of your set').setInputFiles({ name: 'set.mp4', mimeType: 'video/mp4', buffer: Buffer.from('not a video') });
  const dialog = page.getByRole('dialog', { name: 'Could not review this video' });
  await expect(dialog).toBeVisible({ timeout: 20000 });
  await dialog.getByRole('button', { name: 'Go back' }).click();
  await expect(page.getByRole('button', { name: 'Choose a video', exact: true })).toBeVisible();
});

test('logging instead of reviewing starts one manual workout', async ({ page }) => {
  await fixture(page);
  await openReview(page);
  await page.getByRole('button', { name: 'Log this workout instead' }).click();
  await inSession(page);
});
