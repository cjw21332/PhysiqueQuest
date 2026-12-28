import { test, expect } from '@playwright/test';

// The release "What's new" dialog would cover the page under test.
test.beforeEach(async ({ page }, info) => {
  await page.addInitScript(() => sessionStorage.setItem('pq-whats-new-shown', '1'));
  // Most tests are about the server's library alone; the exercises kept on the phone have their own.
  if (!info.title.includes('kept on the phone')) await page.route('**/open-exercises.json', route => route.abort());
});

const exercise = { _id: 'api-press', slug: 'api-press', name: 'Backend seated press', targetMuscle: 'Shoulders', equipment: 'Dumbbells', trackingStatus: 'Manual', instructions: ['Keep feet planted.', 'Press overhead slowly.'], gifUrl: 'https://exercise.test/demo.gif', pose: 'missing', status: 'published', source: 'ExerciseDB V1' };
const gif = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');

test('missing GIF uses the matching exercise video and does not use it for another variation', async ({ page }) => {
  const first = { ...exercise, _id: '1RIkUHT', name: 'Dumbbell Iron Cross', gifUrl: 'https://exercise.test/missing.gif' };
  const second = { ...first, _id: 'different-variation', name: 'Dumbbell Iron Cross Variation' };
  await page.route('https://exercise.test/missing.gif', route => route.fulfill({ status: 404 }));
  await page.route('**/dumbbell-iron-cross.mp4', async route => { await new Promise(resolve => setTimeout(resolve, 30000)); await route.abort().catch(() => {}); });
  await setup(page, (route, url, headers) => route.fulfill({ json: { items: [first, second], total: 2, page: 1, pages: 1, limit: 12 }, headers }));
  await page.route('**/exercises/1RIkUHT', route => route.fulfill({ json: first }));
  await page.route('**/exercises/different-variation', route => route.fulfill({ json: second }));
  await page.getByRole('button', { name: /Dumbbell Iron Cross/ }).first().click();
  await expect(page.locator('video.lib-video')).toHaveAttribute('src', /dumbbell-iron-cross\.mp4/);
  await page.getByRole('button', { name: 'Close exercise details' }).click();
  await page.getByRole('button', { name: /Dumbbell Iron Cross Variation/ }).click();
  await expect(page.locator('video.lib-video')).toHaveCount(0);
  await expect(page.getByText('Could not load this demonstration.')).toBeVisible();
});

test('a picture that is gone uses the demo kept on the phone, and grip variations are labelled', async ({ page }) => {
  const missing = { ...exercise, _id: '0I5fUyn', name: 'Band Underhand Pulldown', gifUrl: 'https://exercise.test/missing-archive.gif' };
  await page.route('https://exercise.test/missing-archive.gif', route => route.fulfill({ status: 404 }));
  await page.route('**/open-exercises-dataset/**', route => route.fulfill({ contentType: 'image/gif', body: gif }));
  await setup(page, (route, url, headers) => route.fulfill({ json: { items: [missing], total: 1, page: 1, pages: 1, limit: 12 }, headers }));
  await page.route('**/exercises/0I5fUyn', route => route.fulfill({ json: missing, headers: { 'access-control-allow-origin': '*' } }));
  await page.getByRole('button', { name: /Band Underhand Pulldown/ }).click();
  await expect(page.locator('.lx-demo img')).toHaveAttribute('src', /open-exercises-dataset\/.+\.webp$/);
  await expect(page.getByRole('dialog').getByRole('link', { name: 'CC BY 4.0' })).toBeVisible();
  await expect(page.getByText('Movement variation · Underhand grip')).toBeVisible();
});

test('exercises kept on the phone are searched, paged and opened with the server ones', async ({ page }) => {
  await page.route('**/open-exercises-dataset/**', route => route.fulfill({ contentType: 'image/gif', body: gif }));
  await setup(page, (route, url, headers) => { const search = url.searchParams.get('search'), items = search || url.searchParams.get('page') !== '1' ? [] : [exercise]; return route.fulfill({ json: { items, total: search ? 0 : 1, page: 1, pages: 1, limit: 12 }, headers }); });
  await expect(page.locator('.lib-item')).toHaveCount(12);
  await page.locator('.lib-item').nth(1).click();
  const sheet = page.locator('.lx-sheet');
  await expect(sheet.locator('.lx-demo img')).toHaveAttribute('src', /open-exercises-dataset\/.+\.webp$/);
  await expect(sheet).toContainText('Camera tracking is available.');
  await expect(sheet.locator('.lx-steps li').first()).toBeVisible();
  await expect(sheet.getByRole('alert')).toHaveCount(0);
  await page.getByRole('button', { name: 'Close exercise details' }).click();
  await page.getByRole('searchbox', { name: 'Search exercises' }).fill('overhand dumbbell row');
  await expect(page.locator('.lib-item').first()).toContainText('Dumbbell Bent-Over Row');
});

