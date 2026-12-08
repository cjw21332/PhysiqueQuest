import { test, expect } from '@playwright/test';

// Covers the improvements from docs/Bitalyze-Overlap-Improvement-Plan.md (#2, #3, #4, #6) with a mocked API.
const local = offset => { const d = new Date(); d.setDate(d.getDate() - offset); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const meal = (id, name, date, calories, protein) => ({ id, name, meal: 'Lunch', date, calories, protein, carbs: 10, fat: 5, detail: '', source: 'Manual', time: '12:00' });

async function mockApi(page, { plan = { goal: 'Maintenance', calories: 2000, protein: 30, carbs: 45, fat: 25 }, recommend } = {}) {
  const meals = [meal('a', 'Chicken adobo', local(0), 1200, 60), meal('b', 'Chicken adobo', local(1), 1000, 50), meal('c', 'Pandesal', local(2), 800, 40), meal('d', 'Old food', local(40), 500, 10)];
  await page.addInitScript(() => sessionStorage.setItem('pq-whats-new-shown', '1'));
  await page.route('**/api/**', async route => {
    const path = new URL(route.request().url()).pathname;
    let json = {};
    if (path.endsWith('/auth/session/refresh')) json = { access_token: 'test', expires_in: 3600, user: { id: 'overlap-user', name: 'Test', email: 'test@example.test', emailVerified: true } };
    else if (path.endsWith('/profile')) json = { name: 'Test', goal: 'General fitness', age: '30', height: '170', heightUnit: 'cm', weight: '70', weightUnit: 'kg', gender: 'Male', activity: 'Moderate', equipment: [], days: [] };
    else if (path.endsWith('/nutrition/plan/recommend')) json = recommend;
    else if (path.endsWith('/nutrition')) json = { meals, water: [{ date: local(0), glasses: 8 }, { date: local(1), glasses: 3 }], dietaryPlan: plan };
    else if (path.endsWith('/workouts/summary')) json = { trainingDates: [local(0), local(2), local(9)], personalRecords: [] };
    else if (path.endsWith('/activity/state')) json = { state: {}, dailyMissions: [] };
    else if (path.endsWith('/notifications')) json = { items: [] };
    else if (path.endsWith('/workouts')) json = [];
    else if (path.endsWith('/coach/plan')) json = { days: [] };
    await route.fulfill({ json });
  });
}

test('home shows a 7-day summary built from logged data', async ({ page }, info) => {
  await mockApi(page);
  await page.goto('/home');
  const week = page.getByRole('region', { name: 'This week' });
  await expect(week).toBeVisible();
  // 3 logged days in the window: (1200 + 1000 + 800) / 3 = 1000 kcal, (60 + 50 + 40) / 3 = 50 g protein.
  const values = week.locator('dd');
  await expect(values.nth(0)).toHaveText('1,000 / 2,000');
  await expect(values.nth(1)).toHaveText('50 g / 150 g');
  await expect(values.nth(2)).toHaveText('2 / 7'); // today and 2 days ago; 9 days ago is outside the window
  await expect(values.nth(3)).toHaveText('1 day (8+ glasses)');
  for (const value of await values.all()) expect((await value.boundingBox()).width).toBeGreaterThan(80);
  await week.scrollIntoViewIfNeeded();
  await week.screenshot({ path: info.outputPath('weekly-card.png') });
  await expect(week.getByText(/Protein averaged 50 g of your 150 g target/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('add food suggests foods from the account diary, most frequent first', async ({ page }) => {
  await mockApi(page);
  await page.goto('/scan/add-food');
  const recents = page.getByRole('region', { name: 'Recent and frequent foods' });
  await expect(recents.getByRole('button').first()).toHaveText('Chicken adobo');
  await expect(recents.getByRole('button', { name: 'Pandesal' })).toBeVisible();
  await expect(recents.getByRole('button', { name: 'Old food' })).toHaveCount(0);
});

test('photo source offers a nutrition label scan', async ({ page }) => {
  await mockApi(page);
  await page.goto('/scan');
  await page.getByRole('button', { name: /Snap your plate, scan a label/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Add food' });
  await dialog.getByRole('button', { name: /Scan a nutrition label/ }).click();
  const camera = page.getByRole('dialog', { name: 'Label Scanner' });
  await expect(camera).toBeVisible();
  await expect(camera.getByText('Capture the Nutrition Facts')).toBeVisible();
  await expect(camera.getByText('Place the Nutrition Facts inside the frame')).toBeVisible();
  await expect(camera.getByText(/your meal/i)).toHaveCount(0);
});

test('a formula estimate is labelled when AI recommendations are unavailable', async ({ page }) => {
  await mockApi(page, { plan: null, recommend: { goal: 'Maintenance', calories: 2510, protein: 30, carbs: 45, fat: 25, source: 'formula' } });
  await page.goto('/scan/plan');
  await page.getByRole('button', { name: /Reset to AI recommendation/ }).click();
  await expect(page.getByText(/formula estimate \(Mifflin-St Jeor\)/)).toBeVisible();
});
