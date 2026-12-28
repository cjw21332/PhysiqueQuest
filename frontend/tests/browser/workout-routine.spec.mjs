import { test, expect } from '@playwright/test';
test('Smith bar defaults to 20 kg and preserves an entered estimate', async ({ page }) => {
  const state = await fixture(page, { smith: true });
  await resume(page);
  await openExercise(page, 'Smith Machine Bench Press');
  await options(page, 'Smith Machine Bench Press');
  await expect(page.getByLabel('Bar estimate (kg)')).toHaveValue('20');
  await page.getByLabel('Bar estimate (kg)').fill('15');
  await expect(page.getByLabel('Bar estimate (kg)')).toHaveValue('15');
  await page.getByLabel('Bar estimate (kg)').fill('20');
  await page.keyboard.press('Escape');
  await chooseUnit(page, 'kg');
  await page.getByLabel('Weight (kg), set 1').fill('25');
  await page.getByLabel('Reps, set 1', { exact: true }).fill('8');
  await page.getByRole('button', { name: 'Log set 1', exact: true }).click();
  await expect.poll(() => state.workout.sets.length).toBe(1);
  expect(state.workout.sets[0]).toMatchObject({ loadKg: 45, barWeightKg: 20 });
});
test('a fresh session warms up the day muscles first, then ramps only the first loaded exercise', async ({ page }, info) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const state = await fixture(page, { warmupSets: true, autoEndRest: false });
  await page.goto('/coach');
  await openSaved(page);
  await page.getByRole('button', { name: 'Resume workout', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Warm up first' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Arm circles/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Thoracic rotations/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Leg swings/ })).toHaveCount(0);
  const cardio = page.getByRole('button', { name: /Easy cardio/ });
  await cardio.click();
  await expect(cardio).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath('warmup-step.png'), fullPage: true, animations: 'disabled' });
  await page.getByRole('button', { name: 'Done, start workout' }).click();
  await expect(page.getByRole('region', { name: 'Current exercise' })).toBeVisible();
  const list = page.getByRole('group', { name: 'Sets', exact: true });
  await expect(list.getByRole('button', { name: /^Warm-up set/ })).toHaveCount(0); // push-ups have no load to ramp
  await openExercise(page, 'Dumbbell Row');
  await expect(list.getByRole('button')).toHaveText(['W', 'W', 'Set 1', '']);
  await expect(page.getByLabel('Reps, warm-up set 1', { exact: true })).toHaveValue('8');
  await page.getByLabel('Weight (lbs), warm-up set 1').fill('20');
  await page.screenshot({ path: info.outputPath('warmup-sets.png'), animations: 'disabled' });
  await warmupFits(page, info, 'manual');
  await page.getByRole('button', { name: 'Log warm-up set 1' }).click();
  const rest = page.getByRole('region', { name: 'Rest time' });
  await expect(rest.getByRole('timer')).toHaveText(/^(1:00|0:5\d)$/);
  await expect(rest).toContainText('Warm-up set 2, 4 reps');
  await rest.getByRole('button', { name: 'Skip rest' }).click();
  await expect(list.getByRole('button').first()).toHaveAccessibleName('Warm-up set 1: 20 × 8, done');
  await page.getByRole('button', { name: 'Log warm-up set 2' }).click();
  await expect(rest.getByRole('timer')).toHaveText(/^1:[23]\d$/);
  await expect(rest).toContainText('Set 1');
  expect(state.workout.sets).toHaveLength(0); // kept on the phone, so they never count as volume
  await page.reload();
  await rest.getByRole('button', { name: 'Skip rest' }).click();
  await expect(page.getByRole('button', { name: 'Log set 1', exact: true })).toBeVisible();
  await expect(list.getByRole('button', { name: /^Warm-up set \d: .*done$/ })).toHaveCount(2);
  await expect(page.getByRole('heading', { name: 'Warm up first' })).toHaveCount(0);
});
test('previous working set fills editable values without saving them', async ({ page }) => {
  const state = await fixture(page);
  const yesterday = new Date(Date.now() - 72 * 60 * 60 * 1000).toISOString();
  await page.route('**/api/workouts?*', route => route.fulfill({ headers, json: [{ _id: 'previous', status: 'completed', startedAt: yesterday, endedAt: yesterday, exerciseIds: ['row'], sets: [{ setId: 'row:0', exerciseId: 'row', setIndex: 0, reps: 9, loadKg: 11.3398, loadValue: 25, loadUnit: 'lbs', status: 'completed', source: 'manual', setType: 'normal' }] }] }));
  await resume(page);
  await openExercise(page, 'Dumbbell Row');
  await expect(page.getByLabel('Weight (lbs), set 1')).toHaveValue('25');
  await expect(page.getByLabel('Reps, set 1', { exact: true })).toHaveValue('9');
  expect(state.workout.sets).toHaveLength(0);
  await page.getByLabel('Reps, set 1', { exact: true }).fill('7');
  await page.getByRole('button', { name: 'Log set 1', exact: true }).click();
  await expect.poll(() => state.workout.sets.length).toBe(1);
  expect(state.workout.sets[0]).toMatchObject({ exerciseId: 'row', reps: 7, loadValue: 25, loadUnit: 'lbs' });
});
test('manual session keeps exercise controls usable on narrow screens', async ({ page }, info) => {
  await fixture(page);
  await resume(page);
  for (const width of [320, 390, 768]) {
    await page.setViewportSize({ width, height: 844 });
    await openList(page);
    const card = page.getByRole('button', { name: 'View Dumbbell Row' });
    await card.scrollIntoViewIfNeeded();
    const box = await card.boundingBox();
    const more = await page.getByRole('button', { name: 'Workout menu' }).boundingBox();
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    expect(box.height).toBeGreaterThanOrEqual(48);
    expect(more.width).toBeGreaterThanOrEqual(44);
    expect(more.x + more.width).toBeLessThanOrEqual(width);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: info.outputPath(`manual-layout-${width}.png`), animations: 'disabled' });
    await page.keyboard.press('Escape');
  }
});
test('suggestions follow previous sets and preserve edits across reload', async ({ page }) => {
  const state = await fixture(page);
  const yesterday = new Date(Date.now() - 72 * 60 * 60 * 1000).toISOString();
  await page.route('**/api/workouts?*', route => route.fulfill({ headers, json: [{ _id: 'previous', status: 'completed', startedAt: yesterday, endedAt: yesterday, exerciseIds: ['push'], sets: [
    { setId: 'push:0', exerciseId: 'push', setIndex: 0, reps: 6, loadKg: 10, status: 'completed', source: 'manual', setType: 'normal' },
    { setId: 'push:1', exerciseId: 'push', setIndex: 1, reps: 8, loadKg: 12.5, status: 'completed', source: 'manual', setType: 'normal' },
  ] }] }));
  await resume(page);
  await expect(page.getByLabel('Reps, set 1', { exact: true })).toHaveValue('6');
  await chip(page, 2).click();
  await expect(page.getByLabel('Reps, set 2', { exact: true })).toHaveValue('8');
  await chip(page, 1).click();
  await page.getByLabel('Reps, set 1', { exact: true }).fill('7');
  await page.reload();
  await expect(page.getByLabel('Reps, set 1', { exact: true })).toHaveValue('7');
  await expect(chip(page, 1)).toContainText('Not saved');
  await chip(page, 2).click();
  await expect(page.getByLabel('Reps, set 2', { exact: true })).toHaveValue('8');
  expect(state.workout.sets).toHaveLength(0);
});
test('on a short phone the set scrolls while Log set, Pause and the menu stay in reach', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 540 }); // the calm screen fits a tall phone without scrolling
  await fixture(page);
  await resume(page);
  await openExercise(page, 'Dumbbell Row');
  const scroller = page.locator('.manual-session');
  const reach = async () => { for (const name of ['Log set 1', 'This hurts', 'Workout menu', 'Pause workout', 'End workout']) await expect(page.getByRole('button', { name, exact: true })).toBeInViewport({ ratio: 1 }); };
  await reach();
  const bounds = await scroller.boundingBox();
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + 120);
  await page.mouse.wheel(0, 2500);
  await expect.poll(() => scroller.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
  await reach();
  await expect(page.getByRole('button', { name: 'Add effort, set 1' })).toBeInViewport({ ratio: 1 });
  await openExercise(page, 'Plank');
  await expect(page.getByLabel('Seconds, set 1', { exact: true })).toHaveValue('45');
  await expect.poll(() => scroller.evaluate(element => element.scrollTop)).toBe(0);
});
test('revisiting a skipped set saves the displayed prescription and clearing weight leaves it blank', async ({ page }) => {
  const state = await fixture(page);
  await resume(page);
  await options(page, 'Push-up');
  await page.getByRole('button', { name: 'Skip exercise' }).click();
  await openExercise(page, 'Push-up');
  await expect(page.getByLabel('Reps, set 1', { exact: true })).toHaveValue('12');
  await page.getByRole('button', { name: 'Log set 1', exact: true }).click();
  await expect.poll(() => state.workout.sets.find(row => row.setId === 'push:0')?.reps).toBe(12);
  await openExercise(page, 'Dumbbell Row');
  await page.getByLabel('Weight (lbs), set 1').click();
  const keypad = page.getByRole('region', { name: 'Weight', exact: true });
  await keypad.getByRole('button', { name: 'Clear' }).click();
  await keypad.getByRole('button', { name: 'Done' }).click();
  await page.getByRole('button', { name: 'Log set 1', exact: true }).click();
  await expect.poll(() => state.workout.sets.find(row => row.setId === 'row:0')?.status).toBe('completed');
  expect(state.workout.sets.find(row => row.setId === 'row:0')).not.toHaveProperty('loadKg');
});
test('manual workout replaces an unlogged exercise and confirms cancellation', async ({ page }) => {
  const state = await fixture(page);
  await page.route('**/exercises?*', route => route.fulfill({ headers, json: { items: [{ _id: 'press', name: 'Chest press', equipment: 'Dumbbells' }, { _id: 'lib-lat', name: 'Lat pulldown', equipment: 'Cable' }], total: 2 } }));
  const split = (label, index, exercises) => ({ label, index, name: label, title: 'Pull', isWorkoutDay: true, exercises: exercises.map(([exerciseId, name]) => ({ exerciseId, name, group: 'Back', targetMuscle: 'back', equipment: 'cable', tracking: 'Manual' })) });
  await page.route('**/coach/plan', route => route.fulfill({ headers, json: { libraryReady: true, days: [split('Mon', 0, [['lat', 'lat pulldown'], ['row', 'Dumbbell Row']]), split('Thu', 3, [['lat-2', 'Lat  Pulldown']])] } }));
  await resume(page);
  await options(page, 'Dumbbell Row');
  await page.getByRole('button', { name: 'Replace exercise', exact: true }).click();
  const picker = page.getByRole('dialog', { name: 'Replace exercise' });
  const mine = picker.getByRole('region', { name: /Your weekly split/ });
  // One title-cased row for both spellings, tagged with both days; the exercise being replaced is not offered; the library drops the duplicate name.
  await expect(picker).toContainText('Swapping out Dumbbell Row');
  // Layout adapts: bottom sheet on phones, centred dialog on tablets, full height on a landscape phone; the confirm button stays on screen.
  await page.emulateMedia({ reducedMotion: 'reduce' }); // measure the resting position, not the slide-in
  for (const [width, height, kind] of [[360, 740, 'sheet'], [1024, 768, 'dialog'], [740, 360, 'full']]) {
    await page.setViewportSize({ width, height });
    const box = await picker.boundingBox();
    if (kind === 'sheet') expect(Math.round(box.y + box.height)).toBe(height);
    if (kind === 'dialog') expect(Math.abs(box.x + box.width / 2 - width / 2)).toBeLessThan(2), expect(box.y).toBeGreaterThan(0);
    if (kind === 'full') expect(Math.round(box.height)).toBe(height);
    const confirmBox = await picker.getByRole('button', { name: 'Choose an exercise' }).boundingBox();
    expect(confirmBox.y + confirmBox.height).toBeLessThanOrEqual(height);
    expect(confirmBox.height).toBeGreaterThanOrEqual(44);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(mine.getByRole('button')).toHaveCount(1);
  await expect(mine.getByRole('button')).toContainText('Lat Pulldown Back · Cable Same muscle Mon Thu');
  await expect(picker.getByRole('region', { name: /Exercise library/ })).toContainText('Chest Press');
  // Muscle chips filter both lists; search has a clear button.
  await picker.getByRole('group', { name: 'Filter by muscle group' }).getByRole('button', { name: 'Back', exact: true }).click();
  await expect(picker.getByRole('region', { name: /Exercise library/ })).not.toContainText('Chest Press');
  await picker.getByRole('group', { name: 'Filter by muscle group' }).getByRole('button', { name: 'All', exact: true }).click();
  await picker.getByLabel('Search exercises').fill('lat');
  await expect(mine.getByRole('button')).toHaveCount(1);
  await picker.getByRole('button', { name: 'Clear search' }).click();
  await expect(picker.getByLabel('Search exercises')).toHaveValue('');
  // A tap selects; only the footer button replaces.
  const replaceButton = picker.getByRole('button', { name: /Choose an exercise|Replace with/ });
  await expect(replaceButton).toBeDisabled();
  await picker.getByRole('button', { name: 'Chest Press Dumbbell' }).click();
  await expect(picker.getByRole('button', { name: 'Chest Press Dumbbell' })).toHaveAttribute('aria-pressed', 'true');
  expect(state.workout.exerciseIds).toEqual(['push', 'row', 'plank']);
  await expect(picker.getByRole('button', { name: 'Replace with Chest Press' })).toHaveCSS('background-color', 'rgb(11, 93, 66)');
  await picker.getByRole('button', { name: 'Replace with Chest Press' }).click();
  await expect(page.getByRole('heading', { name: 'Chest Press', level: 2 })).toBeVisible();
  expect(state.workout.exerciseIds).toEqual(['push', 'press', 'plank']);
  await sessionMenu(page, 'Discard workout');
  const confirm = page.getByRole('dialog', { name: 'Discard workout?' });
  await expect(confirm).toBeVisible();
  await confirm.getByRole('button', { name: 'Discard workout' }).click();
  await expect(page.getByRole('button', { name: 'Workout menu' })).toHaveCount(0);
  expect(state.workout.status).toBe('cancelled');
});
test('"This hurts" swaps to an exercise that spares the sore area, until the user says it is fine', async ({ page }, info) => {
  const state = await fixture(page);
  await page.route('**/exercises?*', route => route.fulfill({ headers, json: { items: [{ _id: 'press', name: 'Barbell bench press', equipment: 'Barbell', targetMuscle: 'pectorals' }, { _id: 'legcurl', name: 'Lying leg curl', equipment: 'Machine', targetMuscle: 'hamstrings' }], total: 2 } }));
  await resume(page);
  await page.getByLabel('Reps, set 1', { exact: true }).fill('8');
  await page.getByRole('button', { name: 'Log set 1', exact: true }).click();
  await expect.poll(() => state.workout.sets.length).toBe(1);
  await page.getByRole('button', { name: 'This hurts' }).click();
  const sheet = page.getByRole('dialog', { name: 'Stop. Where does it hurt?' });
  await expect(sheet).toContainText('get medical help now');
  await expect(sheet.getByRole('button', { name: 'Swap exercise' })).toBeDisabled();
  await sheet.getByRole('button', { name: 'Shoulder' }).click();
  await expect(sheet.getByRole('status')).toContainText('may load your shoulder');
  await page.screenshot({ path: info.outputPath('this-hurts.png') });
  await sheet.getByRole('button', { name: 'Swap exercise' }).click();
  // The bench press loads the shoulder, so only the leg curl is offered.
  const picker = page.getByRole('dialog', { name: 'Replace exercise' });
  await expect(picker.getByRole('button', { name: /Lying Leg Curl/ })).toBeVisible();
  await expect(picker.getByRole('button', { name: /Bench Press/ })).toHaveCount(0);
  await page.screenshot({ path: info.outputPath('sore-picker.png') });
  await picker.getByRole('button', { name: /Lying Leg Curl/ }).click();
  await picker.getByRole('button', { name: 'Replace with Lying Leg Curl' }).click();
  await expect(page.getByRole('heading', { name: 'Lying Leg Curl', level: 2 })).toBeVisible();
  // The set done before the pain stays; the rest of that exercise is skipped.
  expect(state.workout.exerciseIds).toEqual(['push', 'legcurl', 'row', 'plank']);
  expect(state.workout.sets.map(set => [set.setId, set.status])).toEqual([['push:0', 'completed'], ['push:1', 'skipped']]);
  // Still remembered after a restart, on the exercise and in the list, until it is fine.
  await page.reload();
  await openExercise(page, 'Push-Up');
  await expect(page.getByText(/Your shoulder hurt on this exercise on/)).toBeVisible();
  await page.screenshot({ path: info.outputPath('sore-banner.png') });
  await page.getByRole('button', { name: 'Shoulder is fine now' }).click();
  await expect(page.getByText(/Your shoulder hurt/)).toHaveCount(0);
  await openList(page);
  await page.getByRole('dialog', { name: 'Exercises' }).getByRole('button', { name: 'Add exercise', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Add exercise' }).getByRole('button', { name: /Bench Press/ })).toBeVisible();
});
test('"This hurts" replaces an unstarted exercise, and one tap undoes a wrong area', async ({ page }) => {
  const state = await fixture(page);
  await page.route('**/exercises?*', route => route.fulfill({ headers, json: { items: [{ _id: 'legcurl', name: 'Lying leg curl', equipment: 'Machine', targetMuscle: 'hamstrings' }], total: 1 } }));
  await resume(page);
  await page.getByRole('button', { name: 'This hurts' }).click();
  const sheet = page.getByRole('dialog', { name: 'Stop. Where does it hurt?' });
  await sheet.getByRole('button', { name: 'Knee' }).click();
  await sheet.getByRole('button', { name: 'Knee' }).click();
  await expect(sheet.getByRole('button', { name: 'Skip exercise' })).toBeDisabled();
  await sheet.getByRole('button', { name: 'Wrist' }).click();
  // Pain can be noted while paused; changing the workout waits until it resumes.
  await sheet.getByRole('button', { name: /close/i }).click();
  await page.getByRole('button', { name: 'Pause workout' }).click();
  await expect.poll(() => Boolean(state.workout.pausedAt)).toBe(true);
  await page.getByRole('button', { name: 'This hurts' }).click();
  await expect(sheet.getByRole('button', { name: 'Swap exercise' })).toBeDisabled();
  await expect(sheet).toContainText('Resume the workout to swap or skip.');
  await sheet.getByRole('button', { name: /close/i }).click();
  await page.getByRole('button', { name: 'Resume workout' }).first().click();
  await expect.poll(() => Boolean(state.workout.pausedAt)).toBe(false);
  await page.getByRole('button', { name: 'This hurts' }).click();
  await sheet.getByRole('button', { name: 'Swap exercise' }).click();
  const picker = page.getByRole('dialog', { name: 'Replace exercise' });
  await picker.getByRole('button', { name: /Lying Leg Curl/ }).click();
  await picker.getByRole('button', { name: 'Replace with Lying Leg Curl' }).click();
  await expect(page.getByRole('heading', { name: 'Lying Leg Curl', level: 2 })).toBeVisible();
  expect(state.workout.exerciseIds).toEqual(['legcurl', 'row', 'plank']);
});
test('Coach shows last week in brief with one change and its reason, and nothing for a new account', async ({ page }, info) => {
  await fixture(page);
  await page.clock.setFixedTime(new Date('2026-12-27T08:00:00Z'));
  const day = (name, index) => ({ label: name.slice(0, 3), name, index, title: 'Push', focus: null, isWorkoutDay: index < 2, exercises: [] });
  await page.route('**/coach/plan', route => route.fulfill({ headers, json: { libraryReady: true, duration: '30 min', sets: '3 x 10', days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map(day) } }));
  let records = [];
  await page.route('**/api/workouts?*', route => route.fulfill({ headers, json: records }));
  await page.goto('/coach');
  await expect(page.getByRole('region', { name: 'This week' })).toBeVisible();
  const options = page.getByRole('button', { name: /^Workout options/ });
  await options.click();
  await expect(page.getByRole('button', { name: /^Edit day/ })).toBeVisible();
  await expect(page.getByText('Weekly check-in')).toHaveCount(0);
  const at = date => `${date}T04:00:00.000Z`;
  records = ['2026-12-16', '2026-12-14', '2026-12-08'].map(date => ({ _id: date, status: 'completed', startedAt: at(date), endedAt: at(date), exerciseIds: ['row'], exercises: [{ exerciseId: 'row', name: 'Dumbbell row', equipment: 'Dumbbells', sets: 1 }], sets: [{ setId: 'row:0', exerciseId: 'row', setIndex: 0, reps: 10, status: 'completed', source: 'manual', setType: 'normal' }] }));
  // The diet plan keeps protein as a share of calories: 30% of 2000 kcal is 150 g.
  await page.route('**/api/nutrition', route => route.fulfill({ headers, json: { water: [], dietaryPlan: { goal: 'Maintenance', calories: 2000, protein: 30, carbs: 40, fat: 30 }, meals: ['14', '15', '16'].map(date => ({ id: date, date: `2026-12-${date}`, name: 'Rice', meal: 'Lunch', calories: 1800, protein: 60, carbs: 200, fats: 40 })) } }));
  await page.evaluate(() => { for (const key of Object.keys(localStorage)) if (key.includes('cache')) localStorage.removeItem(key); });
  await page.reload();
  await options.click();
  const card = page.getByRole('region', { name: 'Weekly check-in' });
  await expect(card).toContainText('Add a protein food to one meal a day');
  await expect(card.getByText('You averaged')).toBeHidden();
  await card.getByRole('heading', { name: 'Weekly check-in' }).click();
  await expect(card).toContainText('Dec 14 to Dec 20');
  await expect(card).toContainText('2 workouts, 2 sets');
  await expect(card).toContainText('No camera-tracked reps');
  await expect(card).toContainText('You averaged 60 g of your 150 g target on the 3 days you logged food.');
  for (const width of [390, 320]) { await page.setViewportSize({ width, height: 844 }); expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true); }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: info.outputPath('check-in.png') });
});
test('working sets save effort on the RPE or RIR scale; warm-ups have no effort', async ({ page }) => {
  const state = await fixture(page);
  await resume(page);
  await openExercise(page, 'Dumbbell Row');
  await page.getByRole('button', { name: 'Add effort, set 1' }).click();
  const effort = page.getByRole('region', { name: 'Effort', exact: true });
  await effort.getByRole('button', { name: 'RPE 8', exact: true }).click();
  await effort.getByRole('button', { name: 'RIR', exact: true }).click();
  await expect(effort.locator('output')).toHaveText('RIR 2');
  await effort.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(page.getByRole('button', { name: 'RIR 2, set 1' })).toBeVisible();
  await page.getByRole('button', { name: 'Log set 1', exact: true }).click();
  await expect.poll(() => state.workout.sets.find(row => row.setId === 'row:0')?.rpe).toBe(8);
  await openExercise(page, 'Dumbbell Row');
  await chip(page, 1).click();
  await expect(page.getByRole('button', { name: 'RIR 2, set 1' })).toBeVisible();
  await page.getByRole('button', { name: /^Set type for set 1:/ }).click();
  await page.getByRole('radiogroup', { name: 'Set 1 type' }).getByRole('radio', { name: /Warm-up/ }).click();
  await expect(page.getByRole('button', { name: 'RIR 2, set 1' })).toHaveCount(0);
});
test('manual redesign supports numeric keypad, ordinary added sets and persistent names', async ({ page }) => {
  const state = await fixture(page);
  await resume(page);
  await openExercise(page, 'Dumbbell Row');
  const weight = page.getByLabel('Weight (lbs), set 1');
  await expect(weight).toBeVisible();
  await weight.click();
  const keypad = page.getByRole('region', { name: 'Weight', exact: true });
  await keypad.getByRole('button', { name: '2', exact: true }).click();
  await keypad.getByRole('button', { name: '0', exact: true }).click();
  await keypad.getByRole('button', { name: 'kg', exact: true }).click();
  await expect(keypad.locator('output')).toContainText('9.07');
  await keypad.getByRole('button', { name: 'lbs', exact: true }).click();
  await expect(keypad.locator('output')).toContainText('20');
  await keypad.getByRole('button', { name: 'kg', exact: true }).click();
  await keypad.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(page.getByLabel('Weight (kg), set 1')).toHaveValue('9.07');
  await page.getByLabel('Reps, set 1', { exact: true }).click();
  const reps = page.getByRole('region', { name: 'Reps', exact: true });
  await expect(reps.getByRole('button', { name: 'kg', exact: true })).toHaveCount(0);
  await page.keyboard.type('8e.-');
  await reps.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(page.getByLabel('Reps, set 1', { exact: true })).toHaveValue('8');
  await page.getByRole('button', { name: 'Add set', exact: true }).click();
  await chip(page, 2).click();
  await expect(page.getByRole('button', { name: /^Set type for set 2:/ })).toHaveAttribute('data-set-type', 'normal');
  expect(state.workout.exercises.find(row => row.exerciseId === 'row').sets).toBe(2);
  await page.getByRole('button', { name: 'Log set 2', exact: true }).click();
  await expect.poll(() => state.workout.sets.find(row => row.setId === 'row:1')?.setType).toBe('normal');
  await openExercise(page, 'Dumbbell Row');
  await sessionMenu(page, 'Rename workout');
  const renameWorkout = page.getByRole('dialog', { name: 'Rename workout' });
  await renameWorkout.getByLabel('Workout session name').fill('Strength Day');
  await renameWorkout.getByRole('button', { name: 'Save name', exact: true }).click();
  await expect(renameWorkout).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Strength Day' })).toBeVisible();
  await options(page, 'Dumbbell Row');
  await page.getByRole('button', { name: 'Rename exercise', exact: true }).click();
  const renameExercise = page.getByRole('dialog', { name: 'Rename exercise' });
  // The rename sheet sits at the bottom of the screen, above the keyboard area, with Cancel and Save side by side.
  const sheet = await renameExercise.boundingBox(), viewport = page.viewportSize();
  expect(Math.round(sheet.y + sheet.height)).toBeGreaterThanOrEqual(viewport.height - 2);
  await expect(renameExercise.getByRole('button', { name: 'Cancel', exact: true })).toBeVisible();
  await renameExercise.getByLabel('Name', { exact: true }).fill('My Row');
  await page.getByRole('button', { name: 'Save name', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'My Row', level: 2 })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Strength Day' })).toBeVisible();
  await chip(page, 2).click();
  await expect(page.getByRole('button', { name: /^Set type for set 2:/ })).toHaveAttribute('data-set-type', 'normal');
  for (const viewport of [{ width: 375, height: 812 }, { width: 812, height: 375 }]) {
    await page.setViewportSize(viewport);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});
// Workouts no longer offer camera tracking (docs/checklist.md); re-enable with the entry point.
test.skip('PoseTracker options in an active workout preserve manual draft values',async({page})=>{
  const state=await fixture(page);await resume(page);
  await page.getByLabel('Reps, set 1',{exact:true}).fill('17');
  await page.route('**/exercises/push',route=>route.fulfill({json:{_id:'push',name:'Push-up',equipments:['bodyweight'],targetMuscles:['pectorals'],instructions:['Bend elbows']},headers}));
  await page.route('**/pose-tracker/exercises/push',route=>route.fulfill({status:503,json:{message:'Configuration service offline'},headers}));
  await page.getByRole('button',{name:'PoseTracker options for Push-up',exact:true}).click();
  await expect(page.getByRole('region',{name:'PoseTracker exercise tracking'})).toBeVisible();
  await page.getByRole('button',{name:'Back to exercise',exact:true}).click();
  await expect(page.getByLabel('Reps, set 1',{exact:true})).toHaveValue('17');expect(state.workout.sets).toHaveLength(0);
});
test('manual logging converts pounds to kilograms and starts rest after saving', async ({ page }) => {
  const state = await fixture(page, { autoEndRest: false });
  await resume(page);
  await page.getByRole('button', { name: 'Log set 1', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Rest time' })).toBeVisible();
  const timer = page.getByRole('timer', { name: 'Rest time remaining' });
  const before = await timer.textContent();
  await page.getByRole('button', { name: /^\+15 s/ }).click();
  await expect(timer).not.toHaveText(before);
  await expect(page.getByRole('region', { name: 'Rest time' }).getByText(/How did .* feel\?/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Skip rest' }).click();
  await page.getByRole('button', { name: 'Log set 2', exact: true }).click();
  // Finishing an exercise adds one safety line; the "How did it feel?" form waits in the report.
  await expect(page.getByRole('region', { name: 'Rest time' })).toContainText('Push-Up done. Stop if you feel chest pain, dizziness or sharp joint pain.');
  await expect(page.getByText(/How did .* feel\?/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Skip rest' }).click();
  await chooseUnit(page, 'lbs');
  await page.getByLabel('Weight (lbs), set 1').fill('22.0462');
  await page.getByRole('button', { name: 'Log set 1', exact: true }).click();
  await expect.poll(() => state.workout.sets.find(set => set.exerciseId === 'row')?.loadKg).toBeCloseTo(10, 2);
  expect(state.workout.sets.find(set => set.exerciseId === 'row')).toMatchObject({ loadValue: 22.0462, loadUnit: 'lbs' });
  await expect(page.getByRole('timer', { name: 'Rest time remaining' })).toBeVisible();
  // Taking off more than is left ends the rest.
  for (let taps = 0; taps < 8 && await page.getByRole('timer', { name: 'Rest time remaining' }).isVisible(); taps++) await page.getByRole('button', { name: /^−15 s/ }).click();
  await expect(page.getByRole('region', { name: 'Rest time' })).not.toBeVisible();
});
test('manual session saves set type, exercise order and per-exercise rest', async ({ page }) => {
  const state = await fixture(page);
  await resume(page);
  await page.getByRole('button', { name: /^Set type for set 1:/ }).click();
  await page.getByRole('radiogroup', { name: 'Set 1 type' }).getByRole('radio', { name: /Warm-up/ }).click();
  await page.getByRole('button', { name: 'Log set 1', exact: true }).click();
  await expect.poll(() => state.workout.sets[0]?.setType).toBe('warmup');
  await options(page, 'Dumbbell Row');
  await page.getByRole('button', { name: 'Move up' }).click();
  await expect.poll(() => state.workout.exerciseIds).toEqual(['row', 'push', 'plank']);
  await page.getByRole('button', { name: 'Increase between sets rest for Dumbbell Row' }).click();
  await expect.poll(() => state.workout.exercises.find(item => item.exerciseId === 'row')?.restBetweenSets).toBe(105); // 90 s default + 15
  await page.getByRole('button', { name: 'Remove exercise', exact: true }).click();
  await page.getByRole('dialog', { name: 'Remove this exercise?' }).getByRole('button', { name: 'Remove exercise' }).click();
  await expect.poll(() => state.workout.exerciseIds).toEqual(['push', 'plank']);
  await openExercise(page, 'Push-up');
  await page.reload();
  await chip(page, 1).click();
  await expect(page.getByRole('button', { name: /^Set type for set 1:/ })).toHaveAttribute('data-set-type', 'warmup');
  await openList(page);
  await expect(page.getByRole('button', { name: 'View Dumbbell Row' })).toHaveCount(0);
});
test('report saves a shareable workout card image', async ({ page }, info) => {
  const state = await fixture(page);
  await resume(page);
  await openExercise(page, 'Dumbbell Row');
  await page.getByLabel('Reps, set 1', { exact: true }).fill('8');
  await page.getByRole('button', { name: 'Log set 1', exact: true }).click();
  await expect.poll(() => state.workout.sets.length).toBe(1);
  await sessionMenu(page, 'End workout');
  await page.getByRole('button', { name: 'Save and end workout' }).click();
  await expect(page.getByRole('heading', { name: 'Workout report' })).toBeVisible();
  await page.getByRole('button', { name: 'Share', exact: true }).click();
  const sheet = page.locator('dialog.pq-sheet');
  await expect.poll(() => sheet.getByRole('img', { name: 'Preview of the image to share' }).evaluate(image => image.naturalHeight).catch(() => 0), { timeout: 15_000 }).toBe(1920);
  await sheet.getByRole('button', { name: 'Post', exact: true }).click();
  await expect.poll(() => sheet.getByRole('img', { name: 'Preview of the image to share' }).evaluate(image => image.naturalHeight).catch(() => 0), { timeout: 15_000 }).toBe(1350);
  const download = page.waitForEvent('download');
  await sheet.getByRole('button', { name: 'Save', exact: true }).click();
  const file = await download;
  await file.saveAs(info.outputPath('workout-card.png'));
  expect(file.suggestedFilename()).toMatch(/^PhysiqueQuest-workout-\d{4}-\d{2}-\d{2}-post\.png$/);
  const bytes = await (await file.createReadStream()).toArray();
  expect(Buffer.concat(bytes).subarray(1, 4).toString()).toBe('PNG');
  await expect(sheet.getByText('Your image is downloading.')).toBeVisible();
});
test('lost completion response recovers the completed report',async({page})=>{
  const state=await fixture(page,{loseCompletionReply:true});
  await resume(page);
  await sessionMenu(page, 'End workout');
  await page.getByRole('button',{name:'Save and end workout'}).click();
  await expect(page.getByRole('heading',{name:'Workout report'})).toBeVisible();
  expect(state.workout.status).toBe('completed');
});
test('report shows in-session exercise answers instead of asking again and saves an overall rating', async ({ page }, info) => {
  await fixture(page);
  let saved = null;
  await page.route('**/api/feedback/session/routine-1', route => route.fulfill({ headers, json: { exercises: [{ exercise: 'Push-up', rpe: 7, difficulty: 'just_right', enjoyment: 4, painLocations: [] }], session: null } }));
  await page.route('**/api/feedback/session', route => { if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers }); saved = route.request().postDataJSON(); return route.fulfill({ headers, json: { saved: true } }); });
  await resume(page);
  await sessionMenu(page, 'End workout');
  await page.getByRole('button', { name: 'Save and end workout' }).click();
  await expect(page.getByRole('heading', { name: 'Workout report' })).toBeVisible();
  const breakdown = page.getByRole('region', { name: 'Confirmed results' });
  await breakdown.getByRole('heading', { name: 'Push-Up' }).click();
  await expect(page.getByText('Effort 7/10 · Just right · Enjoyment 4/5')).toBeVisible();
  await expect(page.getByText('How did Push-Up feel?')).toHaveCount(0);
  await breakdown.getByRole('heading', { name: 'Plank' }).click();
  await expect(page.getByText('How did Plank feel?')).toBeVisible();
  // The rating is on the page: a star saves at once, tags and a comment follow, and leaving is one tap without a pop-up.
  const rating = page.getByRole('region', { name: 'How was this session overall?' });
  await rating.getByRole('radio', { name: /^4 stars/ }).check();
  await expect.poll(() => saved).toEqual({ sessionRef: 'routine-1', rating: 4, tags: [] });
  await rating.getByRole('button', { name: 'Too long' }).click();
  await rating.getByPlaceholder(/What should change next time/).fill('Shorter rests please');
  await page.screenshot({ path: info.outputPath('session-feedback.png') });
  await rating.getByRole('button', { name: 'Send feedback' }).click();
  await expect.poll(() => saved).toEqual({ sessionRef: 'routine-1', rating: 4, tags: ['too_long'], notes: 'Shorter rests please' });
  await expect(rating.getByRole('button', { name: 'Feedback saved' })).toBeVisible();
  // A comment that was typed but not sent goes out with Done.
  await rating.getByPlaceholder(/What should change next time/).fill('Longer rests please');
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(page).toHaveURL(/\/home$/);
  await expect.poll(() => saved.notes).toBe('Longer rests please');
});
test('conflict recovery adopts the server pause state',async({page})=>{
  await fixture(page,{conflict:true,pauseConflict:true});
  await resume(page);
  await page.getByRole('button',{name:'Log set 1',exact:true}).click();
  await expect(page.getByRole('button',{name:'Log set 1',exact:true})).toBeDisabled();
  await expect(page.getByRole('button',{name:'Resume workout',exact:true})).toBeVisible();
});
test('malformed and other-account drafts do not replace confirmed state',async({page})=>{
  await fixture(page);
  await resume(page);
  await page.getByLabel('Reps, set 1',{exact:true}).fill('99');
  const key=await page.evaluate(()=>{
    const key=Object.keys(localStorage).find(key=>key.startsWith('physiquequest-workout-draft:'));
    localStorage.setItem(key.replace(':routine-user:',':other-user:'),localStorage.getItem(key).replaceAll('99','77'));
    return key;
  });
  // The app saves this account's draft again as the page closes, so corrupt it just before the next load.
  await page.addInitScript(key=>localStorage.setItem(key,'{broken'),key);
  await page.reload();
  // The active-session route now restores its workout directly on reload; a lost draft also forgets the warm-up.
  await skipWarmup(page);
  await expect(page.getByLabel('Reps, set 1',{exact:true})).toHaveValue('12');
});
const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
for (const refuseForm of [false, true]) test(`a camera set reports form rep by rep and saves the camera's count beside the corrected one${refuseForm ? ', also on a server without form reports' : ''}`, async ({ page }, info) => {
  await page.setViewportSize({ width: 360, height: 804 });
  const state = await fixture(page, { camera: true, refuseForm }), day = 24 * 60 * 60 * 1000;
  const past = (days, clean) => { const at = new Date(Date.now() - days * day).toISOString(); return { _id: `past-${days}`, status: 'completed', startedAt: at, endedAt: at, exerciseIds: ['BJ0Hz5L'], sets: [0, 1].map(setIndex => ({ setId: `BJ0Hz5L:${setIndex}`, exerciseId: 'BJ0Hz5L', setIndex, reps: 10, detectedReps: 10, loadKg: 20, loadValue: 20, loadUnit: 'kg', status: 'completed', source: 'manual', form: { full: clean, short: 10 - clean, clean, flagged: [] } })) }; };
  await page.route('**/api/workouts?*', route => route.fulfill({ headers, json: [past(6, 10), past(3, 6)] }));
  await page.addInitScript(() => { if (!sessionStorage.getItem('camera-draft')) { sessionStorage.setItem('camera-draft', '1'); localStorage.setItem('physiquequest-camera-tracking-consent-3', '1'); } });
  await page.goto('/coach');
  await page.evaluate(() => { const key = Object.keys(localStorage).find(name => name.startsWith('physiquequest-workout-draft:')); const make = value => ({ selected: 0, values: {}, ...value, camera: true, warmedUp: true }); if (key) localStorage.setItem(key, JSON.stringify(make(JSON.parse(localStorage.getItem(key))))); else for (const base of [location.origin + '/api', '/api', '']) localStorage.setItem(`physiquequest-workout-draft:${base}:routine-user:routine-1`, JSON.stringify(make({}))); });
  await page.reload();
  await openSaved(page);
  const go = page.getByRole('button', { name: 'Resume workout', exact: true });
  if (await go.waitFor({ timeout: 3000 }).then(() => true, () => false)) await go.click();
  await expect(page.getByText(/You hit all your reps, but the camera flagged 8 of 20, mostly cut short/)).toBeVisible();
  await page.evaluate(() => { window.ReactNativeWebView = { postMessage() {} }; });
  await page.getByRole('button', { name: 'Track set 1' }).click();
  await page.waitForTimeout(300);
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('physiquequest-posetracker-closed', { detail: { completeReps: 10, partialReps: 1, durationSeconds: 40, holdMs: null, issues: [{ id: 'torso_swing', count: 1 }, { id: 'depth', count: 1 }], form: { full: 10, short: 1, clean: 9, flagged: [{ rep: 4, issues: ['torso_swing'] }, { rep: 9, issues: ['depth'] }] } } })));
  await expect(page.getByText('9 of 11 clean.')).toBeVisible();
  await expect(page.locator('.wo-form li')).toHaveText(['Rep 4body swinging', 'Rep 9cut short']);
  await page.locator('.wo-track-result').scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath('form-report.png'), animations: 'disabled' });
  await page.getByLabel('Reps, set 1', { exact: true }).fill('10');
  await page.getByRole('button', { name: 'Log set 1', exact: true }).click();
  await expect.poll(() => state.workout.sets.length).toBe(1);
  expect(state.workout.sets[0]).toMatchObject({ reps: 10, detectedReps: 11, ...(refuseForm ? {} : { form: { clean: 9 } }) });
  expect('form' in state.workout.sets[0]).toBe(!refuseForm);
});
test('an exercise typed in a note has a demo, and the camera counts its warm-up sets and working sets', async ({ page }, info) => {
  const state = await fixture(page, { camera: 'note', warmupSets: true, autoEndRest: false });
  await page.route('**/api/pose-tracker/exercises/**', route => route.fulfill({ status: 404, headers, json: { message: 'Not found' } }));
  await page.addInitScript(() => localStorage.setItem('physiquequest-camera-tracking-consent-3', '1'));
  await page.goto('/coach');
  await page.evaluate(() => { const key = Object.keys(localStorage).find(name => name.startsWith('physiquequest-workout-draft:')) ?? `physiquequest-workout-draft:${location.origin}/api:routine-user:routine-1`; localStorage.setItem(key, JSON.stringify({ selected: 0, values: {}, camera: true, warmedUp: true })); });
  await page.reload();
  await openSaved(page);
  const go = page.getByRole('button', { name: 'Resume workout', exact: true });
  if (await go.waitFor({ timeout: 3000 }).then(() => true, () => false)) await go.click();
  await page.getByRole('button', { name: 'Watch demo' }).click();
  await expect(page.getByRole('dialog', { name: 'Overhand Dumbbell Row' }).locator('.lx-guide-media img')).toHaveAttribute('src', /dumbbell-bent-over-row\.webp$/);
  await expect(page.getByRole('dialog', { name: 'Overhand Dumbbell Row' }).getByRole('listitem').first()).toBeVisible();
  await page.screenshot({ path: info.outputPath('note-demo.png') });
  await page.keyboard.press('Escape');
  await page.evaluate(() => { window.sent = []; window.ReactNativeWebView = { postMessage: text => window.sent.push(JSON.parse(text)) }; });
  await page.getByLabel('Weight (lbs), warm-up set 1').fill('20');
  await warmupFits(page, info, 'camera');
  await page.getByRole('button', { name: 'Track warm-up' }).click();
  await expect.poll(() => page.evaluate(() => window.sent.find(row => row.type === 'posetracker-native-start'))).toMatchObject({ pattern: 'horizontal_pull', set: { label: 'Warm-up 1 of 2', targetReps: 8 } });
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('physiquequest-posetracker-closed', { detail: { completeReps: 8, partialReps: 0, durationSeconds: 20, holdMs: null, issues: [] } })));
  await page.screenshot({ path: info.outputPath('warmup-camera.png') });
  await page.getByRole('button', { name: 'Save warm-up' }).click();
  await expect(page.getByRole('region', { name: 'Rest time' })).toContainText('Warm-up set 2');
  await page.getByRole('button', { name: 'Skip rest' }).click();
  await page.getByRole('button', { name: /^Set 1/ }).first().click();
  await expect(page.getByRole('button', { name: 'Track set 1' })).toBeVisible();
  expect(state.workout.sets).toHaveLength(0);
});
async function warmupFits(page, info, name) {
  for (const [width, height, large] of [[320, 568, false], [360, 800, true]]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(on => { document.documentElement.dataset.largeText = String(on); document.documentElement.style.fontSize = on ? '20.8px' : ''; }, large);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await expect(page.getByRole('button', { name: /^Log warm-up set/ })).toBeInViewport();
    await page.screenshot({ path: info.outputPath(`${name}-${width}.png`), animations: 'disabled' });
  }
  await page.evaluate(() => { document.documentElement.dataset.largeText = 'false'; document.documentElement.style.fontSize = ''; });
}
async function fixture(page, { fail = false, conflict = false, failComplete = false, delaySave = 0, loseCompletionReply = false, pauseConflict = false, stale = false, staleActive = false, autoEndRest = true, transientReads = false, smith = false, camera = false, refuseForm = false, warmupSets = false } = {}) {
  // Most tests are about working sets; the warm-up sets have their own.
  if (!warmupSets) await page.addLocatorHandler(page.locator('button:enabled', { hasText: 'Skip warm-up sets' }), skip => skip.click());
  if (autoEndRest) await page.addLocatorHandler(page.getByRole('region', { name: 'Rest time' }), async rest => { await rest.getByRole('button', { name: 'Skip rest' }).click(); });
  const exercises = [{ exerciseId: 'push', name: 'Push-up', equipment: 'Bodyweight', prescription: '2 × 12', sets: 2 }, { exerciseId: 'row', name: 'Dumbbell row', equipment: 'Dumbbells', prescription: '1 × 10', sets: 1 }, { exerciseId: 'plank', name: 'Plank', equipment: 'Bodyweight', prescription: '1 × 45 s', sets: 1 }];
  if (smith) exercises[1] = { exerciseId: 'row', name: 'Smith machine bench press', equipment: 'Smith machine', prescription: '1 × 10', sets: 1 };
  if (camera) exercises.splice(0, 3, { ...(camera === 'note' ? { exerciseId: 'note-pull-1-overhand-dumbbell-row', name: 'Overhand Dumbbell Row' } : { exerciseId: 'BJ0Hz5L', name: 'dumbbell bent over row' }), equipment: 'Dumbbell', prescription: '2 × 10', sets: 2 });
  let workout = { _id: 'routine-1', exerciseIds: exercises.map(e => e.exerciseId), exercises, sets: [], revision: 0, startedAt: new Date(Date.now() - (stale ? 678091000 : 0)).toISOString(), status: 'active', pausedSeconds: 0 };
  let failNext = fail, conflictNext = conflict;
  const reads = { profile: 0, nutrition: 0 };
  await page.context().addInitScript(() => { localStorage.setItem('physiquequest-auth', JSON.stringify({ id: 'routine-user', token: 'test-token' })); sessionStorage.setItem('pq-whats-new-shown', '1'); });
  await page.context().route('**/api/**', async route => {
    const request = route.request(), path = new URL(request.url()).pathname;
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    let json = {};
    const resource = path.endsWith('/profile') ? 'profile' : path.endsWith('/nutrition') ? 'nutrition' : null;
    if (resource && request.method() === 'GET') {
      reads[resource]++;
      if (transientReads && reads[resource] === 1) return route.fulfill({ status: 500, headers, json: { message: 'Temporary error' } });
    }
    if (path.endsWith('/auth/session/migrate') || path.endsWith('/auth/session/refresh')) json = { access_token: 'test-token', expires_in: 3600, user: { id: 'routine-user', name: 'Student', email: 'student@example.test', emailVerified: true } };
    if (path.endsWith('/profile')) json = { name: 'Student', equipment: ['Dumbbells'], days: ['Monday'], duration: '30 min' };
    if (path.endsWith('/nutrition')) json = { meals: [], water: [] };
    if (path.endsWith('/settings')) json = { values: { threshold: 30 } };
    if (path.endsWith('/coach/plan')) json = { days: [], libraryReady: true };
    if (path.endsWith('/auth/me')) json = { role: 'user' };
    if (path.endsWith('/workouts/active')) json = staleActive ? { ...workout, status: 'active' } : workout.status === 'active' ? workout : null;
    if (path.endsWith('/workouts/routine-1')) json = workout;
    if (path.endsWith('/pause')) { const data = request.postDataJSON(); workout = { ...workout, pausedAt: data.paused ? data.occurredAt : null, revision: workout.revision + 1 }; json = workout; }
    if (path.endsWith('/sets')) {
      if(delaySave) await new Promise(resolve=>setTimeout(resolve,delaySave));
      if (failNext) { failNext = false; return route.fulfill({ status: 503, headers, json: { message: 'Set save unavailable. Retry.' } }); }
      if (conflictNext) { conflictNext = false; workout.revision++; if(pauseConflict)workout.pausedAt=new Date().toISOString(); return route.fulfill({ status: 409, headers, json: { message: 'Workout changed. Reload.' } }); }
      const data = request.postDataJSON();
      if (refuseForm && data.result.form) return route.fulfill({ status: 400, headers, json: { message: ['result.property form should not exist'] } });
      if (data.expectedRevision !== workout.revision) return route.fulfill({ status: 409, headers, json: { message: 'Revision conflict' } });
      workout = { ...workout, sets: [...workout.sets.filter(s => s.setId !== data.result.setId), data.result], revision: workout.revision + 1 }; json = workout;
    }
    if (path.endsWith('/routine')) { const data = request.postDataJSON(); const saved = workout.exercises; workout = { ...workout, routineName: data.routineName ?? workout.routineName, exercises: data.exercises.map(item => ({ ...saved.find(row => row.exerciseId === item.exerciseId), ...item })), exerciseIds: data.exercises.map(item => item.exerciseId), revision: workout.revision + 1 }; json = workout; }
    if (path.endsWith('/cancel')) { workout = { ...workout, status: 'cancelled' }; json = { cancelled: true }; }
    if (path.endsWith('/complete')) { if(failComplete){failComplete=false;return route.fulfill({status:503,headers,json:{message:'Completion unavailable. Retry.'}});}workout = { ...workout, ...request.postDataJSON(), status: 'completed' }; if(loseCompletionReply){loseCompletionReply=false;return route.fulfill({status:503,headers,json:{message:'Response lost'}});}json = workout; }
    return route.fulfill({ headers, json });
  });
  return { get workout() { return workout; }, replace: next => { workout = next; }, reads };
}
test('profile and nutrition reads recover from a temporary server error', async ({ page }) => {
  const state = await fixture(page, { transientReads: true });
  await page.goto('/scan');
  await expect.poll(() => state.reads.profile).toBeGreaterThanOrEqual(2);
  await expect.poll(() => state.reads.nutrition).toBeGreaterThanOrEqual(2);
  await expect(page.getByRole('heading', { name: 'Food', exact: true })).toBeVisible();
});
test('Phiq keeps data sharing optional, collapses sources and clears its conversation', async ({ page }) => {
  page.on('dialog', d => void d.accept());
  await fixture(page);
  const requests = [];
  let refreshOnce = true;
  await page.route('**/api/chat', route => {
    requests.push(route.request().postDataJSON());
    if (refreshOnce) { refreshOnce = false; return route.fulfill({ status: 401, headers, json: { message: 'Refresh session' } }); }
    const personal = route.request().postDataJSON().includePersonalData;
    return route.fulfill({ json: { reply: personal ? 'Your saved workouts are available.\n\nSources: Your workouts. Your saved goals and preferences.' : 'Coach supports manual set logging.', sources: [{ id: personal ? 'workouts' : 'coach', label: personal ? 'Your workouts' : 'Coach guide' }], privacy: { personalDataIncluded: personal, historyStored: false, provider: 'self-hosted' } }, headers });
  });
  await page.goto('/coach');
  const launcher = page.getByRole('button', { name: 'Ask Phiq' });
  await launcher.click();
  const dialog = page.getByRole('dialog', { name: 'Phiq' });
  await expect(dialog).toBeVisible();
  const input = dialog.getByLabel('Ask Phiq a question');
  const consent = dialog.getByRole('checkbox', { name: 'Use my saved fitness data' });
  for (const size of [{ width: 320, height: 568 }, { width: 390, height: 844 }, { width: 1440, height: 900 }]) {
    await page.setViewportSize(size);
    const box = await dialog.boundingBox();
    expect(box.height).toBeGreaterThanOrEqual(size.height * .8 - 1);
    expect(box.y).toBeGreaterThanOrEqual(0);
    await expect(input).toBeInViewport();
  }
  await dialog.getByText('What can Phiq access?', { exact: true }).click();
  await expect(dialog.locator('.phiq-access-details p')).toContainText(/may be processed outside PhysiqueQuest/i);
  await dialog.getByText('What can Phiq access?', { exact: true }).click();
  await expect(consent).not.toBeChecked();
  await input.fill('How does Coach work?');
  await dialog.getByRole('button', { name: 'Send message' }).click();
  await expect(dialog.getByText('Coach supports manual set logging.')).toBeVisible();
  await expect(dialog.getByText('Coach guide', { exact: true })).toBeHidden();
  await dialog.getByText('Sources', { exact: true }).click();
  await expect(dialog.getByText('Coach guide', { exact: true })).toBeVisible();
  expect(requests[0].includePersonalData).toBe(false);
  expect(requests[0].page).toBe('/coach');
  // Refreshing the same account must preserve its in-memory conversation.
  await expect(dialog.getByText('How does Coach work?', { exact: true })).toBeVisible();
  await consent.check();
  await expect(dialog.getByText('Coach supports manual set logging.')).toHaveCount(0);
  await input.fill('What workouts have I saved?');
  await dialog.getByRole('button', { name: 'Send message' }).click();
  await expect(dialog.getByText('Your saved workouts are available.')).toBeVisible();
  await expect(dialog.getByText('Your workouts', { exact: true })).toBeHidden();
  expect(requests.at(-1)).toEqual({ messages: [{ role: 'user', text: 'What workouts have I saved?' }], includePersonalData: true, page: '/coach', timezone: expect.any(String) });
  await dialog.getByRole('button', { name: 'Clear chat' }).click();
  await expect(dialog.getByText('Your saved workouts are available.')).toHaveCount(0);
  await page.route('**/api/chat', route => route.fulfill({ status: 503, headers, json: { message: 'Internal model host secret detail' } }));
  await input.fill('How does Scan work?');
  await dialog.getByRole('button', { name: 'Send message' }).click();
  await expect(dialog.getByRole('alert')).toContainText(/unavailable|went wrong|try again/i);
  await expect(dialog.getByText('Internal model host secret detail')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(launcher).toBeFocused();
});
test('Phiq drops an in-flight response when consent changes', async ({ page }) => {
  page.on('dialog', d => void d.accept());
  await fixture(page);
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  let finished;
  const completed = new Promise(resolve => { finished = resolve; });
  const requests = [];
  await page.route('**/api/chat', async route => {
    requests.push(route.request().postDataJSON());
    const first = requests.length === 1;
    if (first) await pending;
    await route.fulfill({ headers, json: { reply: first ? 'Old private response' : 'Fresh guide response', sources: [], privacy: { personalDataIncluded: first, historyStored: false, provider: 'self-hosted' } } });
    finished();
  });
  await page.goto('/coach');
  await page.getByRole('button', { name: 'Ask Phiq' }).click();
  const dialog = page.getByRole('dialog', { name: 'Phiq' });
  const consent = dialog.getByRole('checkbox', { name: 'Use my saved fitness data' });
  await consent.check();
  await dialog.getByLabel('Ask Phiq a question').fill('Show my progress');
  await dialog.getByRole('button', { name: 'Send message' }).click();
  await expect(dialog.getByRole('status')).toContainText('thinking');
  await consent.uncheck();
  release();
  await completed;
  await dialog.getByLabel('Ask Phiq a question').fill('How does Scan work?');
  await dialog.getByRole('button', { name: 'Send message' }).click();
  await expect(dialog.getByText('Fresh guide response')).toBeVisible();
  expect(requests.at(-1)).toEqual({ messages: [{ role: 'user', text: 'How does Scan work?' }], includePersonalData: false, page: '/coach', timezone: expect.any(String) });
  await expect(dialog.getByText('Old private response')).toHaveCount(0);
  await expect(dialog.getByText('Show my progress', { exact: true })).toHaveCount(0);
  await expect(dialog.getByLabel('Ask Phiq a question')).toBeEnabled();
});
test('Phiq resets consent and history when a refreshed session belongs to another account', async ({ page }) => {
  await fixture(page);
  let switched = false; // once the chat request is refused, the refresh answers for somebody else
  await page.route('**/api/auth/session/refresh', route => !switched ? route.fallback() : route.fulfill({ headers, json: { access_token: 'other-token', expires_in: 3600, user: { id: 'other-account', name: 'Other user', email: 'other@example.test', emailVerified: true } } }));
  let calls = 0;
  await page.route('**/api/chat', route => {
    calls++; switched = true;
    return route.fulfill(calls === 1 ? { status: 401, headers, json: { message: 'Refresh session' } } : { headers, json: { reply: 'Late account response', sources: [], privacy: { personalDataIncluded: true, historyStored: false, provider: 'self-hosted' } } });
  });
  await page.goto('/coach');
  const launcher = page.getByRole('button', { name: 'Ask Phiq' });
  await launcher.click();
  const dialog = page.getByRole('dialog', { name: 'Phiq' });
  await dialog.getByRole('checkbox', { name: 'Use my saved fitness data' }).check();
  await dialog.getByLabel('Ask Phiq a question').fill('Private account question');
  await dialog.getByRole('button', { name: 'Send message' }).click();
  await expect(dialog).not.toBeVisible();
  await launcher.click();
  await expect(dialog.getByRole('checkbox', { name: 'Use my saved fitness data' })).not.toBeChecked();
  await expect(dialog.getByText('Private account question', { exact: true })).toHaveCount(0);
  await expect(dialog.getByText('Late account response')).toHaveCount(0);
  expect(calls).toBe(1);
});
test('Phiq cancels waiting, restores the draft and ignores a late response', async ({ page }) => {
  await fixture(page);
  let release, finish;
  const delayed = new Promise(resolve => { release = resolve; });
  const completed = new Promise(resolve => { finish = resolve; });
  await page.route('**/api/chat', async route => {
    await delayed;
    try { await route.fulfill({ headers, json: { reply: 'Old response that should not appear', sources: [] } }); }
    finally { finish(); }
  });
  await page.goto('/coach');
  await page.getByRole('button', { name: 'Ask Phiq' }).click();
  const dialog = page.getByRole('dialog', { name: 'Phiq' });
  const input = dialog.getByLabel('Ask Phiq a question');
  await input.fill('Explain my current workout');
  await dialog.getByRole('button', { name: 'Send message' }).click();
  await expect(dialog.getByRole('status')).toHaveText('Phiq is thinking…');
  const cancelled = page.waitForEvent('requestfailed', { predicate: request => new URL(request.url()).pathname.endsWith('/chat') });
  await dialog.getByRole('button', { name: 'Stop waiting' }).click();
  await cancelled;
  await expect(input).toHaveValue('Explain my current workout');
  await expect(input).toBeEnabled();
  await expect(dialog.getByRole('status')).toContainText('Stopped waiting');
  await expect(dialog.getByRole('alert')).toHaveCount(0);
  release();
  await completed;
  await expect(dialog.getByText('Old response that should not appear', { exact: true })).toHaveCount(0);
});
test('crisis replies offer call buttons for the known numbers only, without sources', async ({ page }) => {
  await fixture(page);
  await page.route('**/api/chat', route => route.fulfill({ headers, json: {
    reply: 'Call 911. NCMH: 1553 or 1800-1888-1553. Not a crisis line: 0917-123-4567, 9110.',
    sources: [{ id: 'system-safety', label: 'Health and safety guidance' }] } }));
  await page.goto('/coach');
  await page.getByRole('button', { name: 'Ask Phiq' }).click();
  const dialog = page.getByRole('dialog', { name: 'Phiq' });
  await dialog.getByLabel('Ask Phiq a question').fill('I want to hurt myself');
  await dialog.getByRole('button', { name: 'Send message' }).click();
  await expect(dialog.getByRole('link')).toHaveCount(3);
  expect(await dialog.getByRole('link').evaluateAll(links => links.map(link => link.getAttribute('href')))).toEqual(['tel:911', 'tel:1553', 'tel:180018881553']);
  for (const link of await dialog.getByRole('link').all()) expect((await link.boundingBox()).height).toBeGreaterThanOrEqual(48);
  await expect(dialog.getByText('Sources', { exact: true })).toHaveCount(0);
  // Once a conversation runs, the data switch stays and the full wording is one tap away.
  const notice = dialog.getByText(/Your questions are sent to our AI service/);
  await expect(dialog.getByRole('checkbox', { name: 'Use my saved fitness data' })).toBeVisible();
  await expect(notice).toBeHidden();
  await dialog.getByRole('button', { name: 'What can Phiq access?' }).click();
  await expect(notice).toBeVisible();
});

for (const path of ['/home', '/coach', '/scan', '/quests', '/me']) {
  test(`Phiq page help sends the current pathname on ${path}`, async ({ page }) => {
    await fixture(page);
    let submitted;
    await page.route('**/api/chat', route => {
      submitted = route.request().postDataJSON();
      return route.fulfill({ headers, json: { reply: 'This page is part of PhysiqueQuest.', sources: [{ id: 'internal-only', label: 'Hidden internal reference' }] } });
    });
    await page.goto(path);
    await page.getByRole('button', { name: 'Ask Phiq' }).click();
    const dialog = page.getByRole('dialog', { name: 'Phiq' });
    await dialog.getByRole('button', { name: 'Explain this page', exact: true }).click();
    await expect(dialog.getByText('This page is part of PhysiqueQuest.', { exact: true })).toBeVisible();
    expect(submitted).toEqual({ messages: [{ role: 'user', text: 'How do I use this page?' }], includePersonalData: false, page: path, timezone: expect.any(String) });
    await expect(dialog.getByText('Hidden internal reference', { exact: true })).toBeHidden();
  });
}
/** Coach's docked button; the paused session it opens has a button with the same name. */
async function openSaved(page) {
  await page.getByRole('button', { name: 'Resume workout', exact: true }).click();
  await page.waitForURL(/\/coach\/session$/);
}
async function resume(page) {
  await page.goto('/coach');
  await openSaved(page);
  await page.getByRole('button', { name: 'Resume workout', exact: true }).click();
  await skipWarmup(page);
}
async function openList(page) {
  const list = page.getByRole('dialog', { name: 'Exercises' });
  if (!await list.isVisible()) await page.getByRole('button', { name: /show all$/ }).click();
  await expect(list).toBeVisible();
}
// One set shows at a time; the others are chips above the main button.
const chip = (page, number) => page.getByRole('group', { name: 'Sets', exact: true }).getByRole('button', { name: new RegExp(`^Set ${number}\\b`) });
async function openExercise(page, name) {
  await openList(page);
  await page.getByRole('button', { name: new RegExp(`^(View|Revisit) ${name}$`, 'i') }).click();
}
// The menu has the options of the open exercise, so open it first.
async function options(page, name) {
  if (!await page.getByRole('heading', { name, level: 2 }).isVisible()) await openExercise(page, name);
  await page.getByRole('button', { name: 'Workout menu' }).click();
  await page.getByRole('button', { name: `Options for ${name}` }).click();
}
async function chooseUnit(page, unit) {
  await page.getByRole('button', { name: 'Workout menu' }).click();
  await page.getByRole('button', { name: /^Options for/ }).click();
  await page.getByRole('group', { name: /^Weight unit for/ }).getByRole('button', { name: unit, exact: true }).click();
  await page.keyboard.press('Escape');
}
// End, discard and rename live in the sticky header's menu.
async function sessionMenu(page, item) {
  await page.getByRole('button', { name: 'Workout menu' }).click();
  await page.getByRole('dialog', { name: 'Workout menu' }).getByRole('button', { name: item }).click();
}
// A fresh session opens on the warm-up step; most tests go straight to logging.
async function skipWarmup(page) {
  const skip = page.getByRole('button', { name: 'Skip warm-up' });
  await expect(skip.or(page.getByRole('region', { name: 'Current exercise' }))).toBeVisible();
  if (await skip.isVisible()) await skip.click();
}
test('account pages support direct links and browser history', async ({ page }) => {
  await fixture(page);
  await page.goto('/me');
  await page.getByRole('button', { name: 'Edit profile' }).click();
  await expect(page).toHaveURL(/\/me\/personal-data$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/me$/);
  await page.goForward();
  await expect(page).toHaveURL(/\/me\/personal-data$/);
  await page.reload();
  await expect(page).toHaveURL(/\/me\/personal-data$/);
  await expect(page.getByText('Personal data', { exact: true }).first()).toBeVisible();
});
test('full routine supports bodyweight, skip/revisit, kg correction, and camera-off completion', async ({ page }, info) => {
  const state = await fixture(page);
  await resume(page);
  await expect(page.getByRole('region', { name: 'Current exercise' })).toBeVisible();
  await openList(page);
  await expect(page.getByRole('button', { name: 'View Dumbbell Row' })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Log set 1', exact: true }).click();
  await page.getByRole('button', { name: 'Log set 2', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Dumbbell Row', level: 2 })).toBeVisible();
  await options(page, 'Dumbbell Row');
  await page.getByRole('button', { name: 'Skip exercise' }).click();
  await openList(page);
  await expect(page.getByRole('button', { name: 'View Plank' })).toHaveAttribute('aria-current', 'step');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Log set 1', exact: true }).click();
  await expect.poll(() => state.workout.sets.find(s => s.exerciseId === 'plank')).toMatchObject({ reps: 0, durationSeconds: 45 });
  await openExercise(page, 'Dumbbell row');
  await chooseUnit(page, 'kg');
  await page.getByLabel('Weight (kg), set 1').fill('20');
  await page.getByRole('button', { name: 'Log set 1', exact: true }).click();
  await chip(page, 1).click();
  await page.getByLabel('Weight (kg), set 1').fill('22.5');
  await page.getByRole('button', { name: 'Update set 1', exact: true }).click();
  expect(state.workout.sets.filter(s => s.exerciseId === 'row')).toHaveLength(1);
  await expect.poll(() => state.workout.sets.find(s => s.exerciseId === 'row').loadKg).toBe(22.5);
  await page.screenshot({ path: info.outputPath('routine-390.png'), animations: 'disabled' });
  await expect(page.locator('.routine-progress')).toContainText('4 of 4');
  // An edit that was never saved is not lost in silence: the sheet names it.
  await chip(page, 1).click();
  await page.getByLabel('Weight (kg), set 1').fill('30');
  await page.getByRole('button', { name: 'Exercise 2 of 3, show all' }).click();
  await page.getByRole('button', { name: 'Revisit Plank' }).click();
  await page.getByRole('button', { name: 'Finish workout', exact: true }).click();
  const unsaved = page.getByRole('dialog', { name: 'Finish workout?' });
  await expect(unsaved).toContainText('You typed values for 1 set without logging it');
  await unsaved.getByRole('button', { name: 'Keep training' }).click();
  await openExercise(page, 'Dumbbell row');
  await chip(page, 1).click();
  await page.getByLabel('Weight (kg), set 1').fill('22.5');
  await page.getByRole('button', { name: 'Update set 1', exact: true }).click();
  await expect(chip(page, 1)).not.toContainText('Not saved');
  // Nothing left to lose: it saves straight away.
  await page.getByRole('button', { name: 'Finish workout', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Workout report' })).toBeVisible();
  await expect(page).toHaveURL(/\/coach\/report$/);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Workout report' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Exercise breakdown' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Workout summary' })).toContainText('Sets logged');
  await expect(page.getByRole('region', { name: 'Confirmed results' })).toContainText('Dumbbell Row');
  await expect(page.getByText(/form analysis|form errors/i)).toHaveCount(0);
  for (const width of [320, 390, 768]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: info.outputPath(`workout-report-${width}.png`), animations: 'disabled' });
  }
});
test('failed save retains input and retry saves once; pause preserves the current draft', async ({ page }) => {
  const state = await fixture(page, { fail: true });
  await resume(page);
  await page.getByLabel('Reps, set 1', { exact: true }).fill('9');
  await page.getByRole('button', { name: 'Log set 1', exact: true }).click();
  await expect(page.getByRole('alert').filter({ hasText: /Something went wrong on our end/ })).toBeVisible();
  await expect(page.getByLabel('Reps, set 1', { exact: true })).toHaveValue('9');
  await page.getByRole('button', { name: 'Pause workout', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Log set 1', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Resume workout', exact: true }).click();
  await page.getByRole('button', { name: 'Log set 1', exact: true }).click();
  expect(state.workout.sets).toHaveLength(1);
  expect(state.workout.sets[0].reps).toBe(9);
});
test('reopen restores server sets and unsaved device inputs; ending early confirms skipped work', async ({ page }) => {
  const state = await fixture(page);
  await resume(page);
  await page.getByRole('button', { name: 'Log set 1', exact: true }).click();
  await page.getByLabel('Reps, set 2', { exact: true }).fill('8');
  const context=page.context();
  await page.close();
  page=await context.newPage();
  await page.goto('/coach');
  await openSaved(page);
  await expect(page.getByLabel('Reps, set 2', { exact: true })).toHaveValue('8');
  await expect(chip(page, 1)).toContainText('12 reps'); // the saved set came back from the server
  await expect(page.getByRole('button', { name: 'Log set 2', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Resume workout', exact: true }).click();
  await sessionMenu(page, 'End workout');
  await expect(page.getByRole('dialog', { name: 'End workout early?' })).toBeVisible();
  await page.getByRole('button', { name: 'Keep training' }).click();
  expect(state.workout.status).toBe('active');
  await sessionMenu(page, 'End workout');
  await page.getByRole('button', { name: 'Save and end workout' }).click();
  await expect(page.getByRole('heading', { name: 'Workout report' })).toBeVisible();
  expect(state.workout.sets.filter(s => s.status === 'completed')).toHaveLength(1);
  expect(state.workout.sets.filter(s => s.status === 'skipped')).toHaveLength(3);
});

test('a denied camera never blocks logging and controls meet phone target sizes', async ({page},info)=>{
  const state=await fixture(page);
  await page.addInitScript(()=>{Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia:async()=>{throw new DOMException('Denied','NotAllowedError');}}});});
  await resume(page);
  for(const width of [320,390,768,1440]){
    await page.setViewportSize({width,height:844});
    for(const button of await page.locator('.routine-session button:visible').all()) { const box=await button.boundingBox();expect(box.height).toBeGreaterThanOrEqual(44); }
    await expect(page.getByLabel('Reps, set 1',{exact:true})).toHaveAttribute('inputmode','none'); // the app's own number pad opens instead
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await page.screenshot({path:info.outputPath(`routine-camera-off-${width}.png`),animations:'disabled'});
  }
  await page.getByRole('button',{name:'Log set 1',exact:true}).click();
  expect(state.workout.sets[0].reps).toBe(12);
});

test('repeated clicks cannot double-save and failed early completion stays recoverable',async({page})=>{
  const state=await fixture(page,{delaySave:250,failComplete:true});
  await resume(page);
  await page.getByRole('button',{name:'Log set 1',exact:true}).dblclick();
  await expect.poll(()=>state.workout.sets.length).toBe(1);
  await sessionMenu(page, 'End workout');
  await page.getByRole('button',{name:'Save and end workout'}).click();
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText(/Something went wrong on our end/);
  expect(state.workout.status).toBe('active');
  await page.getByRole('button',{name:'Save and end workout'}).click();
  await expect(page.getByRole('heading',{name:'Workout report'})).toBeVisible();
  expect(state.workout.sets).toHaveLength(4);
});
test('revision conflicts refresh confirmed state and preserve the draft for explicit retry', async ({ page }) => {
  const state = await fixture(page, { conflict: true });
  await resume(page);
  await page.getByLabel('Reps, set 1', { exact: true }).fill('7');
  await page.getByRole('button', { name: 'Log set 1', exact: true }).click();
  await expect(page.getByRole('alert').filter({ hasText: /Reload|changed/ })).toBeVisible();
  await page.getByRole('button', { name: 'Log set 1', exact: true }).click();
  expect(state.workout.sets[0].reps).toBe(7);
});
test('an abandoned workout older than 24 hours can still end without sending a duration counter', async ({ page }) => {
  const state = await fixture(page, { stale: true });
  await resume(page);
  const request = page.waitForRequest(request => request.url().endsWith('/complete'));
  await sessionMenu(page, 'End workout');
  await page.getByRole('button', { name: 'Save and end workout' }).click();
  expect((await request).postDataJSON()).not.toHaveProperty('durationSeconds');
  await expect(page.getByRole('heading', { name: 'Workout report' })).toBeVisible();
  expect(state.workout.status).toBe('completed');
  expect(state.workout.sets).toHaveLength(4);
});
test('ending a workout clears recovery after report Back and after reload, even with a stale active response', async ({ page }) => {
  await fixture(page, { staleActive: true });
  await resume(page);
  await sessionMenu(page, 'End workout');
  await page.getByRole('button', { name: 'Save and end workout' }).click();
  await expect(page.getByRole('heading', { name: 'Workout report' })).toBeVisible();
  await page.getByRole('button', { name: 'Back to Coach', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Coach', exact: true })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Workout in progress' })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Coach', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Resume workout', exact: true })).toHaveCount(0);
});
test('returning focus removes a workout completed on another screen', async ({ page }) => {
  const state = await fixture(page, { staleActive: true });
  await page.goto('/coach');
  await expect(page.getByRole('button', { name: 'Resume workout', exact: true })).toBeVisible();
  state.workout.status = 'completed';
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.getByRole('button', { name: 'Resume workout', exact: true })).toHaveCount(0);
});