// Sheets slide in; measure them at rest.
test.use({ contextOptions: { reducedMotion: 'reduce' } });

async function pickEquipment(page, value) {
  const filters = page.getByRole('button', { name: 'Filters & sorting' });
  if (await filters.getAttribute('aria-expanded') === 'false') await filters.click();
  await page.getByRole('button', { name: /^Equipment type:/ }).click();
  await page.getByRole('dialog', { name: 'Equipment type' }).getByRole('button', { name: new RegExp(`^${value}$`, 'i') }).click();
}
const equipmentRow = page => page.locator('#library-filter-controls button[aria-label^="Equipment type:"]');

async function setup(page, catalog, detailHandler) {
  await page.addInitScript(() => localStorage.setItem('physiquequest-auth', JSON.stringify({ id: 'test', token: 'test-token' })));
  await page.route('https://exercise.test/demo.gif', route => route.fulfill({ contentType: 'image/gif', body: gif }));
  await page.route('**/api/**', async route => {
    const request = route.request(), url = new URL(request.url());
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (url.pathname.endsWith('/auth/session/migrate') || url.pathname.endsWith('/auth/session/refresh')) return route.fulfill({ json: { access_token: 'test-token', expires_in: 3600, user: { id: 'test', name: 'Test', email: 'test@example.test', emailVerified: true } }, headers });
    if (url.pathname.endsWith('/exercises')) return catalog(route, url, headers);
    if (url.pathname.endsWith('/exercises/api-press')) return detailHandler ? detailHandler(route, headers) : route.fulfill({ json: { ...exercise, instructions: ['Keep feet planted.', 'Fresh detail: press overhead slowly.'] }, headers });
    const json = url.pathname.endsWith('/profile') ? { name: 'Test', equipment: [] } : url.pathname.endsWith('/coach/plan') ? { days: [], weekLabel: 'Week' } : {};
    return route.fulfill({ json, headers });
  });
  await page.goto('/coach');
  await page.getByRole('button', { name: /Exercise library/ }).click();
}

test('exercise details scroll beneath a stationary, fully visible header', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const long = { ...exercise, name: 'Alternating seated press', instructions: Array(18).fill('Press overhead slowly and return with control.') };
  await setup(page, (route, url, headers) => route.fulfill({ json: { items: [long], total: 1, page: 1, pages: 1, limit: 12 }, headers }), (route, headers) => route.fulfill({ json: long, headers }));
  await page.getByRole('button', { name: /Alternating seated press/i }).click();
  const dialog = page.getByRole('dialog');
  const header = dialog.locator('.pq-sheet-head');
  const content = dialog.locator('.pq-sheet-scroll');
  await expect(dialog.getByText('Movement variation · Alternating')).toBeVisible();
  const before = await header.boundingBox();
  await content.evaluate(el => { el.scrollTop = el.scrollHeight; });
  await expect.poll(() => content.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
  const after = await header.boundingBox();
  const bounds = await dialog.boundingBox();
  expect(after.y).toBe(before.y);
  expect(after.y).toBeGreaterThanOrEqual(bounds.y);
  await expect(dialog.getByRole('button', { name: 'Close exercise details' })).toBeVisible();
  await content.evaluate(el => { el.scrollTop = 0; });
  await expect.poll(() => content.evaluate(el => el.scrollTop)).toBe(0);
});

