import { test, expect } from '@playwright/test';

// iPhone-sized touch device; the toast must stay usable and dismissible there.
test.use({ viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true });

async function signedIn(page, { ready = true } = {}) {
  await page.addInitScript(() => { localStorage.setItem('physiquequest-auth', JSON.stringify({ id: 'toast-user', token: 'toast-token' })); sessionStorage.setItem('pq-whats-new-shown', '1'); });
  const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
  await page.route('**/ready', route => ready ? route.fulfill({ json: { status: 'ready' }, headers }) : route.fulfill({ status: 503, json: { status: 'waking' }, headers }));
  await page.route('**/api/**', route => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    const path = new URL(route.request().url()).pathname;
    if (path.includes('/auth/session')) return route.fulfill({ headers, json: { user: { id: 'toast-user', name: 'Toji', email: 'toji@example.test', emailVerified: true }, access_token: 'toast-token', expires_in: 3600 } });
    if (path.endsWith('/profile')) return route.fulfill({ headers, json: { name: 'Toji', goal: 'Build muscle', equipment: ['Dumbbells'], days: ['Monday'], duration: '45 min' } });
    return route.fulfill({ headers, json: {} });
  });
  await page.goto('/home');
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
  // Let the startup service check finish so a mocked success can't clear a later simulated outage.
  await page.waitForLoadState('networkidle');
}

// The native shell restores sessions itself, so sign in as the web app first, then mark the page as the
// app's WebView and report the hosted service as still waking up.
const nativeConnecting = page => page.evaluate(() => {
  window.ReactNativeWebView = { postMessage() {} };
  // Toggle the state so the boundary re-renders and reads the native flag.
  window.dispatchEvent(new CustomEvent('physiquequest:backend-status', { detail: 'online' }));
  window.dispatchEvent(new CustomEvent('physiquequest:backend-status', { detail: 'offline' }));
});
const goOffline = page => page.evaluate(() => { Object.defineProperty(navigator, 'onLine', { configurable: true, value: false }); window.dispatchEvent(new Event('offline')); });

test('offline toast offers retry, closes with its 44px button and leaves the page usable', async ({ page }, info) => {
  await signedIn(page);
  await goOffline(page);
  const toast = page.locator('.pq-toast-offline');
  await expect(toast).toContainText('You’re offline');
  await expect(toast.getByRole('button', { name: 'Try again' })).toBeVisible();
  const close = toast.getByRole('button', { name: 'Continue offline' });
  const box = await close.boundingBox();
  expect(box.width).toBeGreaterThanOrEqual(44);
  expect(box.height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath('offline-375.png'), animations: 'disabled' });
  await close.click();
  await expect(toast).toHaveCount(0);
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
});

test('native connecting toast swipes away and stays dismissed until it recurs', async ({ page }, info) => {
  await signedIn(page, { ready: false });
  await nativeConnecting(page);
  const toast = page.locator('.pq-toast-connecting');
  await expect(toast).toContainText('Connecting to PhysiqueQuest');
  await page.screenshot({ path: info.outputPath('connecting-375.png'), animations: 'disabled' });
  const box = await toast.boundingBox();
  const y = box.y + box.height / 2, x = box.x + 40;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 60, y, { steps: 4 });
  await page.mouse.move(x - 140, y, { steps: 4 });
  await page.mouse.up();
  await expect(toast).toHaveCount(0);
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await page.waitForTimeout(400);
  await expect(toast).toHaveCount(0);
});

test('a short drag snaps back instead of dismissing', async ({ page }) => {
  await signedIn(page, { ready: false });
  await nativeConnecting(page);
  const toast = page.locator('.pq-toast-connecting');
  await expect(toast).toBeVisible();
  const box = await toast.boundingBox();
  await page.mouse.move(box.x + 40, box.y + 20);
  await page.mouse.down();
  await page.mouse.move(box.x + 70, box.y + 20, { steps: 3 });
  await page.mouse.up();
  await expect(toast).toBeVisible();
});

test('back online toast replaces the offline toast and hides itself', async ({ page }, info) => {
  await signedIn(page);
  await goOffline(page);
  await expect(page.locator('.pq-toast-offline')).toBeVisible();
  await page.evaluate(() => { Object.defineProperty(navigator, 'onLine', { configurable: true, value: true }); window.dispatchEvent(new Event('online')); });
  const online = page.locator('.pq-toast-online');
  await expect(online).toContainText('Back online');
  await expect(page.locator('.pq-toast-offline')).toHaveCount(0);
  await page.screenshot({ path: info.outputPath('online-375.png'), animations: 'disabled' });
  await expect(online).toHaveCount(0, { timeout: 8000 });
});

