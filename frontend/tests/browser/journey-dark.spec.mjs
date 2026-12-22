import { test, expect } from '@playwright/test';
import { expectPalette, expectReferenceLayout } from './theme-layout-helpers.mjs';

// Computed value of a design token, so colours follow app/theme.css instead of hard-coded values.
const token = (page, name, property = 'color') => page.evaluate(([name, property]) => {
  const probe = document.body.appendChild(document.createElement('i'));
  probe.style[property] = `var(${name})`;
  const value = getComputedStyle(probe)[property];
  probe.remove();
  return value;
}, [name, property]);

async function expectHomeBack(page) {
  const back = page.getByRole('button', { name: 'Back to Home', exact: true });
  await expect(back).toBeVisible();
  const button = await back.boundingBox();
  const heading = await page.locator('.k-bar h2').boundingBox();
  expect(button.x + button.width).toBeLessThanOrEqual(heading.x);
  expect(button.width).toBeGreaterThanOrEqual(44);
}

async function fixtures(page) {
  await page.clock.setFixedTime(new Date('2026-10-19T08:00:00Z'));
  await page.addInitScript(() => { localStorage.setItem('physiquequest-auth', JSON.stringify({ id: 'visual', token: 'visual-test' })); sessionStorage.setItem('pq-whats-new-shown', '1'); });
  const profile = { name: 'Toji', email: 'toji@example.test', goal: 'Build muscle', weight: '59.5', weightUnit: 'kg', targetWeight: '74', targetDate: '2027-03-31', duration: '45 min', equipment: ['Dumbbells'], days: ['Monday', 'Wednesday', 'Friday', 'Saturday'], createdAt: '2026-10-05', photo: '' };
  const weights = Array.from({ length: 8 }, (_, i) => ({ _id: `weight-${i}`, metric: 'weight', unit: 'kg', value: Number((66.4 + i * .3).toFixed(1)), measuredAt: new Date(Date.UTC(2026, 7, 24 + i * 8)).toISOString() }));
  let measurements = [...weights];
  let items = [
    { id: 'safety', icon: 'shield', title: 'Emergency alert sent — Nov 14, 7:42 PM', subtitle: '', body: 'Maria Dela Cruz was notified. Review the flagged session.', time: 'now', unread: true, group: 'Earlier' },
    { id: 'missions', icon: 'target', title: '2 missions left', subtitle: '', body: 'Finish before midnight to keep your 12-day streak', time: '2h', unread: true, group: 'Today' },
    { id: 'report', icon: 'clipboard', title: 'Post-workout report ready', subtitle: '', body: 'Upper Body — Push · 88% form score', time: '5h', unread: true, group: 'Today' },
    { id: 'rank', icon: 'trend', title: 'You moved up to rank 14', subtitle: '', body: 'Weekly leaderboard · friends', time: '8h', unread: true, group: 'Today' },
    { id: 'streak', icon: 'minus-circle', title: 'Streak penalty applied', subtitle: '', body: '−50 points · 1 strike for a missed day', time: '2d', unread: false, group: 'Earlier' },
  ];
  let marks = 0;
  let saved;
  await page.route('**/api/**', async route => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname;
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    let json = {};
    if (path.endsWith('/profile/photo')) { profile.photo = req.method() === 'DELETE' ? '' : req.postDataJSON().photo; json = profile; }
    if (path.endsWith('/auth/session/migrate') || path.endsWith('/auth/session/refresh')) json = { access_token: 'visual-test', expires_in: 3600, user: { id: 'visual', name: 'Toji', email: 'toji@example.test', emailVerified: true } };
    if (path.endsWith('/profile')) { if (req.method() === 'PATCH') Object.assign(profile, req.postDataJSON()); json = profile; }
    if (path.endsWith('/workouts')) json = [];
    if (path.endsWith('/settings')) json = { values: {} };
    if (path.endsWith('/activity/state')) json = { state: { level: 7, dayStreak: 12, earnedPoints: 1840, currentExp: 600, nextLevelExp: 1000 }, dailyMissions: [
      { key: 'workout', title: 'Log 1 Working Set', progress: 0, target: 1, complete: false },
      { key: 'meals', title: 'Log 3 Meals', progress: 2, target: 3, complete: false },
      { key: 'water', title: 'Drink 8 Glasses of Water', progress: 5, target: 8, complete: false },
    ] };
    if (path.endsWith('/nutrition')) json = { meals: [{ id: 'meal', date: '2026-10-19', calories: 1400, protein: 96, carbs: 180, fat: 42 }], water: [{ date: '2026-10-19', glasses: 5 }] };
    if (path.endsWith('/coach/plan')) json = { duration: '45 min', days: Array.from({ length: 7 }, (_, i) => ({ index: i, isWorkoutDay: true, title: 'Upper Body — Push', exercises: Array.from({ length: 6 }, () => ({ name: 'Exercise', tracking: 'AI tracked' })) })) };
    if (path.endsWith('/progress')) {
      if (req.method() === 'POST') { saved = req.postDataJSON(); measurements.push({ ...saved, _id: 'new-weight' }); json = measurements.at(-1); }
      else json = url.searchParams.get('metric') === 'weight' ? measurements : [];
    }
    if (req.method() === 'DELETE' && /\/progress\/[^/]+$/.test(path)) {
      measurements = measurements.filter(item => item._id !== path.split('/').at(-1));
      json = { deleted: true };
    }
    if (path.endsWith('/notifications')) json = { items };
    if (path.endsWith('/notifications/read-all')) { marks++; items = items.map(item => ({ ...item, unread: false })); json = { items }; }
    if (/\/notifications\/[^/]+\/read$/.test(path)) { const id = path.split('/').at(-2); items = items.map(item => item.id === id ? { ...item, unread: false } : item); json = { items }; }
    return route.fulfill({ json, headers });
  });
  return { get marks() { return marks; }, get saved() { return saved; } };
}

