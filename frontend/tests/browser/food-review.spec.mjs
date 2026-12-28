import { test, expect } from '@playwright/test';
// Signed-in pages show What's New once per release; mark it seen so it never covers the controls under test.
test.beforeEach(async ({ page }) => { await page.addInitScript(() => { try { sessionStorage.setItem('pq-whats-new-shown', '1'); } catch {} }); });

test('reviews a scan, replaces a food, adds another and saves only included items', async ({ page }, testInfo) => {
  let scans = 0, saved;
  await page.addInitScript(() => localStorage.setItem('physiquequest-auth', JSON.stringify({ id: 'review', token: 'test' })));
  await page.route('**/api/**', async route => {
    const request = route.request(), path = new URL(request.url()).pathname;
    let json = {};
    if (path.includes('/auth/session/')) json = { access_token: 'test', expires_in: 3600, user: { id: 'review', name: 'Test', email: 'test@example.test', emailVerified: true } };
    else if (path.endsWith('/profile')) json = { name: 'Test', goal: 'General fitness', equipment: [], days: [] };
    else if (path.endsWith('/nutrition')) json = { meals: [], water: [] };
    else if (path.endsWith('/activity/state')) json = { state: {}, dailyMissions: [] };
    else if (path.endsWith('/workouts')) json = [];
    else if (path.endsWith('/nutrition/scan/names')) { scans++; json = { request_id: '1', model: 'test', degraded: false, unmatched: [], totals: { kcal: 100, protein_g: 10, carbs_g: 0, fat_g: 1 }, items: [{ food_name: 'chicken', est_weight_g: 100, confidence: 0.8, found: true, fdc_id: 1, description: 'Old chicken', nutrition_source: 'Web nutrition estimate: https://example.test/food', per_100g: { kcal: 100, protein_g: 10, carbs_g: 0, fat_g: 1 }, kcal: 100, protein_g: 10, carbs_g: 0, fat_g: 1 }] }; }
    else if (path.endsWith('/nutrition/foods/search')) { const query = new URL(request.url()).searchParams.get('q'); json = { candidates: [{ fdc_id: query.toLowerCase().includes('egg') ? 3 : 2, description: query.toLowerCase().includes('egg') ? 'Fried egg' : 'Roasted chicken breast', data_type: 'Survey' }] }; }
    else if (path.endsWith('/nutrition/foods/2') || path.endsWith('/nutrition/foods/3')) { const egg = path.endsWith('/3'); json = { fdc_id: egg ? 3 : 2, description: egg ? 'Fried egg' : 'Roasted chicken breast', data_type: 'Survey', per_100g: { kcal: egg ? 200 : 165, protein_g: egg ? 10 : 31, carbs_g: 0, fat_g: 4 } }; }
    else if (path.endsWith('/nutrition/meals/from-scan')) { saved = request.postDataJSON(); json = { meals: [], water: [] }; }
    await route.fulfill({ json, headers: { 'access-control-allow-origin': '*' } });
  });
  await page.goto('/scan');
  await page.getByRole('button', { name: 'Gallery' }).click();
  await page.getByLabel('Upload a meal photo').setInputFiles({ name: 'meal.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aP8AAAAASUVORK5CYII=', 'base64') });
  await expect(page.getByRole('heading', { name: 'Ready to scan?' })).toBeVisible();
  // One step: the photo, where it goes, an optional description and Analyse. Nothing is sent before that.
  await expect(page.getByRole('img', { name: 'Selected meal photo' })).toBeVisible();
  await expect(page.getByText('Your photo is sent to our AI service to identify the food.')).toBeInViewport();
  await expect(page.getByLabel('Food description (optional)')).toBeVisible();
  expect(scans).toBe(0);
  await expect(page.getByPlaceholder('e.g. 1 cup rice, fried egg')).toBeVisible();
  for (const viewport of [{ width: 390, height: 844 }, { width: 1280, height: 800 }]) {
    await page.setViewportSize(viewport);
    const bounds = await page.locator('.sn-dialog').boundingBox();
    expect(bounds).not.toBeNull();
    expect(Math.abs(bounds.x + bounds.width / 2 - viewport.width / 2)).toBeLessThan(6); // the page reserves a scrollbar gutter on desktop
    expect(Math.abs(bounds.y + bounds.height - viewport.height)).toBeLessThan(2); // bottom sheet
    expect(bounds.width).toBeLessThanOrEqual(viewport.width);
    await page.screenshot({ path: testInfo.outputPath(`description-${viewport.width}.png`) });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Analyse', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Review your meal' })).toBeVisible();

  // The photo runs edge to edge above the results.
  for (const viewport of [{ width: 390, height: 844 }, { width: 320, height: 680 }]) {
    await page.setViewportSize(viewport);
    const { photo, shown } = await page.evaluate(() => ({ photo: document.querySelector('.sn-photo').getBoundingClientRect().toJSON(), shown: document.querySelector('.scan-content').clientWidth }));
    expect(Math.abs(photo.width - shown)).toBeLessThan(2);
    expect(photo.height).toBeGreaterThanOrEqual(180);
    expect(photo.height).toBeLessThan(viewport.height / 2);
  }
  await page.setViewportSize({ width: 390, height: 844 });

  const itemName = page.locator('.sn-item-name b').first();
  await itemName.scrollIntoViewIfNeeded();
  await itemName.click();
  await page.getByText('Nutrition details').click();
  await expect(page.getByText(/Web nutrition estimate|example\.test\/food/)).toHaveCount(0);
  await page.getByText('Nutrition details').click();
  await expect(page.getByRole('heading', { name: 'Review your meal' })).toBeVisible();
  expect(await page.evaluate(() => document.body.scrollTop)).toBe(0);
  await page.getByRole('button', { name: 'Change food' }).click();
  await page.getByRole('searchbox', { name: 'Food name' }).fill('roasted chicken');
  await page.getByRole('button', { name: /Roasted Chicken Breast/ }).click();
  await expect(page.getByText(/Selected: Roasted chicken breast/)).toBeVisible();
  await page.getByRole('button', { name: 'Use food' }).click();
  await page.getByLabel('Estimated weight for Roasted chicken breast in grams').fill('120');
  await page.locator('.sn-items li').first().getByText('Nutrition details').click();
  await expect(page.locator('.sn-items li').first().locator('p').getByText(/198 kcal/)).toBeVisible();
  await page.getByRole('button', { name: 'Add missing food' }).click();
  await page.getByRole('searchbox', { name: 'Food name' }).fill('egg');
  await page.getByRole('button', { name: /Fried Egg/ }).click();
  await expect(page.getByText(/Selected: Fried egg/)).toBeVisible();
  await page.getByLabel('Quantity', { exact: true }).fill('50');
  await page.getByRole('button', { name: 'Use food' }).click();
  const egg = page.locator('.sn-items li').filter({ hasText: 'Fried Egg' });
  await egg.locator('.sn-food-row').click();
  await egg.getByRole('button', { name: 'Exclude' }).click();
  await expect(egg.getByRole('button', { name: 'Restore' })).toBeVisible();
  await expect(page.locator('.sn-totals').getByText('198 kcal', { exact: true })).toBeVisible();
  await egg.getByRole('button', { name: 'Restore' }).click();
  await expect(page.locator('.sn-totals').getByText('296 kcal', { exact: true })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('review.png'), fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('button', { name: /^Save to (breakfast|lunch|dinner|snack)$/ }).click();
  await expect.poll(() => saved).toBeTruthy();
  expect(saved.items).toHaveLength(2);
  expect(saved.idempotency_key).toMatch(/^[a-f0-9]{32}$/);
  expect(saved.items[0]).toMatchObject({ fdc_id: 2, est_weight_g: 120, identification_method: 'corrected' });
  expect(saved.items[1]).toMatchObject({ fdc_id: 173423, est_weight_g: 50, identification_method: 'manual' });
  expect(scans).toBe(1);
});