test('a request slower than 6 s shows the Slow connection toast, which clears when it finishes', async ({ page }, info) => {
  test.setTimeout(60_000);
  await signedIn(page);
  // Delay every data request except the session by 9 s; fallback hands it to the mock above.
  await page.route('**/api/**', async route => {
    if (!new URL(route.request().url()).pathname.includes('/auth/session') && route.request().method() !== 'OPTIONS') await new Promise(resolve => setTimeout(resolve, 9000));
    return route.fallback();
  });
  await page.goto('/progress');
  const toast = page.locator('.pq-toast-connecting');
  await expect(toast).toContainText('Slow connection', { timeout: 12_000 });
  await expect(toast).toContainText(/nothing you entered is lost/i);
  await page.screenshot({ path: info.outputPath('slow-375.png'), animations: 'disabled' });
  await expect(toast).toHaveCount(0, { timeout: 20_000 });
});

test('a slow start that succeeds says nothing', async ({ page }) => {
  await signedIn(page, { ready: false });
  await nativeConnecting(page);
  await expect(page.locator('.pq-toast-connecting')).toBeVisible();
  await page.unroute('**/ready');
  await page.route('**/ready', route => route.fulfill({ json: { status: 'ready' }, headers: { 'access-control-allow-origin': '*' } }));
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.locator('.pq-toast')).toHaveCount(0);
  await page.waitForTimeout(500);
  await expect(page.locator('.pq-toast')).toHaveCount(0);
});

test('the offline notice takes its own row and covers no heading or tab', async ({ page }) => {
  await signedIn(page);
  await goOffline(page);
  const toast = await page.locator('.pq-toast-offline').boundingBox();
  const heading = await page.getByRole('heading', { level: 1 }).first().boundingBox();
  const tabs = await page.getByRole('navigation', { name: 'Main navigation' }).boundingBox();
  expect(heading.y).toBeGreaterThanOrEqual(toast.y + toast.height - 1);
  expect(tabs.y + tabs.height).toBeLessThanOrEqual(667 + 1);
});

test('offline is said once on Nutrition, in a slim row with a retry', async ({ page }) => {
  await signedIn(page);
  await page.goto('/scan');
  await page.waitForLoadState('networkidle');
  await goOffline(page);
  await expect(page.getByText('You’re offline')).toHaveCount(1);
  await expect(page.locator('.pq-toast-offline')).toContainText('Workouts save and sync later. Food logging needs a connection.');
  await expect(page.locator('.pq-toast-offline').getByRole('button', { name: 'Try again' })).toBeVisible();
  expect((await page.locator('.pq-toast-offline').boundingBox()).height).toBeLessThanOrEqual(90);
});

// Starting without an answer from the server. There is never a full-screen "Can't reach" page.
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
/** `server.answer`: 'ok', 'out' (401), 'error' (503), 'asleep' (never answers) or 'gone' (no connection). */
async function server(page, answer, { offline = false } = {}) {
  const state = { answer };
  await page.addInitScript(({ offline }) => {
    sessionStorage.setItem('pq-whats-new-shown', '1');
    if (offline) Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
  }, { offline });
  const reply = async (route, json) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (state.answer === 'gone') return route.abort();
    if (state.answer === 'asleep') return;
    return route.fulfill(state.answer === 'error' ? { status: 503, headers: cors, json: {} } : { headers: cors, ...json });
  };
  await page.route('**/ready', route => reply(route, { json: { status: 'ready' } }));
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path.includes('/auth/session')) return reply(route, state.answer === 'out' ? { status: 401, json: {} } : { json: { user: { id: 'toast-user', name: 'Toji', email: 'toji@example.test', emailVerified: true }, access_token: 't', expires_in: 3600 } });
    if (path.endsWith('/profile')) return reply(route, { json: { name: 'Toji', goal: 'Build muscle', equipment: ['Dumbbells'], days: ['Monday'], duration: '45 min' } });
    return reply(route, { json: {} });
  });
  return state;
}
/** Signs in once online, so the browser holds a real saved account, then reopens the app as given. */
async function reopen(page, answer, path = '/home') {
  const state = await server(page, 'ok');
  await page.goto('/home');
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('physiquequest-saved-account'))).toContain('toast-user');
  await page.waitForLoadState('networkidle');
  state.answer = answer;
  await page.goto(path);
  return state;
}
const goOnline = page => page.evaluate(() => { Object.defineProperty(navigator, 'onLine', { configurable: true, value: true }); window.dispatchEvent(new Event('online')); });
const noFullScreen = page => expect(page.getByRole('heading', { name: /reach PhysiqueQuest/ })).toHaveCount(0);