test('library highlights available camera options and keeps filters usable on mobile', async ({ page }, info) => {
  const manual = { ...exercise, _id: '01qpYSe', name: 'Manual example', gifUrl: '' };
  const camera = { ...exercise, _id: '0lQnxMZ', name: 'Camera example', gifUrl: '' };
  await page.setViewportSize({ width: 360, height: 800 });
  await setup(page, (route, url, headers) => route.fulfill({ json: { items: [manual, camera], total: 2, page: 1, limit: 12, pages: 1 }, headers }));
  const items = page.locator('.lib-item');
  await expect(items).toHaveCount(2);
  // Every catalog exercise now has a tracker, so both rank the same and keep the server's order.
  await expect(items).toContainText(['Manual Example', 'Camera Example']);
  const toggle = page.getByRole('button', { name: 'Filters & sorting' });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await page.getByRole('button', { name: /Equipment type:/ }).click();
  const picker = page.getByRole('dialog', { name: 'Equipment type' });
  await expect(picker).toBeVisible();
  await picker.getByRole('button', { name: 'Dumbbell', exact: true }).click();
  await expect(page.getByRole('button', { name: /Equipment type: Dumbbell/ })).toBeVisible();
  const clear = page.getByRole('button', { name: 'Clear filters' });
  await expect(page.locator('#library-filter-controls').getByRole('button', { name: 'Clear filters' })).toBeVisible();
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await page.setViewportSize({ width: 360, height: 800 });
  await page.screenshot({ path: info.outputPath('library-redesign.png') });
  await clear.click();
  await expect(page.getByRole('button', { name: /Equipment type: Any Equipment/i })).toBeVisible();
});

test('saved exercises survive reload and remain searchable when catalog requests fail', async ({ page }) => {
  let offline = false;
  await setup(page, (route, url, headers) => offline
    ? route.fulfill({ status: 503, json: { message: 'Unavailable' }, headers })
    : route.fulfill({ json: { items: [exercise], total: 1, page: 1, limit: 12, pages: 1 }, headers }));
  await expect(page.getByRole('button', { name: /Backend seated press/i })).toBeVisible();
  await expect.poll(() => page.evaluate(() => new Promise((resolve, reject) => {
    const open = indexedDB.open('physiquequest-exercise-catalog');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => { const db = open.result; const count = db.transaction('exercises').objectStore('exercises').count(); count.onsuccess = () => { db.close(); resolve(count.result); }; };
  }))).toBe(1);
  offline = true;
  await page.reload();
  await expect(page.getByText(/Offline: showing saved exercises/)).toBeVisible();
  await page.getByRole('searchbox', { name: 'Search exercises' }).fill('seated');
  await expect(page.getByRole('button', { name: /Backend seated press/i })).toBeVisible();
});