test('badge collection groups real progress and returns to quests', async ({ page }, info) => {
  await fixtures(page);
  await page.route('**/api/activity/state**', route => route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: {
    state: { timezone: 'UTC', level: 2, currentExp: 20, nextLevelExp: 100, dayStreak: 3, earnedPoints: 0, activityDates: ['2026-10-01', '2026-10-02', '2026-10-03'], accountCreatedAt: '2026-10-01' }, dailyMissions: [],
    badges: [
      { id: 'streak-30', title: '30-day streak', icon: 'fire', earned: false, description: 'Record activity on 30 consecutive days.', progress: { current: 12, target: 30, unit: 'days' } },
      { id: 'first-pr', title: 'First PR', icon: 'trophy', earned: true, description: 'Record your first personal best.', progress: { current: 1, target: 1, unit: 'personal record' } },
      { id: 'perfect-form', title: 'Perfect form', icon: 'medal', earned: false, available: false, description: 'Form scoring is not available yet.' },
      { id: 'hydrated', title: 'Hydrated', icon: 'water', earned: false, progress: { current: 4, target: 8, unit: 'glasses in one day' } },
      { id: 'top-10', title: 'Top 10', icon: 'crown', earned: false, available: false, description: 'Leaderboard is unavailable right now.' },
    ],
  } }));
  await page.route('**/api/leaderboard?period=all', route => route.fulfill({ json: { period: 'all', entries: [], self: { rank: 42, points: 300 }, context: null } }));
  await page.route('**/api/workouts?**', route => route.fulfill({ json: [{ _id: 'w1', exerciseIds: [], status: 'completed', startedAt: '2026-10-19T06:00:00Z', endedAt: '2026-10-19T07:00:00Z', durationSeconds: 3600 }] }));
  await page.route('**/api/workouts/summary**', route => route.fulfill({ json: { trainingDates: ['2026-10-19'], personalRecords: [{ exerciseId: 'squat', name: 'Squat', loadKg: 100, date: '2026-10-19' }] } }));
  await page.route('**/api/nutrition**', route => route.fulfill({ json: { meals: [], water: [{ date: '2026-10-19', glasses: 8 }] } }));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/quests');
  await expect(page.getByText(/of \d+ earned/)).toBeVisible();
  const featured = page.locator('.qx-crest');
  await expect(featured).toHaveCount(8);
  await expect(featured.locator('strong')).toHaveText(['Oath Sworn', 'Self-Made', '3-day streak', 'First workout', 'New Personal Record', 'Seven Suns', 'First hydration goal', '1-day mission streak']);
  await expect(featured.filter({ hasText: '3-day streak' })).toContainText('Earned');
  await expect(featured.filter({ hasText: '1-day mission streak' })).toContainText('Locked');
  await expect(featured.filter({ hasText: 'Seven Suns' })).toBeDisabled();
  const firstWorkout = page.getByRole('button', { name: /First workout: earned, view achievement card/ });
  await expect(firstWorkout).toBeEnabled();
  await firstWorkout.click();
  await expect(page.getByRole('dialog', { name: 'First workout' })).toBeVisible();
  await page.getByRole('button', { name: 'Close achievement' }).click();
  await page.getByRole('button', { name: 'All badges', exact: true }).click();
  await expect(page).toHaveURL(/\/quests\/badges$/);
  await expect(page.getByRole('heading', { name: 'Badge vault' })).toBeVisible();
  const crests = page.locator('.qx-crest');
  const total = Number((await page.getByText(/of \d+ crests/).textContent()).match(/of (\d+) crests/)[1]);
  expect(total).toBeGreaterThanOrEqual(21);
  await expect(crests).toHaveCount(total);
  await expect(crests.locator('svg.badge-crest')).toHaveCount(total);
  await expect(page.locator('.qx-crest.is-locked').first()).toContainText(/Locked|Unavailable/);
  await expect(page.locator('.qx-crest.is-earned').filter({ hasText: /Locked|Unavailable/ })).toHaveCount(0);
  for (const tier of ['Common', 'Rare', 'Epic', 'Legendary']) await expect(crests.filter({ hasText: tier }).first()).toBeAttached();
  for (const name of ['Rhythm', 'The Forge', 'Fuel', 'Ascension']) await expect(page.getByRole('heading', { name, exact: true })).toBeAttached();
  const sheet = name => page.getByRole('dialog', { name, exact: true });
  const openCrest = async name => { await page.getByRole('button', { name: new RegExp(`^${name}, `) }).click(); await expect(sheet(name)).toBeVisible(); };
  const closeSheet = async name => { await sheet(name).getByRole('button', { name: 'Close', exact: true }).click(); await expect(sheet(name)).toHaveCount(0); };
  await openCrest('30-day streak');
  await expect(page.getByRole('progressbar', { name: '30-day streak progress' })).toHaveAttribute('aria-valuenow', '3');
  await closeSheet('30-day streak');
  await expect(page.getByRole('button', { name: /^Top 50 Overall, .*, earned$/ })).toBeVisible();
  await openCrest('Number 1 Overall');
  await expect(sheet('Number 1 Overall')).toContainText('Locked');
  await expect(sheet('Number 1 Overall')).toContainText('Current all-time rank: #42');
  await expect(sheet('Number 1 Overall').getByRole('button', { name: 'Share this crest' })).toHaveCount(0);
  await closeSheet('Number 1 Overall');
  await expect(page.getByRole('button', { name: /^100 estimated calories, .*, earned$/ })).toBeVisible();
  await openCrest('Early bird');
  await expect(sheet('Early bird')).toContainText('Workout timing is unavailable.');
  await closeSheet('Early bird');
  await openCrest('100kg Dominator');
  await expect(sheet('100kg Dominator')).toContainText('Earned');
  await sheet('100kg Dominator').getByRole('button', { name: 'Share this crest' }).click();
  await expect(sheet('100kg Dominator').getByRole('button', { name: 'Close achievement' })).toBeVisible();
  await page.getByRole('button', { name: 'Close achievement' }).click();
  for (const width of [320, 390, 844]) {
    await page.setViewportSize({ width, height: width === 844 ? 390 : 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: info.outputPath('badge-collection.png') });
  await page.getByRole('button', { name: 'Back to quests' }).click();
  await expect(page.getByRole('heading', { name: 'Quests', exact: true })).toBeVisible();
});

