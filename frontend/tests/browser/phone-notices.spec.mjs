import { test, expect } from '@playwright/test';

const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
const localDay = () => { const now = new Date(); return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`; };

/** The signed-in app inside a pretend phone shell. `allow` is the person's answer to the phone's own prompt. */
async function phone(page, { granted = false, canAsk = true, allow = true, token = 'ExponentPushToken[abcdefghijklmnop]', mode = 'dry-run', reminder = null, nutritionStatus = 200, meals } = {}) {
  const state = { reminder, registered: 0, revoked: 0, offline: false, listDelay: 0, nutritionStatus };
  await page.addInitScript(({ granted, canAsk, allow, token }) => {
    sessionStorage.setItem('pq-whats-new-shown', '1');
    const shell = window.shell = { granted, canAsk, prompts: 0, sent: [], ...JSON.parse(sessionStorage.getItem('shell') ?? '{}') }; // a phone remembers the answer
    const reply = (name, detail) => setTimeout(() => window.dispatchEvent(new CustomEvent(name, { detail })), 20);
    window.ReactNativeWebView = { postMessage(raw) {
      const message = JSON.parse(raw); shell.sent.push({ ...message, at: location.pathname });
      if (/-offline-account$/.test(message.type)) reply('physiquequest:offline-account', { requestId: message.requestId, account: { id: 'phone-user', expiresAt: Date.now() + 864e5 } });
      if ((message.type === 'notice-status' && message.ask) || message.type === 'request-push-permission') if (!shell.granted && shell.canAsk) { shell.prompts++; shell.granted = allow; shell.canAsk = allow; sessionStorage.setItem('shell', JSON.stringify({ granted: allow, canAsk: allow })); }
      if (message.type === 'notice-status') reply('physiquequest:notice-status', { granted: shell.granted, canAsk: shell.canAsk });
      if (message.type === 'request-push-permission') reply('physiquequest-push-registration', { granted: shell.granted, canAsk: shell.canAsk, ...(shell.granted && token ? { token } : {}) });
    } };
  }, { granted, canAsk, allow, token });
  await page.route('**/ready', route => route.fulfill({ json: { status: 'ready' }, headers }));
  await page.route('**/api/**', async route => {
    const request = route.request(), path = new URL(request.url()).pathname;
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    let json = {};
    if (path.includes('/auth/session/')) json = { user: { id: 'phone-user', name: 'Test', email: 'test@example.test', emailVerified: true }, access_token: 'test-token', expires_in: 3600 };
    else if (path.endsWith('/profile')) json = { name: 'Test', goal: 'Maintain', duration: '45 min', equipment: [] };
    else if (path.endsWith('/nutrition')) { if (state.nutritionStatus !== 200) return route.fulfill({ status: state.nutritionStatus, json: {}, headers }); json = { meals: meals ?? [{ id: 'a', date: localDay(), name: 'Rice', meal: 'Lunch', calories: 640, protein: 42, carbs: 70, fat: 18, time: '12:30' }], water: [] }; }
    else if (path.endsWith('/activity/state')) json = { state: { level: 1, currentExp: 0, nextLevelExp: 100 }, dailyMissions: [], badges: [] };
    else if (path.endsWith('/coach/plan')) json = { days: [], libraryReady: false };
    else if (path.includes('/push/devices/')) { if (state.offline) return route.abort(); state.revoked++; json = { revoked: true }; }
    else if (path.endsWith('/push/devices')) { state.registered++; json = { registered: true, mode }; }
    else if (path.endsWith('/notifications/reminder')) { state.reminder = request.postDataJSON(); json = { items: [], reminder: state.reminder }; }
    else if (path.endsWith('/notifications')) { if (state.listDelay) await new Promise(resolve => setTimeout(resolve, state.listDelay)); json = { items: [], reminder: state.reminder }; }
    else if (path.endsWith('/workouts') || path.includes('/progress')) json = [];
    return route.fulfill({ json, headers });
  });
  return state;
}
const sent = (page, type) => page.evaluate(type => window.shell.sent.filter(message => message.type === type), type);
const last = async (page, type) => (await sent(page, type)).at(-1);
const offerRow = page => page.getByRole('button', { name: 'Show nutrition on your lock screen?' }); // a row first, never a pop-up of its own

test('the lock screen card is offered once, then the phone asks, then today\'s numbers are sent', async ({ page }) => {
  await phone(page);
  await page.goto('/home');
  const sheet = page.getByRole('dialog', { name: 'Nutrition on your lock screen' });
  await offerRow(page).click();
  const card = sheet.locator('.lock-preview'); // the same four numbers the phone will draw, from today's meals
  await expect(card.locator('p')).toHaveText('640of 2,300');
  await expect(card.locator('dl')).toHaveText('Protein42 gCarbs70 gFats18 g');
  await expect(sheet).toContainText('Anyone holding your phone can see it too');
  expect(await page.evaluate(() => window.shell.prompts)).toBe(0); // nothing is asked before the explanation
  await sheet.getByRole('button', { name: 'Show it' }).click();
  await expect(sheet).toHaveCount(0);
  await expect.poll(() => last(page, 'lock-nutrition')).toMatchObject({ on: true, day: localDay(), calories: 640, protein: 42, carbs: 70, fats: 18, targets: { calories: 2300, protein: 140, carbs: 240, fats: 70 }, partial: false });
  await page.reload();
  await expect.poll(async () => (await last(page, 'lock-nutrition'))?.on).toBe(true); // each start puts it back
  await page.waitForTimeout(2200);
  await expect(offerRow(page)).toHaveCount(0);
  await expect(sheet).toHaveCount(0);
});

test('closing the offer is not an answer: it waits for the next start', async ({ page }) => {
  await phone(page);
  await page.goto('/home');
  const sheet = page.getByRole('dialog', { name: 'Nutrition on your lock screen' });
  await offerRow(page).click();
  await sheet.getByRole('button', { name: 'Close', exact: true }).click();
  await page.waitForTimeout(2200);
  await expect(sheet).toHaveCount(0);
  await expect(offerRow(page)).toHaveCount(0);
  await page.reload();
  await expect(offerRow(page)).toBeVisible();
});

test('saying no is remembered and nothing personal reaches the lock screen', async ({ page }) => {
  await phone(page);
  await page.goto('/home');
  await offerRow(page).click();
  await page.getByRole('dialog', { name: 'Nutrition on your lock screen' }).getByRole('button', { name: 'Not now' }).click();
  await page.goto('/scan');
  await page.waitForTimeout(2200);
  await expect(offerRow(page)).toHaveCount(0);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect((await sent(page, 'lock-nutrition')).some(message => message.on)).toBe(false);
  expect(await page.evaluate(() => window.shell.prompts)).toBe(0);
});

test('unknown nutrition is never sent as zero', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('pq-lock-nutrition:phone-user', 'on'));
  await phone(page, { granted: true, nutritionStatus: 500 });
  await page.goto('/home');
  await expect.poll(() => sent(page, 'daily-check-in').then(list => list.length)).toBeGreaterThan(0);
  await page.waitForTimeout(800);
  expect(await sent(page, 'lock-nutrition')).toEqual([]);
});

test('a food without values makes the card say at least', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('pq-lock-nutrition:phone-user', 'on'));
  await phone(page, { granted: true, meals: [{ id: 'a', date: localDay(), name: 'Rice', meal: 'Lunch', calories: 300, protein: 6, carbs: 60, fat: 1, time: '12:30' }, { id: 'b', date: localDay(), name: 'Stew', meal: 'Dinner', calories: 400, protein: null, carbs: null, fat: null, time: '19:30' }] });
  await page.goto('/home');
  await expect.poll(() => last(page, 'lock-nutrition')).toMatchObject({ on: true, partial: true, calories: 700, protein: 6 });
});

test('Enable alerts works while the server does not send, and turns on the daily check-in', async ({ page }) => {
  const state = await phone(page);
  await page.goto('/home/notifications');
  await page.getByRole('button', { name: 'Notification settings' }).click();
  await page.getByRole('button', { name: 'Enable alerts' }).click();
  await expect(page.getByText('Alerts are on. Your daily check-in comes from this phone. Other alerts appear in this list.')).toBeVisible();
  await expect(page.getByText(/not enabled on the server/)).toHaveCount(0);
  await expect.poll(() => state.reminder).toMatchObject({ enabled: true, hour: 20, minute: 0 });
  await expect.poll(() => last(page, 'daily-check-in')).toMatchObject({ enabled: true, hour: 20, minute: 0 });
  await page.getByRole('button', { name: 'Send a test alert' }).click();
  expect(await sent(page, 'notice-test')).toHaveLength(1);
  await page.reload();
  await page.getByRole('button', { name: 'Notification settings' }).click();
  await expect(page.getByText('Alerts are on', { exact: true })).toBeVisible(); // the real state, not a button that forgot
  await page.getByRole('button', { name: 'Turn off' }).first().click();
  await expect.poll(async () => (await last(page, 'daily-check-in')).enabled).toBe(false);
});

test('a phone without a push token still has working alerts', async ({ page }) => {
  const state = await phone(page, { token: null });
  await page.goto('/home/notifications');
  await page.getByRole('button', { name: 'Notification settings' }).click();
  await page.getByRole('button', { name: 'Enable alerts' }).click();
  await expect(page.getByText('Alerts are on', { exact: true })).toBeVisible();
  expect(state.registered).toBe(0);
});

test('when the server sends too, the page just says alerts are on', async ({ page }) => {
  await phone(page, { mode: 'expo' });
  await page.goto('/home/notifications');
  await page.getByRole('button', { name: 'Notification settings' }).click();
  await page.getByRole('button', { name: 'Enable alerts' }).click();
  await expect(page.getByText('Alerts are on.', { exact: true })).toBeVisible();
});

test('blocked notifications lead to the phone settings, and coming back updates the page', async ({ page }) => {
  await phone(page, { canAsk: false });
  await page.goto('/home/notifications');
  await page.getByRole('button', { name: 'Notification settings' }).click();
  await expect(page.getByText('Blocked in your phone settings.')).toBeVisible();
  await expect(page.getByRole('switch', { name: 'Nutrition on lock screen' })).toBeDisabled();
  await page.getByRole('button', { name: 'Open settings' }).click();
  expect(await sent(page, 'notice-settings')).toHaveLength(1);
  await page.evaluate(() => { window.shell.granted = true; window.shell.canAsk = true; document.dispatchEvent(new Event('visibilitychange')); });
  await expect(page.getByRole('button', { name: 'Enable alerts' })).toBeVisible();
});

test('the lock screen switch asks the phone, and saving a reminder turns alerts on', async ({ page }) => {
  await phone(page);
  await page.goto('/home/notifications');
  await page.getByRole('button', { name: 'Notification settings' }).click();
  await page.getByRole('switch', { name: 'Nutrition on lock screen' }).click();
  await expect(page.getByRole('switch', { name: 'Nutrition on lock screen' })).toBeChecked();
  await expect.poll(async () => (await last(page, 'lock-nutrition'))?.on).toBe(true);
  await page.getByLabel('Reminder time').fill('06:30');
  await page.getByRole('button', { name: 'Save reminder' }).click();
  await expect(page.getByText('Daily reminder saved.')).toBeVisible();
  await expect.poll(() => last(page, 'daily-check-in')).toMatchObject({ enabled: true, hour: 6, minute: 30 });
  await page.getByRole('switch', { name: 'Nutrition on lock screen' }).click();
  await expect.poll(async () => (await last(page, 'lock-nutrition')).on).toBe(false);
});

const store = (page, values) => page.addInitScript(values => { if (!sessionStorage.getItem('stored')) { sessionStorage.setItem('stored', '1'); for (const [key, value] of Object.entries(values)) localStorage.setItem(key, value); } }, values);
const comeBack = page => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

test('allowing notifications later brings the card and the check-in back', async ({ page }) => {
  await store(page, { 'pq-lock-nutrition:phone-user': 'on', 'pq-alerts:phone-user': 'on' });
  await phone(page, { canAsk: false, reminder: { enabled: true, hour: 6, minute: 30 } });
  await page.goto('/home');
  await expect.poll(() => sent(page, 'notice-status').then(list => list.length)).toBeGreaterThan(0);
  await page.waitForTimeout(800);
  expect((await sent(page, 'lock-nutrition')).concat(await sent(page, 'daily-check-in'))).toEqual([]);
  await page.evaluate(() => { window.shell.granted = true; });
  await comeBack(page);
  await expect.poll(() => last(page, 'lock-nutrition')).toMatchObject({ on: true, calories: 640 });
  await expect.poll(() => last(page, 'daily-check-in')).toMatchObject({ enabled: true, hour: 6, minute: 30 });
});

test('numbers saved yesterday are never sent as a zero for today', async ({ page }) => {
  await store(page, { 'pq-lock-nutrition:phone-user': 'on' });
  const state = await phone(page, { granted: true, meals: [{ id: 'a', date: '2026-12-22', name: 'Rice', meal: 'Lunch', calories: 640, protein: 42, carbs: 70, fat: 18, time: '12:30' }] });
  await page.clock.setFixedTime(new Date('2026-12-22T21:00:00'));
  await page.goto('/home');
  await expect.poll(() => last(page, 'lock-nutrition')).toMatchObject({ on: true, day: '2026-12-22', calories: 640 });
  state.nutritionStatus = 503; // the next morning, with the server out of reach
  await page.clock.setFixedTime(new Date('2026-12-23T08:00:00'));
  await page.reload();
  await expect.poll(() => sent(page, 'daily-check-in').then(list => list.length)).toBeGreaterThan(0);
  await page.waitForTimeout(800);
  expect(await sent(page, 'lock-nutrition')).toEqual([]);
});

test('alerts turned off without a connection reach the server later', async ({ page }) => {
  await store(page, { 'pq-alerts:phone-user': 'on', 'pq-push-device:phone-user': 'device-1234567890', 'pq-lock-nutrition:phone-user': 'off' });
  const state = await phone(page, { granted: true, reminder: { enabled: false, hour: 20, minute: 0 } });
  await page.goto('/home/notifications');
  await page.getByRole('button', { name: 'Notification settings' }).click();
  state.offline = true;
  await page.getByRole('button', { name: 'Turn off' }).first().click();
  await expect(page.getByText('Alerts are off.')).toBeVisible();
  await page.waitForTimeout(500);
  expect(state.revoked).toBe(0);
  state.offline = false;
  await comeBack(page);
  await expect.poll(() => state.revoked).toBe(1);
  await expect.poll(() => page.evaluate(() => localStorage.getItem('pq-push-device:phone-user'))).toBeNull();
});

test('a registration from an older version goes to the signed-in account, and the next person starts fresh', async ({ page }) => {
  await store(page, { 'physiquequest-push-device': 'device-1234567890', 'pq-push-device:someone-else': 'device-0987654321', 'pq-alerts:someone-else': 'on' });
  await phone(page, { granted: true });
  await page.goto('/home/notifications');
  await page.getByRole('button', { name: 'Notification settings' }).click();
  await expect(page.getByText('Alerts are on', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => [localStorage.getItem('physiquequest-push-device'), localStorage.getItem('pq-push-device:phone-user')])).toEqual([null, 'device-1234567890']);
  await page.evaluate(() => { localStorage.removeItem('pq-alerts:phone-user'); localStorage.removeItem('pq-push-device:phone-user'); });
  await page.reload();
  await page.getByRole('button', { name: 'Notification settings' }).click();
  await expect(page.getByRole('button', { name: 'Enable alerts' })).toBeVisible(); // someone else's choice is not mine
});

test('Enable alerts never replaces a check-in time that is still loading', async ({ page }) => {
  const state = await phone(page, { reminder: { enabled: true, hour: 6, minute: 30 } });
  state.listDelay = 1500;
  await page.goto('/home/notifications');
  await page.getByRole('button', { name: 'Notification settings' }).click();
  await page.getByRole('button', { name: 'Enable alerts' }).click();
  await expect(page.getByText('Alerts are on', { exact: true })).toBeVisible();
  await expect.poll(() => last(page, 'daily-check-in')).toMatchObject({ enabled: true, hour: 6, minute: 30 });
  await page.waitForTimeout(1800);
  expect(state.reminder).toMatchObject({ hour: 6, minute: 30 });
});

test('the offer waits while the phone blocks notifications', async ({ page }) => {
  await phone(page, { canAsk: false });
  await page.goto('/home');
  await expect.poll(() => sent(page, 'notice-status').then(list => list.length)).toBeGreaterThan(1);
  await page.waitForTimeout(2200);
  await expect(offerRow(page)).toHaveCount(0);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('the launch film leaves on the page the person will use, not on the welcome page they pass through', async ({ page }) => {
  await phone(page, { granted: true });
  await page.goto('/launch');
  await expect(page).toHaveURL(/\/home/);
  await expect.poll(() => sent(page, 'page-ready').then(list => list.map(message => message.at))).toEqual(['/home']);
});