test('Coach library loads API records, searches, filters, pages and opens real details', async ({ page }) => {
  const queries = [];
  await setup(page, (route, url, headers) => {
    queries.push(Object.fromEntries(url.searchParams));
    const item = url.searchParams.get('page') === '2' ? { ...exercise, _id: 'second', name: 'Second page press' } : exercise;
    return route.fulfill({ json: { items: [item], total: 13, page: Number(url.searchParams.get('page') || 1), limit: 12, pages: 2 }, headers });
  });
  await expect(page.getByRole('button', { name: /Backend seated press/i })).toBeVisible();
  await expect(page.getByText('Sample library')).toHaveCount(0);
  await page.getByRole('button', { name: /Backend seated press/i }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByText('Fresh detail: press overhead slowly.')).toBeVisible();
  await expect(page.getByText('AI tracked', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Not specified')).toHaveCount(0);
  const demonstration = page.getByRole('img', { name: /Exercise demonstration - Backend seated press/i });
  await page.getByRole('button', { name: 'Play exercise demonstration' }).click();
  await expect(demonstration).toBeVisible();
  await expect(demonstration).toHaveAttribute('src', exercise.gifUrl);
  const picture = await demonstration.boundingBox();
  const sheet = await page.getByRole('dialog').boundingBox();
  expect(picture.y).toBeGreaterThanOrEqual(sheet.y);
  expect(picture.width).toBeLessThanOrEqual(sheet.width);
  await page.getByRole('button', { name: 'Pause exercise demonstration' }).click();
  await expect(page.locator('.lx-demo canvas')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Play exercise demonstration' })).toBeVisible();
  await page.getByRole('button', { name: 'Close exercise details' }).click();
  await page.getByRole('searchbox', { name: 'Search exercises' }).fill('seated');
  await expect.poll(() => queries.at(-1)?.search).toBe('seated');
  await pickEquipment(page, 'Dumbbells?');
  await expect.poll(() => queries.at(-1)?.equipment).toBe('Dumbbells');
  await page.getByRole('button', { name: 'Next page' }).click();
  await expect(page.getByRole('button', { name: /Second page press/i })).toBeVisible();
});

test('recent pages and exercise details reopen from the account cache', async ({ page }) => {
  let catalogRequests = 0, detailRequests = 0;
  await setup(page, (route, url, headers) => {
    catalogRequests++;
    return route.fulfill({ json: { items: [exercise], total: 13, page: Number(url.searchParams.get('page') || 1), limit: 12, pages: 2 }, headers });
  }, (route, headers) => { detailRequests++; return route.fulfill({ json: exercise, headers }); });
  const row = page.getByRole('button', { name: /Backend seated press/i });
  await expect(row).toBeVisible();
  await row.click();
  await expect(page.getByText('Press overhead slowly.')).toBeVisible();
  await page.getByRole('button', { name: 'Close exercise details' }).click();
  await row.click();
  await expect(page.getByText('Press overhead slowly.')).toBeVisible();
  expect(detailRequests).toBe(1);
  await page.getByRole('button', { name: 'Close exercise details' }).click();
  await page.getByRole('button', { name: 'Next page' }).click();
  await expect(page.getByText('Page 2 of 2')).toBeVisible();
  await page.getByRole('button', { name: 'Previous page' }).click();
  await expect(page.getByText('Page 1 of 2')).toBeVisible();
  expect(catalogRequests).toBe(2);
});

test('details failure retries the provider and Escape returns focus to the exercise', async ({ page }) => {
  let attempts = 0;
  await setup(page, (route, url, headers) => route.fulfill({ json: { items: [exercise], total: 1, page: 1, limit: 12, pages: 1, source: 'ExerciseDB V1' }, headers }), (route, headers) => {
    attempts += 1;
    return attempts === 1 ? route.fulfill({ status: 503, json: { message: 'Exercise details unavailable' }, headers }) : route.fulfill({ json: exercise, headers });
  });
  const row = page.getByRole('button', { name: /Backend seated press/i });
  await row.click();
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('Something went wrong');
  await expect(page.getByText('Press overhead slowly.')).toBeVisible();
  await page.getByRole('button', { name: 'Retry details' }).click();
  await expect(page.getByText('Press overhead slowly.')).toBeVisible();
  expect(attempts).toBe(2);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(row).toBeFocused();
});

test('failed GIF reloads provider detail and stays truthful about media', async ({ page }) => {
  let detailRequests = 0;
  await setup(page, (route, url, headers) => route.fulfill({ json: { items: [exercise], total: 1, page: 1, limit: 12, pages: 1 }, headers }), (route, headers) => {
    detailRequests += 1;
    return route.fulfill({ json: { ...exercise, gifUrl: detailRequests === 1 ? 'https://exercise.test/broken.gif' : exercise.gifUrl }, headers });
  });
  await page.route('https://exercise.test/broken.gif', route => route.fulfill({ status: 404, body: '' }));
  await page.getByRole('button', { name: /Backend seated press/i }).click();
  await expect(page.getByText('Could not load this demonstration.')).toBeVisible();
  await expect(page.locator('video')).toHaveCount(0);
  await page.getByRole('button', { name: 'Retry demonstration' }).click();
  await expect(page.getByRole('button', { name: 'Play exercise demonstration' })).toBeVisible();
  expect(detailRequests).toBe(2);
});

test('library and bottom sheet fit narrow phones and desktop', async ({ page }) => {
  await setup(page, (route, url, headers) => route.fulfill({ json: { items: [exercise], total: 1, page: 1, limit: 12, pages: 1 }, headers }));
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(equipmentRow(page)).toHaveAttribute('aria-label', /Any equipment/i);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.getByRole('button', { name: /Backend seated press/i }).click();
    await expect(page.getByText('Fresh detail: press overhead slowly.')).toBeVisible();
    const sheet = await page.getByRole('dialog').boundingBox();
    expect(sheet.x).toBeGreaterThanOrEqual(0);
    expect(sheet.x + sheet.width).toBeLessThanOrEqual(width);
    expect(Math.round(sheet.y + sheet.height)).toBeLessThanOrEqual(844);
    expect(await page.getByRole('dialog').evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
    await page.getByRole('button', { name: 'Close exercise details' }).click();
  }
});

test('filters and repeated detail navigation remain usable on slow mobile and tablet layouts', async ({ page }) => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 125000, uploadThroughput: 62500 });
  await setup(page, async (route, url, headers) => {
    await new Promise(resolve => setTimeout(resolve, 300));
    return route.fulfill({ json: { items: [exercise], total: 1500, page: 1, limit: 12, pages: 125 }, headers });
  });
  for (const width of [360, 390, 768]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(page.locator('.lib-item')).toHaveCount(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await pickEquipment(page, 'Dumbbells?');
    await expect(page.getByRole('button', { name: 'Clear filters' })).toBeVisible();
    await page.getByRole('button', { name: 'Clear filters' }).click();
    await expect(equipmentRow(page)).toHaveAttribute('aria-label', /Any equipment/i);
    await page.getByRole('button', { name: /Backend seated press/i }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByRole('button', { name: 'Close exercise details' }).click();
  }
  await page.getByRole('searchbox', { name: 'Search exercises' }).fill('x'.repeat(100));
  await expect(page.getByRole('searchbox', { name: 'Search exercises' })).toHaveValue('x'.repeat(100));
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page.getByRole('searchbox', { name: 'Search exercises' })).toHaveValue('');
});

test('storage quota failures leave the library usable', async ({ page }) => {
  await page.addInitScript(() => {
    const original = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      if (this.name === 'exercises') throw new DOMException('Quota exceeded', 'QuotaExceededError');
      return original.apply(this, args);
    };
  });
  await setup(page, (route, url, headers) => route.fulfill({ json: { items: [exercise], total: 1, page: 1, limit: 12, pages: 1 }, headers }));
  await expect(page.getByText('Offline saving is unavailable.')).toBeVisible();
  await page.getByRole('button', { name: /Backend seated press/i }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
});

test('API failure stays visible, retry loads an honest empty library', async ({ page }) => {
  let fail = true;
  await setup(page, (route, url, headers) => fail ? route.fulfill({ status: 503, json: { message: 'Catalog temporarily unavailable' }, headers }) : route.fulfill({ json: { items: [], total: 0, page: 1, limit: 12, pages: 0 }, headers }));
  await expect(page.locator('.lx').getByRole('alert')).toContainText('Could not load exercises');
  await expect(page.getByText('Dumbbell bench press', { exact: true })).toHaveCount(0);
  await expect(page.getByText('No exercises match those filters.')).toHaveCount(0);
  fail = false;
  await page.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect(page.getByText('No exercises match those filters.')).toBeVisible();
});
test('full exercise names and wrapped filters remain usable across library sizes', async ({ page }, info) => {
  const long = { ...exercise, name: 'Single-arm half-kneeling resistance band overhead shoulder press with controlled tempo' };
  await setup(page, (route, url, headers) => route.fulfill({ json: { items: [long], total: 1, page: 1, limit: 12, pages: 1 }, headers }));
  const row = page.getByRole('button', { name: /Single-arm half-kneeling/i });
  await expect(row).toBeVisible();
  for (const [width,height] of [[320,568],[390,844],[844,390],[1280,900]]) {
    await page.setViewportSize({ width,height });
    expect(await row.locator('strong').evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    for (const select of await page.locator('#library-filter-controls button').all()) {
      const box = await select.boundingBox();if (!box) continue;expect(box.x).toBeGreaterThanOrEqual(0);expect(box.x+box.width).toBeLessThanOrEqual(width);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: info.outputPath(`library-layout-${width}.png`), animations:'disabled', fullPage:true });
  }
  const equipment = equipmentRow(page);
  await pickEquipment(page, '(Resistance )?Bands?');
  await page.getByRole('button', { name:'Clear filters',exact:true }).click();
  await expect(equipment).toHaveAttribute('aria-label', /Any equipment/i);
  await expect(page.getByRole('group', { name: 'Muscle group' })).toHaveCount(0);
  await expect(page.locator('.library-equipment-panel')).toHaveCount(0);
});

test('quick chips filter by Bitalyze equipment and muscle groups, and details show muscle roles, history and notes', async ({ page }) => {
  const queries = [];
  const detailed = { ...exercise, targetMuscles: ['delts'], secondaryMuscles: ['triceps'] };
  await setup(page, (route, url, headers) => { queries.push(url.search); return route.fulfill({ json: { items: [detailed], total: 1, page: 1, pages: 1, limit: 12 }, headers }); }, (route, headers) => route.fulfill({ json: detailed, headers }));
  const equipmentChips = page.getByRole('group', { name: 'Equipment', exact: true }).getByRole('button');
  await expect(equipmentChips).toHaveText(['Barbell', 'Dumbbell', 'Bodyweight', 'Kettlebell', 'Cable', 'Machine', 'Smith Machine', 'EZ Bar', 'Pull-Up Bar', 'Resistance Band']);
  await equipmentChips.filter({ hasText: 'Smith Machine' }).click();
  await expect(equipmentChips.filter({ hasText: 'Smith Machine' })).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => queries.at(-1)).toContain('equipment=Smith+machine');
  await page.getByRole('group', { name: 'Muscles', exact: true }).getByRole('button', { name: 'Core' }).click();
  await expect.poll(() => queries.at(-1)).toContain('waist');
  await page.getByRole('button', { name: /Backend seated press/i }).first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.locator('.lx-muscles')).toContainText('ShouldersPrimary');
  await expect(dialog.locator('.lx-muscles')).toContainText('TricepsSecondary');
  await dialog.getByRole('button', { name: 'History' }).click();
  await expect(dialog.getByText(/No sessions yet/)).toBeVisible();
  await dialog.getByRole('textbox', { name: /Notes/ }).fill('Tuck elbows');
  await dialog.getByRole('button', { name: 'Save note' }).click();
  await expect(dialog.getByRole('button', { name: 'Save note' })).toBeDisabled();
  expect(await page.evaluate(() => localStorage.getItem('pq-exercise-note:api-press'))).toBe('Tuck elbows');
});