test('fixes a portion and answers the one question in a tap each', async ({ page }, testInfo) => {
  let saved;
  const food = (food_name, fdc_id, est_weight_g, kcal, extra = {}) => ({ food_name, fdc_id, est_weight_g, confidence: .9, found: true, description: food_name, kcal: kcal * est_weight_g / 100, protein_g: est_weight_g / 10, carbs_g: 0, fat_g: est_weight_g / 10, per_100g: { kcal, protein_g: 10, carbs_g: 0, fat_g: 10, fiber_g: .4 }, evidence: { name: 'visually_identified', quantity: 'estimated', preparation: 'unknown', added_oil: 'unknown' }, ...extra });
  await page.addInitScript(() => localStorage.setItem('physiquequest-auth', JSON.stringify({ id: 'review', token: 'test' })));
  await page.route('**/api/**', async route => {
    const request = route.request(), path = new URL(request.url()).pathname;
    let json = {};
    if (path.includes('/auth/session/')) json = { access_token: 'test', expires_in: 3600, user: { id: 'review', name: 'Test', email: 'test@example.test', emailVerified: true } };
    else if (path.endsWith('/profile')) json = { name: 'Test', goal: 'General fitness', equipment: [], days: [] };
    else if (path.endsWith('/nutrition')) json = { meals: [], water: [] };
    else if (path.endsWith('/activity/state')) json = { state: {}, dailyMissions: [] };
    else if (path.endsWith('/workouts')) json = [];
    else if (path.endsWith('/nutrition/scan/names')) return route.fulfill({ status: 404, json: { message: 'Not found' }, headers: { 'access-control-allow-origin': '*' } });
    else if (path.endsWith('/nutrition/scan')) json = { request_id: '1', degraded: false, unmatched: [], totals: { kcal: 408, protein_g: 26, carbs_g: 0, fat_g: 26 }, items: [food('White rice, cooked', 169757, 160, 130), food('Chicken adobo, thigh', 900000009, 100, 200)],
      servings: [{ serving: '1 cup', serving_g: 158 }, { serving: '1 thigh with sauce', serving_g: 100 }],
      question: { item: 1, text: 'Did you eat the skin?', if_no: { fdc_id: 900000036, description: 'Chicken adobo, thigh, no skin', nutrition_source: 'PhysiqueQuest standard recipe', per_100g: { kcal: 170, protein_g: 20, carbs_g: 1, fat_g: 9, fiber_g: .1 } } } };
    else if (path.endsWith('/nutrition/meals/from-scan')) { saved = request.postDataJSON(); json = { meals: [], water: [] }; }
    await route.fulfill({ json, headers: { 'access-control-allow-origin': '*' } });
  });
  await page.setViewportSize({ width: 360, height: 804 });
  await page.goto('/scan');
  await page.getByRole('button', { name: 'Gallery' }).click();
  await page.getByLabel('Upload a meal photo').setInputFiles({ name: 'meal.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aP8AAAAASUVORK5CYII=', 'base64') });
  await page.getByRole('button', { name: 'Analyse', exact: true }).click();
  await page.locator('.sn-food-row').first().click();
  await expect(page.getByText('Likely 110 to 210 g.')).toBeVisible();
  const totals = page.locator('.sn-totals [data-macro=kcal]');
  await expect(totals).toContainText('408 kcal');
  await page.getByRole('group', { name: /1 Cup is about 158 g/i }).getByRole('button', { name: '1½' }).click();
  await expect(page.getByText('Likely 110 to 210 g.')).toHaveCount(0);
  await expect(totals).toContainText('508 kcal');
  const skin = page.getByRole('group', { name: 'Did you eat the skin?' });
  await skin.getByRole('button', { name: 'No' }).click();
  await expect(totals).toContainText('478 kcal');
  await skin.getByRole('button', { name: 'Yes' }).click();
  await expect(totals).toContainText('508 kcal');
  await skin.getByRole('button', { name: 'No' }).click();
  for (const width of [360, 320]) {
    await page.setViewportSize({ width, height: 804 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    expect(await page.locator('.sn-servings .k-chip:visible').evaluateAll(chips => Math.min(...chips.map(chip => chip.getBoundingClientRect().height)))).toBeGreaterThanOrEqual(44);
  }
  await page.setViewportSize({ width: 360, height: 804 });
  await page.locator('.sn-question').scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath('breakdown.png') });
  await page.locator('.sn-items').evaluate(list => list.scrollIntoView({ block: 'start' }));
  await page.screenshot({ path: testInfo.outputPath('servings.png') });
  await page.getByRole('button', { name: /^Save to (breakfast|lunch|dinner|snack)$/ }).click();
  await expect.poll(() => saved?.items?.map(item => [item.fdc_id, item.est_weight_g, item.weight_corrected ?? false])).toEqual([[169757, 237, true], [900000036, 100, false]]);
});

