import { test, expect } from '@playwright/test';

test('notifications show account data, mark read, and persist reminder settings', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('pq-whats-new-shown', '1'));
  let state = { items: [{ id: 'one', icon: 'clipboard', title: 'Workout completed', subtitle: '', body: 'Saved', time: 'now', group: 'Today', unread: true }], reminder: null };
  await page.route('**/api/**', async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    let result = {};
    if (path.includes('/auth/session/')) result = { user: { id: 'notification-test', name: 'Test', email: 'test@example.test' }, access_token: 'test-token', expires_in: 3600 };
    else if (path.endsWith('/profile')) result = { name: 'Test', goal: 'Maintain', duration: '45 min', equipment: [] };
    else if (path.endsWith('/nutrition')) result = { meals: [], water: [] };
    else if (path.endsWith('/activity/state')) result = { state: { level: 1, currentExp: 0, nextLevelExp: 100 }, dailyMissions: [], badges: [] };
    else if (path.endsWith('/coach/plan')) result = { days: [], libraryReady: false };
    else if (path.endsWith('/notifications/reminder')) { state = { ...state, reminder: request.postDataJSON() }; result = state; }
    else if (path.endsWith('/notifications/one/read')) { state = { ...state, items: state.items.map(item => ({ ...item, unread: false })) }; result = state; }
    else if (path.endsWith('/notifications')) result = state;
    return route.fulfill({ json: result, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
  });
  await page.goto('/home/notifications');
  await expect(page.getByRole('button', { name: 'Workout completed, Saved, unread, mark as read' })).toBeVisible();
  await page.getByRole('button', { name: 'Workout completed, Saved, unread, mark as read' }).click();
  await expect(page.getByRole('button', { name: 'Workout completed, Saved', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Notification settings' }).click();
  await page.getByLabel('Reminder time').fill('');
  await page.getByRole('button', { name: 'Save reminder' }).click();
  await expect(page.getByText('Choose a reminder time.')).toBeVisible();
  await page.getByLabel('Reminder time').fill('19:30');
  await page.getByRole('button', { name: 'Save reminder' }).click();
  await expect(page.getByText('Daily reminder saved.')).toBeVisible();
  await page.getByRole('button', { name: 'Back to Notifications' }).click();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Workout completed, Saved', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Notification settings' }).click();
  await expect(page.getByLabel('Reminder time')).toHaveValue('19:30');
});

/** A signed-in account with today's meal, for the rows that replaced pop-ups. */
async function member(page) {
  await page.route('**/ready', route => route.fulfill({ json: { status: 'ready' }, headers: { 'access-control-allow-origin': '*' } }));
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname;
    let json = {};
    if (path.includes('/auth/session/')) json = { user: { id: 'row-user', name: 'Test', email: 'test@example.test', emailVerified: true }, access_token: 'test-token', expires_in: 3600 };
    else if (path.endsWith('/profile')) json = { name: 'Test', goal: 'Maintain', duration: '45 min', equipment: [] };
    else if (path.endsWith('/nutrition')) json = { meals: [], water: [] };
    else if (path.endsWith('/activity/state')) json = { state: {}, dailyMissions: [], badges: [] };
    else if (path.endsWith('/coach/plan')) json = { days: [], libraryReady: false };
    else if (path.endsWith('/notifications')) json = { items: [], reminder: null };
    else if (path.endsWith('/workouts')) json = [];
    return route.fulfill({ json, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
  });
}

test('news and the lock screen offer wait in one row each and never open by themselves', async ({ page }) => {
  await member(page);
  await page.addInitScript(() => {
    localStorage.setItem('physiquequest-auth', JSON.stringify({ id: 'row-user', token: 'test-token' }));
    if (!sessionStorage.getItem('seeded')) { localStorage.setItem('pq-whats-new-seen-version', '1.0.0'); sessionStorage.setItem('seeded', '1'); }
    const reply = (name, detail) => setTimeout(() => window.dispatchEvent(new CustomEvent(name, { detail })), 20);
    window.ReactNativeWebView = { postMessage(raw) {
      const message = JSON.parse(raw);
      if (/-offline-account$/.test(message.type)) reply('physiquequest:offline-account', { requestId: message.requestId, account: { id: 'row-user', expiresAt: Date.now() + 864e5 } });
      if (message.type === 'notice-status') reply('physiquequest:notice-status', { granted: false, canAsk: true });
    } };
  });
  await page.goto('/home');
  const news = page.getByRole('button', { name: /^What's new in / }), offer = page.getByRole('button', { name: 'Show nutrition on your lock screen?' });
  await expect(news).toBeVisible();
  await page.waitForTimeout(2200);
  await expect(page.locator('.app-notice')).toHaveCount(1);
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  for (const button of await page.locator('.app-notice button').all()) expect((await button.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await news.click();
  await page.getByRole('dialog', { name: "What's new" }).getByRole('button', { name: 'Got it' }).click();
  await expect(news).toHaveCount(0);
  await expect(offer).toBeVisible();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await offer.click();
  const sheet = page.getByRole('dialog', { name: 'Nutrition on your lock screen' });
  await expect(sheet).toContainText('Anyone holding your phone can see it too');
  await sheet.getByRole('button', { name: 'Not now' }).click();
  await expect(page.locator('.app-notice')).toHaveCount(0);
});