test('saved routine can be logged manually while the WebView is offline', async ({page: desktop}) => {
  const device = process.env.PQ_ANDROID_DEVICE;
  let phone, adb;
  let page = desktop;
  const testApp = 'com.physiquequest.offlineverification';
  if (device) {
    const {execFileSync} = await import('node:child_process');
    const {chromium} = await import('playwright');
    adb = (...args) => execFileSync('adb',['-s',device,...args],{encoding:'utf8'}).trim();
    adb('reverse','tcp:18395','tcp:'+new URL(test.info().project.use.baseURL).port);
    adb('shell','am','start','-W','-n',testApp+'/.OfflineActivity');
    adb('forward','tcp:18394','localabstract:webview_devtools_remote_'+adb('shell','pidof',testApp));
    phone = await chromium.connectOverCDP('http://localhost:18394');
    page = phone.contexts()[0].pages()[0];
  }
  try {
    await fixture(page);
    await page.context().route('**/api/workouts/active',route => route.fulfill({json:null}));
    await page.context().route('**/api/workouts?*',route => route.fulfill({json:[]}));
    await page.context().route('**/api/coach/plan',route => route.fulfill({json:{libraryReady:true, days:[{index:0,name:'Monday',title:'Offline press',isWorkoutDay:true,exercises:[{exerciseId:'press',name:'Press',equipment:'Dumbbells',prescription:'1 × 8',tracking:'Manual'}]}]}}));
    await page.goto(device ? 'http://localhost:18395/coach' : '/coach');
    await expect(page.getByRole('button',{name:'Start workout'})).toBeVisible();
    await page.context().route('**/api/**',route => route.abort('internetdisconnected'));
    await page.context().setOffline(true);
    await page.getByRole('button',{name:'Start workout'}).click();
    await page.getByRole('button',{name:/Log manually/}).click();
    await skipWarmup(page);
    await page.getByLabel('Reps, set 1',{exact:true}).fill('8');
    await page.getByRole('button',{name:'Log set 1',exact:true}).click();
    await page.getByRole('button',{name:'Finish workout'}).click();
    const report = page.getByRole('heading',{name:'Workout report'});
    await expect(report).toBeVisible();
    await expect(page.getByText(/Saved on this device/)).toBeVisible();
    await expect(page.getByText(/8 reps/).first()).toBeVisible();
  } finally {
    if (phone) {
      adb('shell','am','force-stop',testApp);
      await phone.close();
      adb('forward','--remove','tcp:18394');
      adb('reverse','--remove','tcp:18395');
    } else await page.context().setOffline(false);
  }
});