test('shows food names before their numbers, keeps corrections, and searches foods offline', async ({ page }) => {
  let release, saved, online = true; const numbers = new Promise(resolve => { release = resolve; });
  const none = { kcal: null, protein_g: null, carbs_g: null, fat_g: null }, per_100g = { kcal: 60, protein_g: 1, carbs_g: 13, fat_g: 0 };
  await page.addInitScript(() => localStorage.setItem('physiquequest-auth', JSON.stringify({ id: 'review', token: 'test' })));
  await page.route('**/api/**', async route => {
    const request = route.request(), url = new URL(request.url()), path = url.pathname;
    let json = {};
    if (path.includes('/auth/session/')) json = { access_token: 'test', expires_in: 3600, user: { id: 'review', name: 'Test', email: 'test@example.test', emailVerified: true } };
    else if (path.endsWith('/profile')) json = { name: 'Test', goal: 'General fitness', equipment: [], days: [] };
    else if (path.endsWith('/nutrition') && !path.includes('/scan')) json = { meals: [], water: [] };
    else if (path.endsWith('/activity/state')) json = { state: {}, dailyMissions: [] };
    else if (path.endsWith('/workouts')) json = [];
    else if (path.endsWith('/nutrition/scan/nutrition')) { expect(request.postDataJSON().items).toEqual([{ evidence_ref: 'ev' }]); await numbers; json = { matches: [{ found: true, fdc_id: 5, description: 'Dragon fruit', kcal: 120, protein_g: 2, carbs_g: 26, fat_g: 0, per_100g }], degraded: false }; }
    else if (path.endsWith('/nutrition/scan/names')) { json = { request_id: '1', degraded: false, unmatched: ['dragon fruit'], totals: none, pending: [0], items: [{ food_name: 'dragon fruit', est_weight_g: 200, confidence: .9, found: false, evidence_ref: 'ev', ...none }] }; }
    else if (path.endsWith('/nutrition/foods/search') && !online) return route.abort();
    else if (path.endsWith('/nutrition/meals/from-scan')) { saved = request.postDataJSON(); json = { meals: [], water: [] }; }
    await route.fulfill({ json, headers: { 'access-control-allow-origin': '*' } });
  });
  await page.goto('/scan');
  await page.getByRole('button', { name: 'Gallery' }).click();
  await page.getByLabel('Upload a meal photo').setInputFiles({ name: 'meal.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aP8AAAAASUVORK5CYII=', 'base64') });
  await page.getByRole('button', { name: 'Analyse', exact: true }).click();
  await expect(page.getByText('Looking up nutrition…')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Adding numbers…' })).toBeDisabled();
  await page.locator('.sn-food-row').click();
  await page.getByLabel('Estimated weight for dragon fruit in grams').fill('100');
  release();
  await expect(page.locator('.sn-totals [data-macro=kcal]')).toContainText('60 kcal');
  await expect(page.getByLabel('Estimated weight for dragon fruit in grams')).toHaveValue('100');
  online = false;
  await page.getByRole('button', { name: 'Add missing food' }).click();
  await page.getByLabel('Food name').fill('tinola');
  await page.getByRole('button', { name: /Chicken Tinola/ }).click();
  await expect(page.getByText('Selected: Chicken tinola')).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('button', { name: /^Save to (breakfast|lunch|dinner|snack)$/ }).click();
  await expect.poll(() => saved?.items?.map(item => [item.fdc_id, item.est_weight_g])).toEqual([[5, 100]]);
});

