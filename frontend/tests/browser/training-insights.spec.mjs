import { test, expect } from '@playwright/test';
const day = offset => { const d = new Date(); d.setDate(d.getDate() + offset); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const training = range => {
  const starts = range === '7D' ? [-6, -5, -4, -3, -2, -1, 0].map(day) : [day(-29), day(0)];
  const buckets = starts.map((start, index) => index === starts.length - 1 ? { start, volumeKg: 1000, sets: 5, muscles: [{ muscle: 'Chest', volumeKg: 800, sets: 4 }, { muscle: 'Core', volumeKg: 200, sets: 1 }] } : { start, volumeKg: 0, sets: 0, muscles: [] });
  return { range, timezone: 'UTC', bucket: 'day', from: starts[0], to: day(0), totals: { volumeKg: 1000, sets: 5, sessions: 1 }, previous: { volumeKg: 800, sets: 6, sessions: 1 }, buckets,
    muscles: [{ muscle: 'Chest', volumeKg: 800, sets: 4, share: 80, estimated: false }, { muscle: 'Core', volumeKg: 200, sets: 1, share: 20, estimated: true }], map: [{ slug: 'chest', side: null, sets: 4, intensity: 4 }], balance: [['Push', 4, 80], ['Pull', 0, 0], ['Legs', 0, 0], ['Core', 1, 20]].map(([label, value, share]) => ({ label, value, share })) };
};

test('training insights load, switch range, chart one muscle and recover from an error', async ({ page }) => {
  let broken = true, strength = false; const asked = [];
  await page.addInitScript(() => sessionStorage.setItem('pq-whats-new-shown', '1'));
  await page.route('**/api/**', async route => {
    const url = new URL(route.request().url()), path = url.pathname;
    let json = {};
    if (path.includes('/analytics/')) {
      asked.push(url.searchParams.get('range'));
      if (broken) return route.fulfill({ status: 404, json: { message: 'Not found' } });
      json = path.endsWith('/training') ? training(url.searchParams.get('range')) : { exercises: strength ? [{ exerciseId: 'bench', name: 'Bench press', days: 3, bestOneRepMaxKg: 85, previousBestOneRepMaxKg: 80, points: [-9, -5, -1].map((offset, i) => ({ date: day(offset), topLoadKg: 70, estimatedOneRepMaxKg: 80 + i * 2.5, maxReps: 6, totalReps: 18 })) }] : [] };
    } else if (path.endsWith('/auth/session/refresh')) json = { access_token: 'test', expires_in: 3600, user: { id: 'insights-user', name: 'Test', email: 'test@example.test', emailVerified: true } };
    else if (path.endsWith('/profile')) json = { name: 'Test', equipment: [], days: [], goal: 'General fitness', gender: 'Female' };
    else if (path.endsWith('/coach/plan')) json = { days: [] };
    else if (path.endsWith('/workouts/summary')) json = { trainingDates: [], personalRecords: [] };
    else if (path.endsWith('/workouts') || path.includes('/progress')) json = [];
    else if (path.endsWith('/nutrition')) json = { meals: [], water: [] };
    else if (path.endsWith('/activity/state')) json = { state: {}, dailyMissions: [] };
    else if (path.endsWith('/notifications')) json = { items: [] };
    await route.fulfill({ json });
  });
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto('/progress');
  await page.getByRole('button', { name: 'Lifts', exact: true }).click();
  const volume = page.getByRole('region', { name: 'Training volume' });
  await expect(volume.getByRole('alert')).toContainText('Training volume could not load.');
  broken = false;
  await volume.getByRole('button', { name: 'Try again' }).click();
  await expect(volume.locator('.k-figure')).toHaveText('1k kg lifted');
  await expect(volume).toContainText('25% from the previous period');
  await volume.getByRole('button', { name: '7 days' }).click();
  await expect(volume.getByRole('button', { name: '7 days' })).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => asked.includes('7D')).toBe(true);
  await expect(volume.getByRole('img', { name: /Training volume per day: .*1,000 kg/ })).toBeVisible();

  const models = []; page.on('request', request => { if (request.url().endsWith('.glb')) models.push(request.url()); });
  await page.getByRole('button', { name: 'Muscles', exact: true }).click();
  const muscles = page.getByRole('region', { name: 'Muscles trained' });
  await expect(muscles.getByRole('img', { name: 'Muscles by sets: Chest 4, Core 1.' })).toBeVisible();
  await expect(muscles.locator('canvas[data-ready]')).toBeVisible();
  expect(models).toHaveLength(1);
  await muscles.getByRole('button', { name: /^Core/ }).click();
  await expect(muscles.getByRole('img', { name: /Core sets per day: .*1 of 5/ })).toBeVisible();
  const plot = muscles.locator('.ch-plot'), box = await plot.boundingBox();
  await plot.click({ position: { x: box.width - 6, y: 40 } });
  await expect(muscles.locator('.ch-tip')).toContainText('1 set');
  await expect(muscles.locator('.ch-tip')).toContainText('5 in total');
  await page.getByRole('button', { name: 'Records', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Estimated 1-rep max' })).toContainText('No weighted sets logged in this period.');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  // The chart library animates each new line to a made-up demo shape; the line must only ever show real points.
  strength = true;
  await page.getByRole('region', { name: 'Estimated 1-rep max' }).getByRole('button', { name: '90 days' }).click();
  await expect(page.locator('.ch-marks circle').first()).toBeAttached();
  expect(await page.locator('.ch-marks animate, .ch-spark animate').count()).toBe(0);

  // A phone with little memory gets the flat drawing with the same colours, and never downloads the model.
  models.length = 0;
  await page.addInitScript(() => Object.defineProperty(navigator, 'deviceMemory', { value: 2 }));
  await page.goto('/progress');
  await page.getByRole('button', { name: 'Muscles', exact: true }).click();
  await expect(muscles.locator('.ch-map path[fill="#0b5d42"]').first()).toBeAttached();
  await expect(muscles.locator('canvas')).toHaveCount(0);
  expect(models).toEqual([]);
});