test('first start offline: log in stays usable under one slim row, then continues by itself', async ({ page }, info) => {
  const state = await server(page, 'gone', { offline: true });
  await page.goto('/login');
  const row = page.locator('.pq-toast-offline');
  await expect(row).toContainText('You’re offline');
  await expect(row).toContainText('Connect to log in for the first time.');
  await noFullScreen(page);
  await page.getByLabel('Email address').fill('toji@example.test');
  await page.screenshot({ path: info.outputPath('first-offline.png') });
  state.answer = 'out';
  await goOnline(page);
  await expect(page.locator('.pq-toast')).toHaveCount(0);
  await expect(page.getByLabel('Email address')).toHaveValue('toji@example.test');
});

test('signed-out pages open while the server sleeps, and a found sign-in goes to Home', async ({ page }) => {
  const state = await server(page, 'error');
  await page.goto('/launch');
  await expect(page.getByRole('link', { name: 'Log in', exact: true })).toBeVisible();
  await expect(page.locator('.pq-toast-connecting')).toContainText('Connecting to PhysiqueQuest');
  state.answer = 'ok';
  await expect(page).toHaveURL(/\/home$/, { timeout: 20_000 });
});

for (const [name, answer] of [['with no connection', 'gone'], ['while the server sleeps', 'asleep'], ['when the server fails', 'error']]) test(`a saved account opens the app ${name}, then reconnects`, async ({ page }) => {
  const state = await reopen(page, answer);
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('.pq-toast-connecting')).toContainText('Connecting to PhysiqueQuest');
  await expect(page).toHaveURL(/\/home$/);
  await noFullScreen(page);
  // The row says it once: parts without a saved copy add one short line, not the same message and button again.
  expect((await page.locator('.pq-toast-connecting').boundingBox()).height).toBeLessThanOrEqual(64);
  await expect(page.getByText('Check your internet connection')).toHaveCount(0);
  await expect(page.locator('main, .k-screen').getByRole('button', { name: 'Try again' })).toHaveCount(0);
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await server(page, 'ok');
  state.answer = 'ok';
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.locator('.pq-toast')).toHaveCount(0, { timeout: 30_000 });
});

test('a rejected sign-in is not opened from the saved account', async ({ page }) => {
  await reopen(page, 'out');
  await expect(page).toHaveURL(/\/launch$/);
  expect(await page.evaluate(() => localStorage.getItem('physiquequest-saved-account'))).toBeNull();
});

test('logging out forgets the saved account, so the next offline start shows nobody’s data', async ({ page }) => {
  const state = await reopen(page, 'ok', '/me');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Log out', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Log out', exact: true }).click();
  await expect(page).toHaveURL(/\/(launch|login)$/);
  expect(await page.evaluate(() => localStorage.getItem('physiquequest-saved-account'))).toBeNull();
  state.answer = 'gone';
  await page.goto('/home');
  await expect(page).toHaveURL(/\/launch$/);
});

test('a signed-in page with no saved account waits on one line and opens when the server answers', async ({ page }) => {
  const state = await server(page, 'error');
  await page.goto('/home');
  await expect(page.getByText('Connecting to PhysiqueQuest…')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  await noFullScreen(page);
  state.answer = 'ok';
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
});

test('"Back online" waits for a real answer and never shows while the device is offline', async ({ page }) => {
  const state = await server(page, 'ok');
  let answers = 0;
  page.on('response', response => { if (new URL(response.url()).pathname === '/ready' && response.ok()) answers++; });
  await page.goto('/home');
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
  await page.waitForLoadState('networkidle');
  // A request fails first, which plans a check 1.5 s later; then the device goes offline. The mock keeps answering.
  await page.evaluate(() => window.dispatchEvent(new Event('physiquequest:connection-lost')));
  await goOffline(page);
  const before = answers;
  for (let second = 0; second < 6; second++) {
    await page.waitForTimeout(1000);
    await expect(page.locator('.pq-toast-offline')).toBeVisible();
    await expect(page.getByText('Back online')).toHaveCount(0);
  }
  expect(answers).toBe(before);
  // The device reports internet, but the server does not answer yet.
  state.answer = 'error';
  await goOnline(page);
  await page.waitForTimeout(1000);
  await expect(page.getByText('Back online')).toHaveCount(0);
  state.answer = 'ok';
  await expect(page.getByText('Back online')).toBeVisible({ timeout: 15_000 });
});
