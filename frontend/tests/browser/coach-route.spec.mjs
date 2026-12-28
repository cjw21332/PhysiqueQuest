import { test, expect } from '@playwright/test';

// The release "What's new" dialog would cover the page under test.
test.beforeEach(async ({ page }) => { await page.addInitScript(() => sessionStorage.setItem('pq-whats-new-shown', '1')); });

const lift = (exerciseId, name, prescription = '3 × 10 @ 60 kg') => ({ exerciseId, name, group: 'Back', targetMuscle: 'Back', equipment: 'Barbell', tracking: 'Manual', prescription });
const push = [lift('route-bench', 'Barbell Bench Press'), lift('route-row', 'Barbell Row', '4 × 8 @ 50 kg'), lift('route-press', 'Overhead Press'), lift('route-curl', 'Barbell Curl'), lift('route-fly', 'Cable Fly')];
const snapshot = row => ({ ...row, sets: Number(row.prescription[0]), restBetweenSets: 60, restAfterExercise: 60 });
const logged = (exerciseId, setIndex, extra = {}) => ({ setId: `${exerciseId}:${setIndex}`, exerciseId, setIndex, reps: 10, loadKg: 60, status: 'completed', source: 'manual', ...extra });
const now = new Date(2026, 11, 28, 9, 0); // a Monday
const at = (minutes, days = 0) => new Date(now.getTime() + minutes * 60_000 + days * 86_400_000).toISOString();
const workout = (sets, extra = {}) => ({ _id: 'route-workout', routineName: 'Push', status: 'active', revision: 1, startedAt: at(-20), exerciseIds: push.map(row => row.exerciseId), exercises: push.map(snapshot), sets, ...extra });
const gif = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');

async function fixture(page, { active = null, history = [], days = [0, 2, 4], media = 'ok', library = false } = {}) {
  const state = { active, media: [], running: 0, most: 0, pauses: 0 };
  await page.clock.setFixedTime(now);
  await page.route('https://coach.test/**', route => route.fulfill({ contentType: 'image/gif', body: gif }));
  await page.route('**/api/**', async route => {
    const request = route.request(), path = new URL(request.url()).pathname;
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    let json = {}, status = 200;
    const detail = path.match(/\/exercises\/(route-[^/]+)$/)?.[1];
    if (path.includes('/auth/session/')) json = { access_token: 'test', expires_in: 3600, user: { id: 'route-user', name: 'Test', email: 'test@example.test', emailVerified: true } };
    else if (path.endsWith('/profile')) json = { name: 'Test', equipment: ['Barbell'], days: [], goal: 'Build muscle', duration: '45 min' };
    else if (path.endsWith('/coach/plan')) json = { programVersion: 'v1', goal: 'Build muscle', duration: '45 min', libraryReady: true, sets: '3 × 10', days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map((name, index) => ({ index, name, label: name.slice(0, 3), isWorkoutDay: days.includes(index), title: days.includes(index) ? ['Push', '', 'Pull', '', 'Legs'][index] : 'Rest day', exercises: days.includes(index) ? push : [] })) };
    else if (path.endsWith('/settings')) json = { values: { threshold: 30 } };
    else if (path.endsWith('/nutrition')) json = { meals: [], water: [] };
    else if (path.endsWith('/activity/state')) json = { state: {}, dailyMissions: [] };
    else if (path.endsWith('/notifications')) json = { items: [] };
    else if (path.endsWith('/workouts/active')) json = state.active;
    else if (path.endsWith('/pause')) { state.pauses++; state.active = { ...state.active, pausedAt: request.postDataJSON().occurredAt, revision: state.active.revision + 1 }; json = state.active; }
    else if (path.endsWith('/workouts/route-workout')) json = state.active;
    else if (path.endsWith('/workouts')) json = history;
    else if (library && path.endsWith('/exercises/sync-status')) json = { status: 'complete', lastSuccessfulSync: '2026-12-01', count: push.length };
    else if (library && path.endsWith('/exercises')) json = { items: push.map(row => ({ ...row, _id: row.exerciseId, gifUrl: `https://coach.test/${row.exerciseId}.gif` })), total: push.length, page: 1, limit: 100, pages: 1 };
    else if (detail) {
      state.media.push(detail); state.most = Math.max(state.most, ++state.running);
      await new Promise(resolve => setTimeout(resolve, 150));
      state.running--;
      if (media === 'ok') json = { ...push.find(row => row.exerciseId === detail), _id: detail, gifUrl: `https://coach.test/${detail}.gif`, instructions: ['Lift.'] };
      else { status = 500; json = { message: 'Unavailable' }; }
    }
    return route.fulfill({ status, json, headers }).catch(() => {});
  });
  return state;
}
const stops = page => page.locator('.wr-stop');
const current = page => page.locator('.wr-stop[aria-current=step]');
const noOverflow = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.k-scroll')].every(element => element.scrollWidth <= element.clientWidth));