test('Add food shows every match, searches the web only when asked, and keeps learned foods offline', async ({ page }, info) => {
  const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, searches = [], reports = [];
  const kare = { id: 100000000001, name: 'Kare-kare', words: ['kare'], label: 'Web estimate', per_100g: { kcal: 160, protein_g: 10, carbs_g: 8, fat_g: 10, fiber_g: null } };
  let web = 0, online = true, slow;
  await page.addInitScript(() => localStorage.setItem('physiquequest-auth', JSON.stringify({ id: 'review', token: 'test' })));
  await page.route('**/api/**', async route => {
    const request = route.request(), url = new URL(request.url()), path = url.pathname;
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    let json = {};
    if (path.includes('/auth/session/')) json = { access_token: 'test', expires_in: 3600, user: { id: 'review', name: 'Test', email: 'test@example.test', emailVerified: true } };
    else if (path.endsWith('/profile')) json = { name: 'Test', goal: 'General fitness', equipment: [], days: [] };
    else if (path.endsWith('/activity/state')) json = { state: {}, dailyMissions: [] };
    else if (path.endsWith('/workouts')) json = [];
    else if (path.endsWith('/foods/learned')) json = { at: new Date().toISOString(), gone: [], foods: [kare] };
    else if (path.endsWith('/foods/web')) { web++; json = { food: { request_id: 'w', fdc_id: 100000000002, source: 'PhysiqueQuest', description: 'Dinuguan', data_type: 'Web estimate', per_100g: { kcal: 160, protein_g: 12, carbs_g: 3, fat_g: 11, fiber_g: 0.2 } } }; }
    else if (path.endsWith('/report')) reports.push(path);
    else if (path.endsWith('/foods/100000000002')) json = { request_id: 'd', fdc_id: 100000000002, source: 'PhysiqueQuest', description: 'Dinuguan', data_type: 'Web estimate', per_100g: { kcal: 160, protein_g: 12, carbs_g: 3, fat_g: 11, fiber_g: 0.2 } };
    else if (path.endsWith('/foods/search')) {
      if (!online) return route.abort();
      const q = url.searchParams.get('q'), number = Number(url.searchParams.get('page') ?? 1); searches.push([q, number]);
      if (q === 'slow') await new Promise(resolve => { slow = resolve; });
      json = q === 'cake' ? { candidates: Array.from({ length: 10 }, (_, i) => ({ fdc_id: number * 100 + i, source: 'USDA', description: `Cake number ${number * 100 + i}`, data_type: 'Branded' })), more: number < 2 } : { candidates: q === 'slow' ? [{ fdc_id: 7, source: 'USDA', description: 'Slow old food', data_type: 'Branded' }] : [], more: false };
    } else if (path.endsWith('/nutrition')) json = { meals: [], water: [] };
    await route.fulfill({ json, headers });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/scan');
  await page.getByRole('button', { name: 'Add food to Lunch' }).click();
  const input = page.getByRole('textbox', { name: 'Search food' }), rows = page.locator('[aria-label="Search results"] .k-row');
  await input.fill('cake');
  await expect(rows).toHaveCount(8);
  await page.getByRole('button', { name: 'Show more' }).click();
  await expect(rows).toHaveCount(16);
  await page.getByRole('button', { name: 'Show more' }).click();
  await expect(rows).toHaveCount(20);
  await expect(page.getByRole('button', { name: 'Show more' })).toHaveCount(0);
  expect(searches).toEqual([['cake', 1], ['cake', 2]]);
  // An answer for something typed before must not appear under what is typed now.
  await input.fill('slow'); await expect.poll(() => Boolean(slow)).toBe(true);
  await input.fill('dinuguan'); slow();
  await expect(page.getByText('No foods found')).toBeVisible();
  await expect(page.getByText('Slow Old Food')).toHaveCount(0);
  expect(web).toBe(0);
  await page.screenshot({ path: info.outputPath('web-search.png') });
  await page.getByRole('button', { name: /Search the web for/ }).click();
  // A found food opens its own step, with Save ready.
  await expect(page.getByRole('heading', { name: 'Dinuguan' })).toBeVisible();
  await expect(page.locator('.sn-picked')).toContainText('240 kcal');
  await expect(page.getByRole('button', { name: /^Save to / })).toBeEnabled();
  await expect(page.getByRole('button', { name: /Search the web for/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Wrong numbers?' }).click();
  await expect(page.getByText('Thank you. We will check this food.')).toBeVisible();
  expect(reports).toHaveLength(1);
  expect(web).toBe(1);
  online = false;
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(rows.first()).toContainText('Dinuguan');
  await input.fill('kare');
  await rows.first().click();
  await expect(page.locator('.sn-picked')).toContainText('240 kcal');
  for (const width of [390, 320]) { await page.setViewportSize({ width, height: 844 }); expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true); }
});

test('the camera shows where the photo goes before sending it, with the description on the same step', async ({ page }) => {
  const sent = [];
  await page.addInitScript(() => {
    localStorage.setItem('physiquequest-auth', JSON.stringify({ id: 'review', token: 'test' }));
    navigator.mediaDevices.getUserMedia = async () => { const canvas = document.createElement('canvas'); canvas.width = 640; canvas.height = 480; const draw = () => { canvas.getContext('2d').fillRect(0, 0, 640, 480); requestAnimationFrame(draw); }; draw(); return canvas.captureStream(15); };
  });
  await page.route('**/api/**', async route => {
    const request = route.request(), path = new URL(request.url()).pathname;
    let json = {};
    if (path.includes('/auth/session/')) json = { access_token: 'test', expires_in: 3600, user: { id: 'review', name: 'Test', email: 'test@example.test', emailVerified: true } };
    else if (path.endsWith('/profile')) json = { name: 'Test', goal: 'General fitness', equipment: [], days: [] };
    else if (path.endsWith('/nutrition')) json = { meals: [], water: [] };
    else if (path.includes('/nutrition/scan')) { sent.push(request.postData()); json = { request_id: '1', degraded: false, unmatched: [], totals: { kcal: null }, items: [] }; }
    await route.fulfill({ json, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
  });
  await page.goto('/scan');
  await page.getByRole('button', { name: 'Photo', exact: true }).click();
  const camera = page.getByRole('dialog', { name: 'Food scanner' });
  await camera.getByRole('button', { name: 'Capture photo' }).click();
  await expect(camera.getByText('Your photo will be sent to our AI service to identify the food.')).toBeInViewport();
  await camera.getByLabel('Food description (optional)').fill('1 cup rice');
  expect(sent).toHaveLength(0);
  await camera.getByRole('button', { name: 'Analyse meal' }).click();
  await expect(page.getByRole('heading', { name: 'Review your meal' })).toBeVisible();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0]).toContain('1 cup rice');
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  // Retake goes straight back to the camera.
  await page.getByRole('button', { name: 'Retake' }).click();
  await expect(camera).toBeVisible();
});

/** A scan on its review page, with a badge that the server can start reporting as earned. */
async function reviewWithBadge(page) {
  const state = { earned: false, saves: [], failures: 0 };
  await page.addInitScript(() => localStorage.setItem('physiquequest-auth', JSON.stringify({ id: 'review', token: 'test' })));
  await page.route('**/api/**', async route => {
    const request = route.request(), path = new URL(request.url()).pathname;
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    let json = {};
    if (path.includes('/auth/session/')) json = { access_token: 'test', expires_in: 3600, user: { id: 'review', name: 'Test', email: 'test@example.test', emailVerified: true } };
    else if (path.endsWith('/profile')) json = { name: 'Test', goal: 'General fitness', equipment: [], days: [] };
    else if (path.endsWith('/nutrition')) json = { meals: [], water: [] };
    else if (path.endsWith('/activity/state')) json = { state: { timezone: 'UTC', activityDates: [] }, dailyMissions: [], badges: [{ id: 'first-pr', title: 'First PR', icon: 'trophy', earned: state.earned, description: 'Record a personal best.' }] };
    else if (path.endsWith('/workouts/summary')) json = { trainingDates: [], personalRecords: [] };
    else if (path.endsWith('/workouts')) json = [];
    else if (path.endsWith('/nutrition/scan/names')) return route.fulfill({ status: 404, headers, json: { message: 'Not found' } });
    else if (path.endsWith('/nutrition/scan')) json = { request_id: '1', degraded: false, unmatched: [], totals: { kcal: 100 }, items: [{ food_name: 'rice', est_weight_g: 100, confidence: .9, found: true, fdc_id: 1, description: 'Rice', kcal: 100, protein_g: 2, carbs_g: 20, fat_g: 0, per_100g: { kcal: 100, protein_g: 2, carbs_g: 20, fat_g: 0 } }] };
    else if (path.endsWith('/nutrition/meals/from-scan') && request.method() === 'POST') {
      state.saves.push(request.postDataJSON().idempotency_key);
      if (state.failures-- > 0) return route.fulfill({ status: 500, headers, json: { message: 'Internal server error' } });
      state.earned = true; json = { meals: [], water: [] };
    }
    await route.fulfill({ json, headers });
  });
  await page.goto('/scan');
  await expect.poll(() => page.evaluate(() => Object.keys(localStorage).some(key => key.startsWith('pq-badge-celebrations:')))).toBe(true);
  await page.getByRole('button', { name: 'Gallery' }).click();
  await page.getByLabel('Upload a meal photo').setInputFiles({ name: 'meal.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aP8AAAAASUVORK5CYII=', 'base64') });
  await page.getByRole('button', { name: 'Analyse', exact: true }).click();
  await expect(page.getByRole('button', { name: /^Save to (breakfast|lunch|dinner|snack)$/ })).toBeEnabled();
  return state;
}

test('a failed scan save says so once, Try again reuses its key, and the meal that earns a badge shows it', async ({ page }) => {
  const state = await reviewWithBadge(page);
  state.failures = 1;
  const badge = page.getByRole('dialog', { name: 'Personal record' });
  await page.getByRole('button', { name: /^Save to (breakfast|lunch|dinner|snack)$/ }).click();
  await expect(page.locator('.k-dock [role=alert]')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Meal save recovery' })).toHaveCount(0);
  await expect(badge).toHaveCount(0);
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('status').filter({ hasText: /^Saved to / })).toHaveCount(1);
  await expect(badge).toBeVisible();
  expect(state.saves).toHaveLength(2);
  expect(state.saves[1]).toBe(state.saves[0]);
  await expect(page.getByRole('region', { name: 'Meal save recovery' })).toHaveCount(0);
});

test('a badge that arrives during a review waits for the review to close', async ({ page }) => {
  const state = await reviewWithBadge(page);
  state.earned = true;
  await page.evaluate(() => {
    const scope = Object.keys(localStorage).find(key => key.startsWith('pq-badge-celebrations:')).slice('pq-badge-celebrations:'.length);
    window.dispatchEvent(new StorageEvent('storage', { key: 'physiquequest-data-change-v1', newValue: JSON.stringify({ scope, resources: ['activity'] }) }));
  });
  await expect.poll(() => page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith('pq-badge-celebrations:')).some(key => JSON.parse(localStorage.getItem(key)).pending.includes('personal-record')))).toBe(true);
  const badge = page.getByRole('dialog', { name: 'Personal record' });
  await expect(badge).toHaveCount(0);
  await page.getByRole('button', { name: 'Back to Nutrition' }).click();
  await expect(badge).toBeVisible();
});

test('losing the connection keeps the review and its corrections', async ({ page, context }) => {
  const state = await reviewWithBadge(page);
  await page.locator('.sn-food-row').click();
  const weight = page.getByLabel('Estimated weight for rice in grams');
  await weight.fill('150');
  await context.setOffline(true);
  await page.waitForTimeout(1500);
  await expect(weight).toHaveValue('150');
  await context.setOffline(false);
  await expect(weight).toHaveValue('150');
  await page.getByRole('button', { name: /^Save to / }).click();
  await expect.poll(() => state.saves.length).toBe(1);
});
