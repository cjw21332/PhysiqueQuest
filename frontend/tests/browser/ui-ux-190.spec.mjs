import { test, expect } from '@playwright/test';

// 1.9.0 UI/UX plan (docs/UI-UX-Improvement-Plan.md): setup pickers, goals context, Quests navigation and honest leaderboard states.
const profile = { name: 'Test', goal: 'Weight loss', targetWeight: '75', targetDate: '2099-01-01', age: '30', height: '170', heightUnit: 'cm', weight: '80', weightUnit: 'kg', gender: 'Male', activity: 'Moderate', equipment: ['Full gym'], days: ['Monday', 'Wednesday', 'Friday'], duration: '60 min', split: '' };
const mission = (key, title, target, progress, points) => ({ key, title, target, progress, points, complete: progress >= target });

async function mockApi(page, { leaderboard, coachPlan } = {}) {
  await page.addInitScript(() => sessionStorage.setItem('pq-whats-new-shown', '1'));
  await page.route('**/api/**', async route => {
    const path = new URL(route.request().url()).pathname;
    let json = {};
    if (path.endsWith('/auth/session/refresh')) json = { access_token: 'test', expires_in: 3600, user: { id: 'ux-user', name: 'Test', email: 'test@example.test', emailVerified: true } };
    else if (path.endsWith('/profile')) json = profile;
    else if (path.endsWith('/activity/state')) json = { state: { timezone: 'UTC', questProgress: { workout: 0, meals: 0, water: 0 }, level: 3, currentExp: 30, nextLevelExp: 100, dayStreak: 0, earnedPoints: 0, activityDates: [], accountCreatedAt: '2026-01-01T00:00:00Z' }, dailyMissions: [mission('workout', 'Log 1 Working Set', 1, 0, 100), mission('meals', 'Log 3 Meals', 3, 0, 60), mission('water', 'Drink 8 Glasses of Water', 8, 8, 40)], weeklyChallenges: [], personalQuests: [], badges: [] };
    else if (path.endsWith('/leaderboard')) json = leaderboard ?? { period: 'week', entries: [], self: null, context: null };
    else if (path.endsWith('/settings')) json = { showLeaderboard: true };
    else if (path.endsWith('/nutrition')) json = { meals: [], water: [] };
    else if (path.endsWith('/notifications')) json = { items: [] };
    else if (path.endsWith('/workouts/active')) json = null;
    else if (path.endsWith('/workouts')) json = [];
    else if (path.endsWith('/coach/plan')) json = coachPlan ?? { days: [] };
    await route.fulfill({ json });
  });
}