test('newly earned badges celebrate once and create a branded image', async ({ page }, info) => {
  await fixtures(page);
  let earned = false;
  await page.route('**/api/activity/state**', route => route.fulfill({ json: {
    state: { timezone: 'UTC', level: 1, currentExp: 0, nextLevelExp: 100, dayStreak: 0, earnedPoints: 0, activityDates: [] }, dailyMissions: [],
    badges: [{ id: 'first-pr', title: 'First PR', icon: 'trophy', earned, description: 'Record a personal best.' }],
  } }));
  await page.route('**/api/leaderboard?period=all', route => route.fulfill({ json: { period: 'all', entries: [], self: { rank: 42, points: 300 }, context: null } }));
  await page.route('**/api/workouts/summary**', route => route.fulfill({ json: { trainingDates: [], personalRecords: [] } }));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/quests');
  await expect.poll(() => page.evaluate(() => Object.keys(localStorage).some(key => key.startsWith('pq-badge-celebrations:')))).toBe(true);
  await expect(page.getByRole('dialog', { name: 'New Personal Record' })).toHaveCount(0);
  earned = true;
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('physiquequest:data-change', { detail: { resources: ['activity'] } })));
  const dialog = page.getByRole('dialog', { name: 'New Personal Record' });
  await expect(dialog).toBeVisible();
  await dialog.screenshot({ path: info.outputPath('badge-celebration.png') });
  await page.evaluate(() => {
    window.ReactNativeWebView = { postMessage: raw => { const message = JSON.parse(raw); window.badgeExportTest = { type: message.type, intent: message.intent, name: message.name, png: message.image.startsWith('data:image/png;base64,') }; window.dispatchEvent(new CustomEvent('physiquequest:badge-export', { detail: { requestId: message.requestId } })); } };
  });
  await dialog.getByRole('button', { name: 'Share this crest' }).click();
  await expect.poll(() => page.evaluate(() => window.badgeExportTest)).toEqual({ type: 'badge-export', intent: 'share', name: 'PhysiqueQuest-personal-record.png', png: true });
  await expect(page.getByRole('dialog', { name: 'Ready to share' })).toBeVisible();
  await page.getByRole('dialog', { name: 'Ready to share' }).getByRole('button', { name: 'Got it' }).click();
  await dialog.getByRole('button', { name: 'Save image' }).click();
  await expect(page.getByRole('dialog', { name: 'Image saved' })).toBeVisible();
  await page.getByRole('dialog', { name: 'Image saved' }).getByRole('button', { name: 'Got it' }).click();
  await page.evaluate(() => { delete window.ReactNativeWebView; });
  const download = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Save image' }).click();
  const downloaded = await download;
  expect(downloaded.suggestedFilename()).toBe('PhysiqueQuest-personal-record.png');
  await downloaded.saveAs(info.outputPath('achievement-card.png'));
  await page.getByRole('dialog', { name: 'Download started' }).getByRole('button', { name: 'Got it' }).click();
  await dialog.getByRole('button', { name: 'Continue' }).click();
  await expect(dialog).toHaveCount(0);
  await page.reload();
  await expect(dialog).toHaveCount(0);
});