test('history shows how form changed and how close the camera count was', async ({ page }, info) => {
  await page.setViewportSize({ width: 360, height: 804 });
  await setup(page, (route, url, headers) => route.fulfill({ json: { items: [exercise], total: 1, page: 1, pages: 1, limit: 12 }, headers }), (route, headers) => route.fulfill({ json: exercise, headers }));
  const past = (days, bad) => { const at = new Date(Date.now() - days * 864e5).toISOString(); return { _id: `p${days}`, status: 'completed', startedAt: at, endedAt: at, exerciseIds: ['api-press'], sets: [{ setId: 'api-press:0', exerciseId: 'api-press', setIndex: 0, reps: 10, detectedReps: bad > 3 ? 11 : 10, loadKg: 20, status: 'completed', source: 'manual', form: { full: 10, short: 0, clean: 10 - bad, flagged: Array.from({ length: bad }, (_, i) => ({ rep: i + 1, issues: ['torso_swing'] })) } }] }; };
  await page.route(/\/workouts\?/, route => route.fulfill({ json: [past(8, 5), past(1, 2)], headers: { 'access-control-allow-origin': '*' } }));
  await page.reload();
  await page.getByRole('button', { name: /Backend seated press/i }).click();
  await page.getByRole('button', { name: 'History', exact: true }).click();
  await expect(page.getByText('2 of 10 reps last session, 5 of 10 before. Improving.')).toBeVisible();
  await expect(page.getByText(/within 1 rep of what you saved in 2 of 2 sets/)).toBeVisible();
  await page.locator('.lx-form').scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath('form-history.png'), animations: 'disabled' });
});

test('an exercise can be added to a day of a saved program', async ({ page }) => {
  let saved;
  const program = { id: 'p1', name: 'Push and pull', source: 'custom', days: [{ id: 'd1', title: 'Push day', weekday: 0, exercises: [] }] };
  await setup(page, (route, url, headers) => route.fulfill({ json: { items: [exercise], total: 1, page: 1, pages: 1, limit: 12 }, headers }));
  await page.route('**/coach/programs**', route => {
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (route.request().method() === 'PUT') { saved = route.request().postDataJSON(); return route.fulfill({ json: { items: [saved] }, headers }); }
    return route.fulfill({ status: route.request().method() === 'OPTIONS' ? 204 : 200, json: { items: [program] }, headers });
  });
  await page.getByRole('button', { name: /Backend seated press/i }).click();
  await page.getByRole('button', { name: 'Add to program' }).click();
  await page.getByRole('button', { name: /Push day/ }).click();
  await expect(page.getByText('Added to Push day in Push and pull.')).toBeVisible();
  expect(saved.days[0].exercises).toMatchObject([{ exerciseId: 'api-press', name: 'Backend seated press', sets: expect.any(Number) }]);
});