test('training preference explains equipment, duration, days and previews splits on your week', async ({ page }) => {
  await mockApi(page);
  await page.goto('/me/training');
  await expect(page.getByRole('button', { name: /^Full Gym/ })).toBeHidden();
  await page.locator('summary').filter({ hasText: 'Equipment available' }).click();
  await expect(page.getByRole('button', { name: /^Dumbbell/ })).toContainText('Included in Full Gym');
  await page.getByRole('button', { name: /^Dumbbell/ }).click();
  await expect(page.getByRole('button', { name: /^Full Gym/ })).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByRole('button', { name: /^Dumbbell/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('About 8 exercises per workout.')).toBeVisible();
  await page.getByRole('button', { name: '20 min', exact: true }).click();
  await expect(page.getByText('About 3 exercises per workout.')).toBeVisible();
  await page.getByRole('button', { name: '60+ min', exact: true }).click();
  await expect(page.getByText('About 10 exercises per workout.')).toBeVisible();
  await page.getByRole('group', { name: 'Rest between sets' }).getByRole('button', { name: '2 min', exact: true }).click();
  await expect(page.getByText('At least 2 min between sets and 3 min before the next exercise.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Monday', exact: true })).toHaveText('Mo');
  await expect(page.getByRole('group', { name: 'Training split' }).getByText(/^Monday .+, Tuesday rest, Wednesday .+, Thursday rest, Friday /).first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('goals show where you stand, the implied pace and no commitment question', async ({ page }) => {
  await mockApi(page);
  await page.goto('/me/goals');
  await expect(page.getByText('How serious are you?')).toHaveCount(0);
  const summary = page.locator('.f-pace');
  await expect(summary).toContainText('80 kg');
  await expect(summary).toContainText('5 kg');
  await expect(summary).toContainText(/per week to reach it by this date/);
  await expect(page.getByText(/Estimated daily target: about/)).toContainText('kcal');
});

test('quests label points and open where a mission is done', async ({ page }) => {
  await mockApi(page);
  await page.goto('/quests');
  await expect(page.getByText('60 pts', { exact: true }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: /Drink 8 glasses/ })).toHaveCount(0); // finished missions stay plain rows
  await page.getByRole('button', { name: /Log 3 meals.*Opens Scan/ }).click();
  await expect(page).toHaveURL(/\/scan$/);
});

test('leaderboard says nobody has points yet instead of ranking a week of zeros', async ({ page }) => {
  const entry = (id, name, isCurrentUser = false) => ({ userId: id, name, points: 0, rank: 1, movement: 1, isCurrentUser });
  const entries = [entry('a', 'Alpha'), entry('ux-user', 'Test', true), entry('c', 'Gamma')].map((item, index) => ({ ...item, rank: index + 1 }));
  await mockApi(page, { leaderboard: { period: 'week', entries, self: entries[1], context: { previousName: 'Alpha', pointsBehind: 0 } } });
  await page.goto('/quests/leaderboard');
  await expect(page.getByRole('heading', { name: 'Nobody has points yet' })).toBeVisible();
  await expect(page.getByText(/to pass/)).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Your standing' })).toContainText('Not ranked yet');
  await expect(page.locator('.qx-rank-row')).toHaveCount(0); // no points, no places
  await expect(page.locator('.qx-podium')).toHaveCount(0);
  await expect(page.locator('.qx-move')).toHaveCount(0); // movement means nothing until someone scores
});

test('missed training days fold into today as a compound catch-up without changing the program', async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 9, 9, 0)); // a Wednesday: Monday and Tuesday are in the past
  const ex = (exerciseId, name, targetMuscle, prescription = '4 × 8-10') => ({ exerciseId, name, group: targetMuscle, targetMuscle, equipment: 'Barbell', tracking: 'Manual', prescription });
  const day = (index, name, title, exercises) => ({ index, name, label: name.slice(0, 3), title, focus: null, isWorkoutDay: exercises.length > 0, exercises });
  const days = [
    day(0, 'Monday', 'Push', [ex('bench', 'Barbell Bench Press', 'Pectorals'), ex('fly', 'Cable Fly', 'Pectorals', '3 × 12')]),
    day(1, 'Tuesday', 'Pull', [ex('row', 'Barbell Row', 'Lats'), ex('curl', 'Barbell Curl', 'Biceps', '3 × 12')]),
    day(2, 'Wednesday', 'Legs', [ex('squat', 'Barbell Back Squat', 'Quads', '5 × 5'), ex('legext', 'Leg Extension', 'Quads', '3 × 12')]),
    day(3, 'Thursday', 'Upper', [ex('bench', 'Barbell Bench Press', 'Pectorals')]),
    day(4, 'Friday', 'Lower', [ex('squat', 'Barbell Back Squat', 'Quads')]),
    day(5, 'Saturday', 'Rest', []), day(6, 'Sunday', 'Rest', []),
  ];
  await mockApi(page, { coachPlan: { programVersion: 'v1', goal: 'Build muscle', weekLabel: 'Week 1', sessionCount: 5, duration: '60 min', libraryReady: true, sets: '3 × 10', days } });
  await page.goto('/coach');
  await page.getByRole('button', { name: 'Workout options, missed workout to catch up on' }).click();
  const card = page.getByRole('region', { name: 'Catch up on Push and Pull' });
  await expect(card).toBeVisible();
  await card.getByText(/\d lifts, \d+ sets/).click();
  await expect(card.getByRole('listitem')).toHaveText([/Barbell Back Squat.*Today.*3 × 5/, /Leg Extension.*Today/, /Barbell Row.*From Pull/, /Barbell Bench Press.*From Push.*2 ×/, /Cable Fly.*From Push/, /Barbell Curl.*From Pull/]);  // The regular Legs session is still there, unchanged.
  await expect(page.getByRole('heading', { name: 'Legs', level: 2 })).toBeVisible();
  await card.getByRole('button', { name: 'Start catch-up workout' }).click();
  await page.getByRole('dialog', { name: 'Choose how to train' }).getByRole('button', { name: /Log manually/ }).click();
  await expect(page).toHaveURL(/\/coach\/session$/);
  await page.getByRole('button', { name: 'Skip warm-up' }).click();
  await page.getByRole('button', { name: 'Exercise 1 of 6, show all' }).click();
  await expect(page.getByRole('dialog', { name: 'Exercises' }).getByRole('button', { name: 'View Barbell Row' })).toBeVisible();
});