test('profile photo can be selected, saved, and removed', async ({ page }) => {
  await fixtures(page);
  await page.goto('/me');
  await page.getByRole('button', { name: 'Change photo' }).click();
  const dialog = page.getByRole('dialog', { name: 'Profile picture' });
  await expect(dialog).toBeVisible();
  await dialog.locator('input[type=file]').first().setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aP8AAAAASUVORK5CYII=', 'base64') });
  await expect(dialog.getByAltText('Profile photo preview')).toBeVisible();
  await dialog.getByRole('button', { name: 'Save photo' }).click();
  await expect(dialog).not.toBeVisible();
  await expect(page.locator('.pf-avatar img')).toBeVisible();
  await page.goto('/home');
  const homePhoto = page.locator('.td-avatar img.user-photo');
  await expect(homePhoto).toBeVisible();
  await expect(homePhoto).toHaveCSS('object-fit', 'cover');
  expect(await homePhoto.evaluate(image => image.getBoundingClientRect().width)).toBe(40);
  await page.goto('/me');
  await page.getByRole('button', { name: 'Change photo' }).click();
  await dialog.getByRole('button', { name: 'Remove photo' }).click();
  await dialog.getByRole('button', { name: 'Save photo' }).click();
  await expect(page.locator('.pf-avatar img')).toHaveCount(0);
});

async function capture(page, info, name) {
  await page.evaluate(() => document.fonts.ready);
  await expectPalette(page);
  await page.screenshot({ path: info.outputPath(`${name}.png`), animations: 'disabled', style: 'nextjs-portal { visibility: hidden; }' });
}