test('before a workout the route starts at the warm-up and opens one stop at a time', async ({ page }) => {
  await fixture(page);
  await page.goto('/coach');
  const route = page.getByRole('list', { name: 'Exercises', exact: true });
  await expect(route.getByRole('listitem').filter({ hasText: 'sets of' })).toHaveCount(5);
  await expect(current(page)).toHaveCount(1);
  await expect(current(page)).toContainText(/Start here\s*Warm-up/);
  await expect(stops(page).last()).toContainText('Finish');
  const bench = route.getByRole('button', { name: /^Barbell Bench Press/ }), row = route.getByRole('button', { name: /^Barbell Row/ });
  await expect(bench).toHaveAccessibleName(/3 sets of 10.*60 kg/);
  await expect(bench).toHaveAttribute('aria-expanded', 'false');
  await bench.click();
  await expect(bench).toHaveAttribute('aria-expanded', 'true');
  await expect(route.getByRole('img', { name: 'Demonstration of Barbell Bench Press' })).toBeVisible();
  await row.click();
  await expect(route.locator('[aria-expanded=true]')).toHaveCount(1);
  await expect(row).toHaveAttribute('aria-expanded', 'true');
  await expect(row).toHaveAccessibleName(/4 sets of 8, rest \d:\d\d/);
  await page.getByRole('button', { name: 'How to do it' }).click();
  await expect(page.getByRole('dialog', { name: 'Barbell Row' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await row.focus(); await page.keyboard.press('Enter');
  await expect(route.locator('[aria-expanded=true]')).toHaveCount(0);
  await row.click();
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(route).toHaveCount(0);
  await expect(page.getByText('Barbell Row').first()).toBeVisible();
});

test('an open workout shows its own progress in words and resumes from the dock', async ({ page }) => {
  const sets = [0, 1, 2].map(index => logged('route-bench', index));
  const state = await fixture(page, { active: workout([...sets, logged('route-row', 0, { loadKg: 20, setType: 'warmup' }), logged('route-row', 1, { loadKg: 50 }), ...[0, 1, 2].map(index => logged('route-press', index, { status: 'skipped', reps: 0, loadKg: undefined }))]) });
  await page.goto('/coach');
  const route = page.getByRole('list', { name: 'Workout in progress' });
  await expect(route.getByRole('button', { name: /^Done: Barbell Bench Press 3 sets, 60 kg/ })).toBeVisible();
  await expect(route.getByRole('button', { name: /^Overhead Press Skipped/ })).toBeVisible();
  await expect(current(page)).toHaveCount(1);
  // The warm-up set takes one of the four places, so three working sets count.
  await expect(current(page).getByRole('button')).toHaveAccessibleName(/^You are here Barbell Row\s*, 1 of 3 sets/);
  await expect(page.getByText(/^About \d+ min left$/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start workout' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Resume workout', exact: true })).toHaveCount(1);
  await page.getByRole('button', { name: 'Resume workout', exact: true }).click();
  await expect(page).toHaveURL(/\/coach\/session$/);
  expect(state.pauses).toBe(1); // it reopens paused
});

test('on a short phone the current stop is in view above the docked Resume button, however far the workout is', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const state = await fixture(page);
  for (const finished of [0, 2, 4]) {
    state.active = workout(push.slice(0, finished).flatMap(row => Array.from({ length: Number(row.prescription[0]) }, (_, index) => logged(row.exerciseId, index))));
    await page.goto('/coach');
    await expect(current(page)).toContainText(/You are here/);
    await expect(page.getByRole('button', { name: 'Resume workout', exact: true })).toBeEnabled();
    await expect.poll(async () => {
      const card = await current(page).boundingBox(), dock = await page.locator('.k-dock .pq-button').boundingBox();
      return card.y >= 0 && card.y + card.height <= dock.y;
    }, { message: `${finished} exercises done` }).toBe(true);
  }
});

test('a finished workout is ticked, opens its report and can start again', async ({ page }) => {
  const done = workout(push.flatMap(row => Array.from({ length: Number(row.prescription[0]) }, (_, index) => logged(row.exerciseId, index))), { status: 'completed', startedAt: at(-60), endedAt: at(-18), durationSeconds: 2520 });
  await fixture(page, { history: [done] });
  await page.goto('/coach');
  const route = page.getByRole('list', { name: 'Finished workout' });
  await expect(route.getByRole('button', { name: /^Done: / })).toHaveCount(5);
  await expect(current(page)).toHaveCount(1);
  await expect(current(page)).toContainText(/Finished\s*16 sets$/); // no points: the server has not given any
  await expect(page.getByText('Done in 42 min')).toBeVisible();
  await page.getByRole('button', { name: 'Workout options' }).click();
  await expect(page.getByRole('button', { name: /^Start again/ })).toBeEnabled();
  await page.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'See report' }).click();
  await expect(page.getByRole('heading', { name: 'Workout report' })).toBeVisible();
});

