import { test, expect } from '@playwright/test';

const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const plan = { goal: 'Build muscle', duration: '45 min', weekLabel: 'Your weekly plan', libraryReady: true, sets: '3 × 10', days: days.map((name, index) => ({ name, index, isWorkoutDay: true, title: 'Saved workout', equipmentLabel: 'Dumbbells', exercises: [{ exerciseId: 'row', name: 'Dumbbell row', tracking: 'Manual', prescription: '3 × 10' }] })) };
const resources = {
  profile: { name: 'Toji Fushiguro', email: 'member@example.test', goal: 'Build muscle', duration: '45 min', equipment: ['Dumbbells'] },
  settings: { values: {} }, nutrition: { meals: [], water: [] }, notifications: { items: [], reminder: null },
  activity: { state: { level: 2, currentExp: 10, nextLevelExp: 100, dayStreak: 1, earnedPoints: 0 }, dailyMissions: [], badges: [] },
  'workout-summary': { trainingDates: [], personalRecords: [] }, workouts: [], 'saved-programs': { items: [] }, 'personal-exercises': { items: [] }, 'active-workout': null,
  'progress:weight': [], 'progress:chest': [], 'progress:waist': [], 'progress:arms': [], 'progress:benchPress': [],
};

test('Home loads with one data request, reopens from the phone, and tabs add no repeats', async ({ page }) => {
  await page.addInitScript(() => {
    sessionStorage.setItem('pq-whats-new-shown', '1');
    localStorage.setItem('physiquequest-auth', JSON.stringify({ id: 'cached-user', token: 'test-session' }));
  });
  const calls = [];
  let hold, release;
  await page.route('**/api/**', async route => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace(/^.*?\/api/, '');
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (path.startsWith('/auth/session/')) return route.fulfill({ json: { user: { id: 'cached-user', name: 'Toji', email: 'member@example.test', emailVerified: true }, access_token: 'test-session', expires_in: 3600 }, headers });
    calls.push(path === '/home' && url.searchParams.has('version') ? '/home?version' : path);
    await hold;
    let json = {};
    if (path === '/home') json = url.searchParams.get('version') === 'v1' ? { version: 'v1', unchanged: true } : { version: 'v1', resources };
    else if (path === '/coach/plan') json = plan;
    return route.fulfill({ json, headers });
  });
  // Public or separately owned requests outside GET /home: the weekly plan, the exercise catalog and badge rankings.
  const separate = path => path === '/coach/plan' || path.includes('/exercises') || path === '/leaderboard' || path === '/config';
  // BadgeCelebrations and Quests force an activity check of their own; the same route answers those "unchanged".
  const account = () => calls.filter(path => !separate(path) && path !== '/home?version');
  const checks = () => calls.filter(path => path === '/home?version').length;

  await page.goto('/home');
  await expect(page.getByRole('heading', { name: 'Saved workout' })).toBeVisible();
  await page.waitForTimeout(1500);
  expect(account()).toEqual(['/home']);
  expect(checks()).toBeLessThanOrEqual(1);

  hold = new Promise(resolve => { release = resolve; });
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Today', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Saved workout' })).toBeVisible();
  release();
  await page.waitForTimeout(1500);
  // The reopen sends the saved version: no full load and no single request.
  expect(account()).toEqual(['/home']);

  const before = calls.length;
  const nav = page.getByRole('navigation', { name: 'Main navigation' });
  for (const [tab, url] of [['Coach', 'coach'], ['Scan food and nutrition', 'scan'], ['Quests', 'quests'], ['Profile, account and settings', 'me'], ['Home', 'home']]) {
    await nav.getByRole('button', { name: tab, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/${url}$`));
    await page.waitForTimeout(600);
  }
  // Rankings change through other people, so Quests keeps loading them itself, and asks the server for activity once when it opens.
  const moved = calls.slice(before).filter(path => path !== '/leaderboard');
  // Coach shows the exercises' pictures: public catalog reads, each asked for once.
  const pictures = moved.filter(path => path.includes('/exercises/'));
  expect(new Set(pictures).size).toBe(pictures.length);
  expect(moved.filter(path => path !== '/home?version' && !pictures.includes(path))).toEqual(['/activity/state']);
  expect(moved.filter(path => path === '/home?version').length).toBeLessThanOrEqual(1);
});