test('account dark references preserve all editor navigation and save controls', async ({ page }, info) => {
  await fixtures(page);
  await page.goto('/me');
  await expect(page.getByRole('heading', { name: 'Account & settings' })).toBeVisible();
  await expect(page.locator('.account-dark-theme')).toHaveCSS('color-scheme', 'light');
  await expect(page.locator('.k-row strong').first()).toHaveCSS('color', await token(page, '--ink'));
  await capture(page, info, 'account-dark');
  for (const title of ['Personal data', 'Goals', 'Training preference', 'Health profile', 'Emergency contact']) {
    await page.locator('.k-row').filter({ has: page.locator('strong', { hasText: title }) }).click();
    await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
    await expect(page.getByRole('region', { name: `Edit ${title}` })).toHaveCSS('background-color', await token(page, '--bg', 'backgroundColor'));
    await expect(page.getByRole('button', { name: 'Save changes' })).toBeDisabled();
    const footer = await page.locator('.k-dock').boundingBox();
    expect(footer.y + footer.height).toBeLessThanOrEqual(page.viewportSize().height + 1);
    await capture(page, info, `edit-${title.replaceAll(' ', '-')}`);
    await page.getByRole('button', { name: 'Go back' }).click();
  }
  await page.getByRole('button', { name: 'Personal data', exact: true }).click();
  await page.getByRole('textbox', { name: 'Full name' }).fill('Updated name');
  await expect(page.getByRole('button', { name: 'Save changes' })).toBeEnabled();
  await page.getByRole('button', { name: 'Discard' }).click();
  await expect(page.locator('.pf-person b')).toHaveText('Toji');
  let saved;
  await page.route('**/api/profile', async route => {
    saved = route.request().postDataJSON();
    await route.fulfill({ json: saved, headers: { 'access-control-allow-origin': '*' } });
  });
  await page.getByRole('button', { name: 'Personal data', exact: true }).click();
  await page.getByRole('textbox', { name: 'Full name' }).fill('Saved name');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.locator('.pf-person b')).toHaveText('Saved name');
  expect(saved.name).toBe('Saved name');
  await page.setViewportSize({ width: 320, height: 700 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('ranker quest card names the live rival and the Fallen tag marks a penalised player', async ({ page }, info) => {
  await fixtures(page);
  const endsAt = new Date(Date.now() + 3 * 86_400_000).toISOString();
  await page.route('**/activity/state?*', route => route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: {
    state: { level: 7, dayStreak: 12, earnedPoints: 0, currentExp: 600, nextLevelExp: 1000 }, dailyMissions: [],
    rankerQuest: { current: { week: '2026-12-07', tier: 'take-throne', startRank: 2, startPoints: 900, targetRank: 1 }, live: { rank: 2, points: 700, onTrack: false, rivalName: 'Levi M.', rivalRank: 1, rivalPoints: 760 }, last: null, penalty: null, completions: 3, streak: 2, endsAt },
  } }));
  await page.route('**/api/leaderboard**', route => route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: {
    entries: [{ userId: 'a', rank: 1, name: 'Levi M.', points: 760, movement: 'same', isCurrentUser: false }, { userId: 'b', rank: 2, name: 'Toji', points: 700, movement: 'same', isCurrentUser: true }, { userId: 'c', rank: 3, name: 'Rico M.', points: 500, movement: 'same', isCurrentUser: false }, { userId: 'd', rank: 4, name: 'Angel P.', points: 300, movement: 'same', isCurrentUser: false, fallen: true }],
    self: { userId: 'b', rank: 2, points: 700, movement: 'same', isCurrentUser: true },
  } }));
  await page.goto('/quests');
  const card = page.getByRole('region', { name: 'Take the Throne' });
  await expect(card).toContainText(/\d+ days? left/); // the fixtures run on a fixed page clock
  await expect(card).toContainText('Levi M. (#1) is 60 pts ahead of you');
  await expect(card).toContainText('Behind');
  await expect(card).toContainText('3 completed');
  // The page has older off-palette icons, so check the card's own colours against the dark palette.
  await expect(card.locator('.qx-status.is-behind')).toHaveCSS('color', await token(page, '--red-text'));
  await card.screenshot({ path: info.outputPath('ranker-quest-dark.png'), animations: 'disabled' });
  await page.getByRole('button', { name: 'Leaderboard', exact: true }).click();
  const fallen = page.getByRole('listitem').filter({ hasText: 'Angel P.' }).getByText('Fallen');
  await expect(fallen).toBeVisible();
  await expect(fallen).toHaveCSS('color', await token(page, '--red-text'));
});