test('a rest day shows the week, and a planned day opens from it', async ({ page }) => {
  await fixture(page, { days: [2, 4], history: [workout([logged('route-bench', 0)], { _id: 'last', status: 'completed', startedAt: at(0, -3), endedAt: at(40, -3) })] });
  await page.goto('/coach');
  await expect(page.getByRole('heading', { name: 'Rest day' })).toBeVisible();
  const route = page.getByRole('list', { name: "This week's workouts" });
  await expect(route.getByRole('button', { name: /^Done: Push Friday, 1 set/ })).toBeVisible();
  await expect(current(page)).toContainText(/Today\s*Rest/);
  await expect(stops(page).last()).toContainText('2 workouts to go');
  await route.getByRole('button', { name: /^Pull Wednesday, 5 exercises/ }).click();
  await expect(page.getByRole('heading', { name: 'Pull' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Wednesday, / })).toHaveAttribute('aria-pressed', 'true');
});

test('pictures are asked for once, three at a time, and come from the phone after that', async ({ page }) => {
  const state = await fixture(page);
  await page.goto('/coach');
  await expect(page.locator('.ch-exercise canvas:visible')).toHaveCount(5);
  expect([...state.media].sort()).toEqual(push.map(row => row.exerciseId).sort());
  expect(state.most).toBeLessThanOrEqual(3);
  await page.getByRole('button', { name: /^Wednesday, / }).click();
  await expect(page.locator('.ch-exercise canvas:visible')).toHaveCount(5);
  await page.reload();
  await expect(page.locator('.ch-exercise canvas:visible')).toHaveCount(5);
  expect(state.media).toHaveLength(5);
});

test('pictures cost no request of their own when the app can download its library', async ({ page }) => {
  const state = await fixture(page, { library: true });
  await page.goto('/coach');
  await expect(page.locator('.ch-exercise canvas:visible')).toHaveCount(5);
  expect(state.media).toEqual([]);
});