test('the first set starts high on the screen, and starting and leaving take few taps', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const state = await fixture(page, { autoEndRest: false, warmupSets: true });
  const at = new Date(Date.now() - 72 * 60 * 60 * 1000).toISOString();
  const row = { exerciseId: 'row', name: 'Dumbbell row', equipment: 'Dumbbells', prescription: '2 × 10', sets: 2 };
  await page.route('**/api/workouts/active', route => route.fulfill({ headers, json: null }));
  await page.route('**/api/workouts?*', route => route.fulfill({ headers, json: [{ _id: 'previous', status: 'completed', startedAt: at, endedAt: at, exerciseIds: ['row'], sets: [10, 9].map((reps, setIndex) => ({ setId: `row:${setIndex}`, exerciseId: 'row', setIndex, reps, loadKg: 11.3398, loadValue: 25, loadUnit: 'lbs', status: 'completed', source: 'manual', setType: 'normal' })) }] }));
  await page.route('**/api/coach/plan', route => route.fulfill({ headers, json: { libraryReady: true, duration: '30 min', sets: '2 × 10', days: Array.from({ length: 7 }, (_, index) => ({ index, name: `Day ${index}`, title: 'Pull', isWorkoutDay: true, exercises: [{ ...row, tracking: 'Manual' }] })) } }));
  let taps = 0;
  const tap = async name => { taps++; await page.getByRole('button', typeof name === 'string' ? { name, exact: true } : { name }).click(); };
  await page.goto('/coach');
  await tap('Start workout');
  await tap(/^Log manually/);
  await tap('Skip warm-up');
  // Warm-up sets come first, at a share of last time's weight; one tap on Set 1 goes past them.
  await expect(page.getByLabel('Weight (lbs), warm-up set 1')).toHaveValue('15');
  await tap('Skip warm-up sets');
  await expect(page.getByText('Last time 25 lbs for 10.')).toBeVisible();
  expect((await page.getByLabel('Weight (lbs), set 1').boundingBox()).y).toBeLessThan(844 * .45);
  await tap('Log set 1');
  const rest = page.getByRole('region', { name: 'Rest time' });
  await expect(rest).toContainText('Set 2, 25 lbs for 9 reps');
  expect(taps).toBe(5); // Start always asks how to train
  await tap('Skip rest');
  // Warm-ups are over once a working set is logged.
  await expect(page.getByRole('button', { name: /^Warm-up set/ })).toHaveCount(0);
  await expect(chip(page, 1)).toHaveAccessibleName('Set 1: 25 × 10, done');
  taps = 0;
  await tap('Log set 2');
  await expect(page.getByRole('button', { name: 'Finish workout' })).toBeInViewport();
  // Nothing is left to rest for: only the safety line stays.
  await expect(page.getByText('Dumbbell Row done. Stop if you feel chest pain')).toBeVisible();
  await expect(rest).toHaveCount(0);
  await tap('Finish workout');
  await expect(page.getByRole('heading', { name: 'Workout report' })).toBeVisible();
  // Totals read in the unit the sets were logged in, and a short workout in seconds.
  const summary = page.getByRole('region', { name: 'Workout summary' });
  await expect(summary).toContainText('475lbs');
  await expect(summary).toContainText(/Duration\d+sec/);
  await tap('Done');
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(taps).toBe(3); // the last set, Finish, Done
  expect(state.workout.sets).toHaveLength(0); // a new workout lives in this device's journal, not in the fixture's
});
test('a finish that fails without the sheet says so, keeps the workout and can be retried', async ({ page }) => {
  const state = await fixture(page, { failComplete: true });
  await resume(page);
  for (const name of ['Log set 1', 'Log set 2', 'Log set 1', 'Log set 1']) await page.getByRole('button', { name, exact: true }).click();
  await expect(page.locator('.routine-progress')).toContainText('4 of 4');
  const finish = page.getByRole('button', { name: 'Finish workout', exact: true });
  await finish.click();
  await expect(page.getByRole('alert').filter({ hasText: /Something went wrong on our end/ })).toBeInViewport();
  expect(state.workout.status).toBe('active');
  await finish.click();
  await expect(page.getByRole('heading', { name: 'Workout report' })).toBeVisible();
  expect(state.workout.sets).toHaveLength(4);
});
test('the rest screen leads back to the set just logged, keeps counting, and returns to the next exercise', async ({ page }) => {
  const state = await fixture(page, { autoEndRest: false });
  await resume(page);
  await page.getByRole('button', { name: 'Log set 1', exact: true }).click();
  await page.getByRole('button', { name: 'Skip rest' }).click();
  await page.getByRole('button', { name: 'Log set 2', exact: true }).click();
  const rest = page.getByRole('region', { name: 'Rest time' });
  await expect(rest).toContainText('Dumbbell Row'); // the workout has moved on
  await page.getByRole('button', { name: 'Edit last set' }).click();
  await expect(page.getByRole('heading', { name: 'Push-up', level: 2 })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Rest \d:\d\d/ })).toBeVisible();
  await page.getByRole('button', { name: 'Subtract 1 rep' }).click();
  await page.getByRole('button', { name: 'Update set 2', exact: true }).click();
  await expect.poll(() => state.workout.sets.find(set => set.setId === 'push:1').reps).toBe(11);
  await expect(rest).toContainText('Dumbbell Row');
  expect(state.workout.sets).toHaveLength(2);
  // A reported problem belongs to the exercise just done, not to the next one.
  await rest.getByRole('button', { name: 'This hurts' }).click();
  await expect(page.getByRole('dialog', { name: 'Stop. Where does it hurt?' })).toContainText('Push-Up');
});
test('minus and plus change the suggested set in its own unit, and a double tap logs one set and keeps the rest', async ({ page }) => {
  const state = await fixture(page, { autoEndRest: false });
  const at = new Date(Date.now() - 72 * 60 * 60 * 1000).toISOString();
  await page.route('**/api/workouts?*', route => route.fulfill({ headers, json: [{ _id: 'previous', status: 'completed', startedAt: at, endedAt: at, exerciseIds: ['row'], sets: [{ setId: 'row:0', exerciseId: 'row', setIndex: 0, reps: 9, loadKg: 20, loadValue: 20, loadUnit: 'kg', status: 'completed', source: 'manual', setType: 'normal' }] }] }));
  await resume(page);
  await openExercise(page, 'Dumbbell Row');
  await expect(page.getByLabel('Weight (kg), set 1')).toHaveValue('20');
  await page.getByRole('button', { name: 'Subtract 1 rep' }).click();
  await page.getByRole('button', { name: 'Add 1 kg' }).click();
  // Typing used to drop a kilogram exercise back to pounds.
  await expect(page.getByLabel('Weight (kg), set 1')).toHaveValue('21');
  const log = await page.getByRole('button', { name: 'Log set 1', exact: true }).boundingBox();
  await page.mouse.click(log.x + log.width / 2, log.y + log.height / 2);
  await expect(page.getByRole('region', { name: 'Rest time' })).toBeVisible();
  await page.mouse.click(log.x + log.width / 2, log.y + log.height / 2);
  await expect(page.getByRole('region', { name: 'Rest time' })).toBeVisible();
  expect(state.workout.sets).toHaveLength(1);
  expect(state.workout.sets[0]).toMatchObject({ reps: 8, loadValue: 21, loadUnit: 'kg' });
});
const threeSets = (exercise, sets = []) => ({ _id: 'routine-1', exerciseIds: [exercise.exerciseId], exercises: [{ sets: 3, ...exercise }], sets, revision: 0, startedAt: new Date().toISOString(), status: 'active', pausedSeconds: 0 });
test('a changed weight carries to the sets still to do, but not over a typed set, a set type or a saved value', async ({ page }) => {
  const state = await fixture(page);
  const at = new Date(Date.now() - 72 * 60 * 60 * 1000).toISOString();
  const row = { exerciseId: 'row', name: 'Chest press', equipment: 'Machine', prescription: '3 × 10' };
  state.replace({ ...threeSets(row), exercises: [{ ...row, sets: 5 }] });
  await page.route('**/api/workouts?*', route => route.fulfill({ headers, json: [{ _id: 'previous', status: 'completed', startedAt: at, endedAt: at, exerciseIds: ['row'], sets: [10, 9, 8, 8, 8].map((reps, setIndex) => ({ setId: `row:${setIndex}`, exerciseId: 'row', setIndex, reps, loadKg: 55 - setIndex, loadValue: 55 - setIndex, loadUnit: 'kg', status: 'completed', source: 'manual', setType: 'normal' })) }] }));
  await resume(page);
  const weight = number => page.getByLabel(`Weight (kg), set ${number}`);
  const open = async number => { await chip(page, number).click(); return weight(number); };
  await expect(await open(5)).toHaveValue('51');
  await page.getByRole('button', { name: 'Subtract 1 rep' }).click(); // set 5 now has its own typed values
  await open(4);
  await page.getByRole('button', { name: /^Set type for set 4:/ }).click();
  await page.getByRole('radiogroup', { name: 'Set 4 type' }).getByRole('radio', { name: /Drop set/ }).click();
  await open(1);
  // Following the suggestion leaves the lighter sets of last time alone.
  await page.getByRole('button', { name: 'Log set 1', exact: true }).click();
  await expect(await open(2)).toHaveValue('54');
  await weight(2).fill('62.5');
  await page.getByRole('button', { name: 'Log set 2', exact: true }).click();
  await expect(await open(3)).toHaveValue('62.5');
  await expect(page.getByLabel('Reps, set 3', { exact: true })).toHaveValue('8');
  await expect(await open(4)).not.toHaveValue('62.5');
  await expect(await open(5)).toHaveValue('51');
  await expect(await open(1)).toHaveValue('55');
  expect(state.workout.sets.map(set => set.loadValue)).toEqual([55, 62.5]);
});
test('a timed set has minus, plus and typing, and logs the seconds shown', async ({ page }) => {
  const state = await fixture(page);
  await resume(page);
  await openExercise(page, 'Plank');
  const seconds = page.getByLabel('Seconds, set 1', { exact: true });
  await expect(seconds).toHaveValue('45');
  await page.getByRole('button', { name: 'Add 5 seconds' }).click();
  await expect(seconds).toHaveValue('50');
  await seconds.click();
  const pad = page.getByRole('region', { name: 'Seconds', exact: true });
  await pad.getByRole('button', { name: '6', exact: true }).click();
  await pad.getByRole('button', { name: '2', exact: true }).click();
  await pad.getByRole('button', { name: 'Done', exact: true }).click();
  await page.reload();
  await expect(seconds).toHaveValue('62');
  await page.getByRole('button', { name: 'Log set 1', exact: true }).click();
  await expect.poll(() => state.workout.sets[0]?.durationSeconds).toBe(62);
});
test('a barbell squat gets a bar, and a set saved without one keeps its whole weight when corrected', async ({ page }) => {
  const state = await fixture(page);
  state.replace(threeSets({ exerciseId: 'squat', name: 'Barbell squat', equipment: 'Barbell', prescription: '3 × 5' }, [{ setId: 'squat:0', exerciseId: 'squat', setIndex: 0, reps: 5, loadKg: 100, loadValue: 100, loadUnit: 'kg', status: 'completed', source: 'manual', setType: 'normal' }]));
  await resume(page);
  await expect(page.getByRole('button', { name: 'Bar 20 kg' })).toBeVisible();
  await expect(page.getByLabel('Weight (kg), set 2')).toHaveValue('80');
  await chip(page, 1).click();
  await expect(page.getByLabel('Weight (kg), set 1')).toHaveValue('100');
  await expect(page.getByRole('button', { name: 'Bar 20 kg' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Add 1 rep' }).click();
  await page.getByRole('button', { name: 'Update set 1', exact: true }).click();
  await expect.poll(() => state.workout.sets[0].reps).toBe(6);
  expect(state.workout.sets[0].loadKg).toBe(100);
  expect(state.workout.sets[0]).not.toHaveProperty('barWeightKg');
  await page.getByRole('button', { name: 'Log set 2', exact: true }).click();
  await expect.poll(() => state.workout.sets.find(set => set.setId === 'squat:1')).toMatchObject({ loadKg: 100, barWeightKg: 20 });
});
test('typed effort comes back after the app closes before the set is logged', async ({ page }) => {
  await fixture(page);
  await resume(page);
  await page.getByRole('button', { name: 'Add effort, set 1' }).click();
  const effort = page.getByRole('region', { name: 'Effort', exact: true });
  await effort.getByRole('button', { name: 'RPE 8.5', exact: true }).click();
  await effort.getByRole('button', { name: 'Done', exact: true }).click();
  await page.reload();
  await expect(page.getByRole('button', { name: 'RPE 8.5, set 1' })).toBeVisible();
});
test('the report names a new personal best with its lift, and none for a first time', async ({ page }) => {
  await fixture(page);
  const at = new Date(Date.now() - 72 * 60 * 60 * 1000).toISOString();
  await page.route('**/api/workouts?*', route => route.fulfill({ headers, json: [{ _id: 'previous', status: 'completed', startedAt: at, endedAt: at, exerciseIds: ['row'], sets: [{ setId: 'row:0', exerciseId: 'row', setIndex: 0, reps: 9, loadKg: 20, loadValue: 20, loadUnit: 'kg', status: 'completed', source: 'manual', setType: 'normal' }] }] }));
  await resume(page);
  await page.getByRole('button', { name: 'Log set 1', exact: true }).click();
  await openExercise(page, 'Dumbbell Row');
  await page.getByLabel('Weight (kg), set 1').fill('22.5');
  await page.getByRole('button', { name: 'Log set 1', exact: true }).click();
  await page.getByRole('button', { name: 'End workout', exact: true }).click();
  await page.getByRole('button', { name: 'Save and end workout' }).click();
  const best = page.getByRole('region', { name: 'New personal best' });
  await expect(best).toContainText('Dumbbell RowUp from 20 kg22.5 kg');
  await expect(best.getByRole('listitem')).toHaveCount(1);
  await expect(page.getByRole('region', { name: 'Workout summary' })).toContainText('Ended early');
});
test('Start asks how to train every time, whatever was chosen before', async ({ page }) => {
  await fixture(page);
  await page.route('**/api/workouts/active', route => route.fulfill({ headers, json: null }));
  await page.route('**/api/coach/plan', route => route.fulfill({ headers, json: { libraryReady: true, duration: '30 min', sets: '2 × 10', days: Array.from({ length: 7 }, (_, index) => ({ index, name: `Day ${index}`, title: 'Pull', isWorkoutDay: true, exercises: [{ exerciseId: 'BJ0Hz5L', name: 'dumbbell bent over row', equipment: 'Dumbbell', prescription: '2 × 10', tracking: 'Manual' }] })) } }));
  const inApp = () => page.evaluate(() => { window.ReactNativeWebView = { postMessage() {} }; });
  const discard = async () => { await sessionMenu(page, 'Discard workout'); await page.getByRole('dialog', { name: 'Discard workout?' }).getByRole('button', { name: 'Discard workout' }).click(); await expect(page.getByRole('button', { name: 'Start workout' })).toBeEnabled(); };
  await page.goto('/coach');
  await expect(page.getByRole('button', { name: 'Start workout' })).toBeEnabled();
  await inApp();
  await page.getByRole('button', { name: 'Start workout' }).click();
  const sheet = page.getByRole('dialog', { name: 'Choose how to train' });
  await sheet.getByRole('button', { name: /Track with camera/ }).click();
  await skipWarmup(page);
  // Consent is still asked before the camera can start.
  await expect(page.getByRole('checkbox', { name: /I agree to camera tracking/ })).not.toBeChecked();
  await expect(page.getByRole('button', { name: 'Track set 1' })).toBeDisabled();
  await discard();
  await page.getByRole('button', { name: 'Start workout' }).click();
  await expect(page).toHaveURL(/\/coach$/);
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(page).toHaveURL(/\/coach$/);
  await page.getByRole('button', { name: 'Start workout' }).click();
  await expect(sheet.getByRole('button', { name: /Review a video/ })).toBeVisible();
  await sheet.getByRole('button', { name: /Log manually/ }).click();
  await skipWarmup(page);
  await expect(page.getByRole('button', { name: 'Track set 1' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Log set 1' })).toBeVisible();
});