test('dark quests retain leaderboard period selection and return navigation', async ({ page }, info) => {
  await fixtures(page);
  await page.route('**/api/leaderboard**', route => route.fulfill({ json: new URL(route.request().url()).pathname.endsWith('/strength') ? {
    exercises: [{ id: 'squat', name: 'Squat' }, { id: 'deadlift', name: 'Deadlift' }], exerciseId: new URL(route.request().url()).searchParams.get('exerciseId') || 'squat', metric: new URL(route.request().url()).searchParams.get('metric'), entries: [{ userId: 'player-1', rank: 1, name: 'Levi M.', score: 120, maxKg: 120, loadKg: 100, reps: 6 }], self: null, hidden: false,
  } : {
    entries: Array.from({ length: 7 }, (_, i) => ({ userId: `player-${i}`, rank: i + 1, name: ['Levi M.', 'Charles W.', 'Michael A.', 'Rico M.', 'Angel P.', 'Karl D.', 'Bea S.'][i], points: 4210 - i * 180, movement: i % 2 ? 2 : null })),
    self: { rank: 14, points: 1840, movement: 3 },
  }, headers: { 'access-control-allow-origin': '*' } }));
  await page.goto('/quests');
  await expect(page.getByRole('heading', { name: 'Quests', exact: true })).toBeVisible();
  await expect(page.locator('.qx-level')).toHaveCSS('background-color', await token(page, '--ink', 'backgroundColor'));
  await capture(page, info, 'quests-dark');
  await page.getByRole('button', { name: 'Leaderboard', exact: true }).click();
  await expect(page.locator('.qx-place')).toHaveCount(3);
  await page.getByRole('tab', { name: 'This month' }).click();
  await expect(page.getByRole('tab', { name: 'This month' })).toHaveAttribute('aria-selected', 'true');
  await capture(page, info, 'leaderboard-dark');
  await page.getByRole('group', { name: 'Leaderboard category' }).getByRole('button', { name: 'Strength', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Top three lifters' })).toContainText('Levi M.');
  await page.getByRole('button', { name: /^Exercise Squat/ }).click();
  await page.getByRole('dialog', { name: 'Choose an exercise' }).getByRole('button', { name: /Deadlift/ }).click();
  await page.getByRole('button', { name: /Pound for pound/ }).click();
  await expect(page.getByRole('button', { name: /Submit.*video/i })).toHaveCount(0);
  await page.getByRole('group', { name: 'Leaderboard category' }).getByRole('button', { name: 'Quests', exact: true }).click();
  await expect(page.locator('.qx-place')).toHaveCount(3);
  await page.getByRole('button', { name: 'Back to quests' }).click();
  await expect(page.getByRole('heading', { name: 'Quests', exact: true })).toBeVisible();
});

test('dark dashboard, goals and progress match reference layouts and preserve measurement saving', async ({ page }, info) => {
  const state = await fixtures(page);
  await page.goto('/home');
  await expect(page.getByRole('heading', { name: 'Today', exact: true })).toBeVisible();
  await expect(page.getByText('1,840 points today', { exact: true })).toBeVisible();
  await expect(page.getByText('12-day streak')).toBeVisible();
  await expect(page.locator('.home-section')).toHaveCSS('background-color', await token(page, '--bg', 'backgroundColor'));
  await expectReferenceLayout(page, ['.home-section', '.home-content', '.td', '.td-top', '.td-next', '.home-bottom-nav']);
  await capture(page, info, '01-dashboard');
  await page.locator('.k-scroll, .home-content').first().evaluate(el => { el.scrollTop = el.scrollHeight; });
  await capture(page, info, '02-dashboard-scrolled');
  await page.getByRole('button', { name: /Build muscle Target 74/ }).click();
  await expect(page.getByRole('heading', { name: 'Goals', exact: true })).toBeVisible();
  await expectHomeBack(page);
  await expectReferenceLayout(page, ['.k-screen', '.k-bar', '.jn-goal-name', '.jn-goal-figures']);
  await expect(page.locator('.jn-goal-target')).toContainText('74');
  await capture(page, info, '03-goals');
  await page.getByRole('button', { name: 'Back to Home', exact: true }).click();
  await page.getByRole('button', { name: /Open progress/ }).click();
  await expect(page.locator('.jn-measure')).toContainText('68.5 kg');
  await expectHomeBack(page);
  await expect(page.getByRole('region', { name: 'Body measurements' }).getByRole('button', { name: 'Add', exact: true })).toBeVisible();
  await expectReferenceLayout(page, ['.k-screen', '.k-bar', '.jn-views', '.jn-measure', '.jn-history']);
  await capture(page, info, '04-progress');
  await page.locator('.k-scroll, .home-content').first().evaluate(el => { el.scrollTop = el.scrollHeight; });
  await capture(page, info, '05-progress-scrolled');
  for (const size of [{ width: 320, height: 568 }, { width: 390, height: 844 }, { width: 768, height: 1024 }, { width: 1440, height: 900 }]) {
    await page.setViewportSize(size);
    await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('region', { name: 'Body measurements' }).getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByLabel('Current weight (kg)').fill('69');
  await page.getByRole('button', { name: 'Save weight', exact: true }).click();
  await expect.poll(() => state.saved?.value).toBe(69);
  await page.getByRole('dialog', { name: /Measurement updated|Update details/ }).getByRole('button', { name: 'Done' }).click();
  await expect(page.locator('.jn-measure strong')).toContainText('69');
  await page.locator('.jn-history summary').click();
  await page.getByRole('button', { name: 'Delete 69 kg measurement', exact: true }).click();
  await page.getByRole('dialog', { name: 'Delete this measurement?' }).getByRole('button', { name: 'Delete measurement', exact: true }).click();
  await expect(page.locator('.jn-measure strong')).toContainText('68.5');
  await page.getByRole('dialog', { name: 'Measurement updated' }).getByRole('button', { name: 'Done' }).click();
  await page.getByRole('button', { name: 'Back to Home', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Today', exact: true })).toBeVisible();
});

test('dark notifications preserve individual and mark-all read actions', async ({ page }, info) => {
  const state = await fixtures(page);
  await page.goto('/home');
  await page.getByRole('button', { name: /^Notifications/ }).click();
  await expect(page.getByRole('heading', { name: 'Notifications', exact: true })).toBeVisible();
  await expectHomeBack(page);
  await expectReferenceLayout(page, ['.home-content', '.k-bar', '.jn-safety', '.jn-note']);
  await expect(page.getByRole('region', { name: 'Pinned safety notice' })).toBeVisible();
  await capture(page, info, '06-notifications');
  await page.getByRole('button', { name: '2 missions left, Finish before midnight to keep your 12-day streak, unread, mark as read', exact: true }).click();
  await expect(page.getByRole('button', { name: '2 missions left, Finish before midnight to keep your 12-day streak', exact: true })).toBeVisible();
  await expect(page.locator('.jn-note.is-unread').first()).toBeVisible();
  await page.getByRole('button', { name: 'Mark all read', exact: true }).click();
  await expect.poll(() => state.marks).toBe(1);
  await expect(page.locator('.jn-note.is-unread')).toHaveCount(0);
  await page.getByRole('button', { name: 'Back to Home', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Today', exact: true })).toBeVisible();
});

test('Scan nutrition, estimate, and log use the dark reference palette', async ({ page }, info) => {
  await fixtures(page);
  await page.route('**/api/nutrition', route => route.fulfill({
    json: { meals: [], water: [] },
    headers: { 'access-control-allow-origin': '*' },
  }));

  await page.goto('/scan');
  await expect(page.getByRole('heading', { name: 'Nutrition' })).toBeVisible();
  await page.getByRole('button', { name: 'View sample nutrition' }).click();
  await expect(page.locator('.scan-dark-theme')).toHaveCSS('color-scheme', 'light');
  await expect(page.locator('.k-screen')).toHaveCSS('background-color', await token(page, '--bg', 'backgroundColor'));
  await expect(page.locator('.home-bottom-nav')).toHaveCSS('background-color', await token(page, '--raised', 'backgroundColor'));
  await expect(page.locator('.sn-photo-tile')).toHaveCSS('color', await token(page, '--on-green'));
  await expect(page.getByRole('heading', { name: 'Nutrition', exact: true })).toHaveCSS('font-size', await token(page, '--t-title', 'fontSize'));
  await expect(page.locator('.k-screen')).toHaveCSS('font-family', /Inter/);
  const calories = page.getByRole('region', { name: "Today's nutrition" }).locator('.k-figure');
  await expect(calories).toContainText('1,420');
  await expect(calories).toHaveCSS('color', await token(page, '--ink'));
  await expect(page.locator('.sn-remaining')).toHaveCSS('font-size', await token(page, '--t-body', 'fontSize'));
  await expect(page.getByRole('heading', { name: 'Water intake' })).toBeVisible();
  await capture(page, info, 'scan-dark-dashboard');

  await page.getByRole('button', { name: /Snap your plate, scan a label/ }).click();
  await page.getByRole('button', { name: 'View sample estimate' }).click();
  await expect(page.getByRole('heading', { name: 'Review your meal' })).toBeVisible();
  await expect(page.locator('.k-notice').filter({ hasText: 'estimates' })).toHaveCSS('background-color', await token(page, '--soft', 'backgroundColor'));
  await expect(page.locator('.sn-items > li').first()).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(page.locator('.sn-item-name b').first()).toHaveCSS('font-size', await token(page, '--t-body', 'fontSize'));
  await expect(page.locator('.k-dock .is-primary')).toHaveCSS('color', await token(page, '--on-green'));
  await capture(page, info, 'scan-dark-review');

  await page.getByRole('button', { name: 'Back to Nutrition' }).click();
  await expect(page.getByRole('heading', { name: "Today's meals" })).toBeVisible();
  await expect(page.locator('.sn-macro > span').first()).toHaveCSS('font-size', await token(page, '--t-cap', 'fontSize'));
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
  await capture(page, info, 'scan-dark-log');
});

test('Scan add, edit, and history views use readable dark type and semantic colors', async ({ page }, info) => {
  await fixtures(page);
  await page.route('**/api/nutrition/foods/search**', route => route.fulfill({
    json: { request_id: 'scan-ui', candidates: [{ fdc_id: 123, description: 'Chicken breast', data_type: 'Foundation' }] },
    headers: { 'access-control-allow-origin': '*' },
  }));
  await page.route('**/api/nutrition', route => route.fulfill({
    json: {
      meals: [{
        id: 'breakfast-1', date: '2026-10-19', name: 'Oats and eggs', meal: 'Breakfast',
        calories: 420, protein: 28, carbs: 54, fat: 12, detail: 'Rolled oats and egg',
        time: '07:20', source: 'Scanned',
      }],
      water: [{ date: '2026-10-19', glasses: 5 }],
    },
    headers: { 'access-control-allow-origin': '*' },
  }));

  await page.goto('/scan');
  await expect(page.getByRole('heading', { name: 'Nutrition' })).toBeVisible();
  await page.getByRole('button', { name: 'Search food', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Add food' })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Search food' })).toHaveCSS('color', await token(page, '--ink'));
  await expect(page.getByRole('region', { name: 'Recent and frequent foods' }).getByRole('button').first()).toHaveCSS('font-size', await token(page, '--t-sub', 'fontSize'));
  await expect(page.getByRole('heading', { name: 'Calculated nutrition' })).toHaveCSS('font-size', await token(page, '--t-section', 'fontSize'));
  await page.getByRole('textbox', { name: 'Search food' }).fill('Chicken');
  await expect(page.getByRole('button', { name: /Chicken breast/i })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Search results' }).locator('strong')).toHaveCSS('font-size', await token(page, '--t-body', 'fontSize'));
  await capture(page, info, 'scan-dark-add-food');

  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.getByRole('button', { name: /Breakfast.*Oats and eggs/i }).click();
  await page.getByRole('button', { name: 'Edit Oats And Eggs in Breakfast' }).click();
  await expect(page.getByRole('heading', { name: 'Edit meal' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Meal details' })).toBeVisible();
  await expect(page.getByRole('searchbox', { name: 'Food name' })).toHaveCSS('font-size', '16px');
  await page.getByRole('searchbox', { name: 'Food name' }).fill('Egg');
  await expect(page.getByRole('region', { name: 'Matching foods' }).locator('strong').first()).toHaveCSS('font-size', await token(page, '--t-body', 'fontSize'));
  await capture(page, info, 'scan-dark-edit-meal');

  await page.getByRole('button', { name: 'Back to Nutrition' }).click();
  await page.getByRole('button', { name: /^Food history/ }).click();
  await expect(page.getByRole('heading', { name: 'Food history' })).toBeVisible();
  await expect(page.getByText(/^Based on \d+ days? with saved meals$/)).toHaveCSS('font-size', await token(page, '--t-sub', 'fontSize'));
  await expect(page.locator('.sn-records strong').first()).toHaveCSS('font-size', await token(page, '--t-body', 'fontSize'));
  await expect(page.locator('.sn-chart')).toBeVisible();
  await capture(page, info, 'scan-dark-food-history');

  await page.setViewportSize({ width: 320, height: 700 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