test('the route works when no picture can be loaded', async ({ page }) => {
  const state = await fixture(page, { media: 'down' });
  await page.goto('/coach');
  await expect.poll(() => state.media.length).toBeGreaterThanOrEqual(5);
  await expect(page.locator('.ch-exercise .lx-thumb svg')).toHaveCount(5);
  await expect(page.getByRole('alert').filter({ hasText: /\S/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Start workout' })).toBeEnabled();
});

for (const [name, options] of [['planned', {}], ['open', { active: workout([logged('route-bench', 0)]) }], ['rest day', { days: [2, 4] }]]) test(`${name} route fits every size, large text and touch`, async ({ page }, info) => {
  await fixture(page, options);
  await page.goto('/coach');
  await expect(current(page)).toHaveCount(1);
  if (name !== 'rest day') await page.locator('.ch-exercise .wr-row').first().click();
  for (const large of [false, true]) for (const [width, height] of [[320, 568], [390, 844], [430, 932], [844, 390], [768, 1024]]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(large => { document.documentElement.style.fontSize = large ? '32px' : ''; document.documentElement.dataset.largeText = String(large); }, large);
    expect.soft(await noOverflow(page), `sideways scroll at ${width}, large ${large}`).toBe(true);
    for (const button of await page.locator('.wr-route button').all()) expect.soft(Math.round((await button.boundingBox()).height * 100) / 100, `target at ${width}, large ${large}`).toBeGreaterThanOrEqual(48);
    const cut = await page.locator('.wr-text strong, .wr-text small, .wr-end').evaluateAll(items => items.filter(item => item.scrollWidth > item.clientWidth + 1 && getComputedStyle(item).display !== 'inline').map(item => item.textContent));
    expect.soft(cut, `cut text at ${width}, large ${large}`).toEqual([]);
    // Scrolled to the end, the last stop is clear of the docked button.
    if (name !== 'rest day') {
      await stops(page).last().evaluate(element => element.scrollIntoView({ block: 'end' }));
      const last = await stops(page).last().boundingBox(), dock = await page.locator('.k-dock .pq-button').boundingBox();
      expect.soft(last.y + last.height, `last stop under the dock at ${width}, large ${large}`).toBeLessThanOrEqual(dock.y + 1);
    }
    await page.screenshot({ path: info.outputPath(`${name.replace(' ', '-')}-${width}-${large ? 'large' : 'normal'}.png`), animations: 'disabled' });
  }
});

test('a failed check for an open workout stays quiet, and Start checks again first', async ({ page }) => {
  await fixture(page);
  let answer = 'broken', checks = 0;
  const created = [];
  await page.route('**/api/workouts/active**', route => { checks++; return answer === 'broken' ? route.fulfill({ status: 500, json: { message: 'x' } }) : route.fulfill({ contentType: 'application/json', body: answer === 'open' ? JSON.stringify(workout([logged('route-bench', 0)])) : 'null' }); });
  await page.route('**/api/workouts/route-workout', route => route.fulfill({ json: workout([logged('route-bench', 0)]) }));
  page.on('request', request => { if (request.method() === 'POST' && request.url().endsWith('/workouts')) created.push(request.url()); });
  await page.goto('/coach');
  const start = page.getByRole('button', { name: 'Start workout', exact: true });
  await expect(start).toBeEnabled();
  await expect(page.getByText('Could not check for an open workout')).toHaveCount(0);

  const before = checks;
  await start.click();
  await expect(page.getByText('Could not start yet. Check your connection and try again.')).toBeVisible();
  expect(checks).toBeGreaterThan(before);
  await page.getByRole('button', { name: 'OK', exact: true }).click();

  // The workout was open all along: it is offered, and no second one is made.
  answer = 'open';
  await start.click();
  await expect(page.getByRole('button', { name: /Resume workout/ })).toBeVisible();
  await expect(current(page)).toContainText('You are here');
  expect(created).toHaveLength(0);
});
