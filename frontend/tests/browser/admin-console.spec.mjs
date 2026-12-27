import { test, expect } from '@playwright/test';
import { adminBackend } from './admin-fixture.mjs';

const rows = page => page.locator('.adm-table tbody tr');
const step = (page, name) => page.locator('.adm-way-steps').getByRole('button', { name: new RegExp(`^${name}`) });
const early = async (page, options) => { const state = await adminBackend(page, options); await page.goto('/admin/early-access'); await expect(rows(page).first()).toBeVisible(); return state; };

test('opens on the people waiting, longest first, and each step filters', async ({ page }) => {
  await early(page);
  await expect(rows(page)).toHaveCount(5); await expect(rows(page).first()).toContainText('Mara Santos'); await expect(rows(page).first()).toContainText('Waiting 9 days');
  await expect(step(page, 'Waiting')).toHaveAttribute('aria-pressed', 'true');
  for (const [name, count] of [['Invited', 3], ['In the app', 6], ['Turned off', 1]]) { await step(page, name).click(); await expect(rows(page)).toHaveCount(count); }
  await step(page, 'Turned off').click(); await expect(rows(page)).toHaveCount(15); // a second press shows everyone
});

test('inviting one person sends one invite and moves them on', async ({ page }) => {
  const state = await early(page);
  await page.getByRole('button', { name: 'Invite Mara Santos' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Invite sent to mara.santos@example.test.' })).toBeVisible();
  await expect(rows(page)).toHaveCount(4); await expect(step(page, 'Invited')).toContainText('4'); expect(state.patches).toEqual([['Mara', 'invited']]);
});

test('several people: asks first, sends in turn, and names the email that failed', async ({ page }) => {
  const state = await early(page, { failEmailFor: ['Leo'] });
  for (const name of ['Mara Santos', 'Leo Fernandez', 'Ines Okafor']) await page.getByRole('checkbox', { name: `Select ${name}` }).check();
  await page.getByRole('button', { name: 'Invite 3 people' }).click();
  const ask = page.getByRole('dialog', { name: 'Send 3 invites?' }); await expect(ask).toContainText('leo.fernandez@example.test');
  await ask.getByRole('button', { name: 'Keep as it is' }).click(); expect(state.patches).toEqual([]);
  await page.getByRole('button', { name: 'Invite 3 people' }).click(); await ask.getByRole('button', { name: 'Send now' }).click();
  await expect(page.getByText('2 invites sent.')).toBeVisible({ timeout: 15000 });
  await expect(page.getByRole('alert').filter({ hasText: 'Leo Fernandez (invited, email not sent)' })).toBeVisible();
  expect(state.patches).toEqual([['Mara', 'invited'], ['Leo', 'invited'], ['Ines', 'invited']]); await expect(rows(page)).toHaveCount(2);
  await expect(page.locator('.adm-select-bar')).toHaveCount(0);
});

test('stopping part way leaves the rest untouched', async ({ page }) => {
  const state = await early(page);
  await page.getByRole('checkbox', { name: 'Select everyone waiting on this page' }).check(); await page.getByRole('button', { name: 'Invite 5 people' }).click();
  await page.getByRole('button', { name: 'Send now' }).click(); await page.getByRole('button', { name: 'Stop after this one' }).click();
  await expect(page.getByText('still to go')).toBeVisible({ timeout: 10000 }); expect(state.patches.length).toBeLessThan(5); await expect(page.locator('.adm-select-bar')).toContainText(`${5 - state.patches.length} selected`);
});

test('a server that stops answering ends the round, and nobody after is touched', async ({ page }) => {
  const state = await early(page, { stopAt: 'Leo' });
  await page.getByRole('checkbox', { name: 'Select everyone waiting on this page' }).check(); await page.getByRole('button', { name: 'Invite 5 people' }).click(); await page.getByRole('button', { name: 'Send now' }).click();
  await expect(page.getByRole('searchbox')).toBeDisabled();
  await expect(page.getByText(/1 invite sent\. Stopped with 4 still to go/)).toBeVisible({ timeout: 15000 }); await expect(page.getByRole('alert').filter({ hasText: 'Leo Fernandez' })).toBeVisible();
  expect(state.patches).toEqual([['Mara', 'invited'], ['Leo', 'refused']]); await expect(page.locator('.adm-select-bar')).toContainText('4 selected');
});

test('cancelling an old invite warns when the person has joined since', async ({ page }) => {
  const state = await early(page); await step(page, 'Invited').click(); await page.getByRole('button', { name: 'Details for Rafa Dominguez' }).click();
  Object.assign(state.people.find(p => p.firstName === 'Rafa'), { stage: 'joined', joinedAt: new Date().toISOString() });
  await page.getByRole('button', { name: 'Cancel invite' }).click(); await expect(page.getByRole('dialog', { name: /Turn off Rafa/ })).toContainText('signed out on every device'); expect(state.patches).toEqual([]);
});

test('an email that was not sent is easy to find and send again', async ({ page }) => {
  const state = await early(page);
  await expect(page.getByText('1 invite email was not sent.')).toBeVisible(); await page.getByRole('button', { name: 'Show who' }).click();
  await expect(rows(page)).toHaveCount(1); await page.getByRole('button', { name: /Send the email to Noah/ }).click();
  await expect(page.getByText('Invite sent to noah')).toBeVisible(); await expect(page.getByText('Every invite email was sent.')).toBeVisible(); expect(state.patches).toEqual([['Noah', 'invited']]);
});

test('turning an account off needs a clear yes, and can be undone', async ({ page }) => {
  const state = await early(page);
  await step(page, 'In the app').click(); await page.getByRole('button', { name: 'Details for Kim Reyes' }).click();
  const person = page.getByRole('dialog', { name: /Kim Reyes/ }); await expect(person).toContainText('Created an account'); await person.getByRole('button', { name: 'Turn off account' }).click();
  const ask = page.getByRole('dialog', { name: /Turn off Kim/ }); await expect(ask).toContainText('signed out on every device'); await page.keyboard.press('Escape'); await expect(ask).toHaveCount(0); expect(state.patches).toEqual([]);
  await person.getByRole('button', { name: 'Turn off account' }).click(); await ask.getByRole('button', { name: 'Turn off account' }).click();
  await expect(page.getByText('Kim Reyes is signed out and their account is turned off.')).toBeVisible(); await expect(person).toHaveCount(0);
  await step(page, 'Turned off').click(); await page.getByRole('button', { name: 'Details for Kim Reyes' }).click(); await person.getByRole('button', { name: 'Invite again' }).click();
  await expect(step(page, 'In the app')).toContainText('6'); expect(state.patches).toEqual([['Kim', 'pending'], ['Kim', 'invited']]);
});

test('search looks through everyone, whatever step is open', async ({ page }) => {
  await early(page);
  await page.getByRole('searchbox').fill('kim'); await expect(rows(page)).toHaveCount(1); await expect(rows(page)).toContainText('In the app');
  await page.getByRole('searchbox').fill('zzz'); await expect(page.getByText('Nobody matches “zzz”.')).toBeVisible();
});

test('a failed load says so and recovers; nothing is shown as zero', async ({ page }) => {
  const state = await adminBackend(page, { down: ['/early-access'] }); await page.goto('/admin/early-access');
  await expect(page.getByRole('alert').filter({ hasText: 'Something went wrong on our end' })).toBeVisible(); await expect(page.locator('.adm-way')).toHaveCount(0);
  state.down.length = 0; await page.getByRole('button', { name: 'Retry' }).click(); await expect(rows(page)).toHaveCount(5);
  await page.goto('/admin'); state.down.push('/early-access'); await page.getByRole('button', { name: 'Refresh' }).click(); await expect(page.getByText('Could not check: early access.')).toBeVisible();
});

test('the overview lists what needs the admin and leads there', async ({ page }) => {
  await adminBackend(page); await page.goto('/admin'); const todo = page.getByRole('navigation', { name: 'Needs you' });
  await expect(todo.getByRole('link')).toHaveCount(3); await expect(todo.getByRole('link').first()).toContainText('5'); await todo.getByRole('link', { name: /waiting for an invite/ }).click(); await expect(page).toHaveURL(/early-access/);
});

test('an undelivered safety alert comes first, whatever period is chosen, and opens the alert itself', async ({ page }) => {
  await adminBackend(page, { undelivered: 1 }); await page.goto('/admin'); const first = page.getByRole('navigation', { name: 'Needs you' }).getByRole('link').first();
  await expect(first).toContainText('safety alert not delivered'); await page.getByRole('radio', { name: '7 days' }).click(); await expect(first).toContainText('safety alert not delivered');
  await first.click(); await expect(page.locator('#alerts')).toContainText('Kim Reyes'); await expect(page.locator('#alerts')).toBeInViewport(); await expect(page.locator('#alerts tbody tr')).toHaveCount(1);
});

for (const [width, height] of [[1280, 860], [390, 844]]) test(`signing in works at ${width}: code, new password, forgotten password`, async ({ page }, info) => {
  await page.setViewportSize({ width, height }); await adminBackend(page, { signedIn: false, twoStep: true }); await page.goto('/admin');
  await page.getByLabel('Username').fill('someone'); await page.getByLabel('Password', { exact: true }).fill('made-up-1A'); await page.screenshot({ path: info.outputPath('sign-in.png') }); await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible(); await page.getByLabel('Verification code').fill('123456'); await page.screenshot({ path: info.outputPath('code.png') }); await page.getByRole('button', { name: 'Verify and sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();
  await page.getByRole('button', { name: 'Sign out' }).locator('visible=true').first().click(); await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await page.getByRole('button', { name: 'Forgot password?' }).click(); await expect(page.getByRole('dialog')).toBeVisible(); await expect(page.getByRole('dialog').getByRole('textbox').first()).toBeEditable(); await page.waitForTimeout(500); await page.screenshot({ path: info.outputPath('forgot.png') });
});

test('a first sign-in must choose a new password', async ({ page }, info) => {
  const state = await adminBackend(page, { mustChangePassword: true }); await page.goto('/admin'); await expect(page.getByRole('heading', { name: 'Set a new password' })).toBeVisible();
  await page.getByLabel('Current password').fill('made-up-1A'); await page.getByLabel('New password', { exact: true }).fill('made-up-2B'); await page.getByLabel('Confirm new password').fill('different'); await page.getByRole('button', { name: 'Update password' }).click(); await expect(page.getByRole('alert').filter({ hasText: 'do not match' })).toBeVisible(); expect(state.patches).toEqual([]);
  await page.screenshot({ path: info.outputPath('new-password.png') }); await page.getByLabel('Confirm new password').fill('made-up-2B'); await page.getByRole('button', { name: 'Update password' }).click(); await expect(page.getByText('Password changed. Sign in with your new password.')).toBeVisible();
});

test('testing a saved exercise opens inside the console and closes again', async ({ page }, info) => {
  await adminBackend(page); await page.goto('/admin/pose-tracker/references'); await page.getByRole('button', { name: /Barbell squat/ }).click(); await page.getByRole('button', { name: 'Test the saved setup' }).click(); await expect(page.getByText('Your exercise')).toBeVisible(); await page.waitForTimeout(500); await page.screenshot({ path: info.outputPath('test.png') });
  expect(await page.evaluate(() => { const m = document.querySelector('.adm-main'); return m.scrollWidth - m.clientWidth; })).toBeLessThanOrEqual(0);
});

test('members, feedback and references keep working', async ({ page }) => {
  const state = await adminBackend(page); await page.goto('/admin/users'); await page.getByRole('button', { name: 'Profile of Kim Reyes' }).click();
  const profile = page.getByRole('dialog', { name: 'Member profile' }); await expect(profile).toContainText('Seven Suns'); await page.keyboard.press('Escape'); await expect(profile).toHaveCount(0);
  await page.goto('/admin/feedback'); await page.getByRole('button', { name: /rest timer/ }).click(); await page.getByRole('radiogroup', { name: 'Report status' }).getByRole('radio', { name: 'Resolved' }).click(); await page.getByLabel('Internal note').fill('Fixed in the next version'); await page.getByRole('button', { name: 'Save changes' }).click();
  await expect.poll(() => state.patches).toContainEqual(['feedback', 'resolved', 'Fixed in the next version']);
  await page.goto('/admin/pose-tracker/references'); await page.getByRole('button', { name: /Push-up/ }).click(); await page.getByLabel('Limits, one per line').fill('Side view only\nNo loose clothes\n'); await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(() => state.patches.find(([kind]) => kind === 'config')?.[1].limitations).toEqual(['Side view only', 'No loose clothes']);
});

test('someone who is not an admin gets no further than sign in', async ({ page }) => {
  await adminBackend(page, { role: 'user' }); await page.goto('/admin/early-access'); await expect(page.getByText('This account does not have administrator access.')).toBeVisible(); await expect(page.locator('.adm-table')).toHaveCount(0);
});

for (const [width, height] of [[320, 640], [390, 844], [768, 1024], [844, 390], [1440, 900]]) test(`every page fits ${width}x${height}`, async ({ page }) => {
  await page.setViewportSize({ width, height }); await adminBackend(page);
  for (const path of ['', '/early-access', '/users', '/feedback', '/exercises', '/food', '/pose-tracker', '/pose-tracker/references', '/audit']) {
    await page.goto(`/admin${path}`); await expect(page.locator('.adm-page h1')).toBeVisible(); await expect(page.locator('.adm-spinner')).toHaveCount(0);
    expect(await page.evaluate(() => { const main = document.querySelector('.adm-main'); return main.scrollWidth - main.clientWidth; }), path).toBeLessThanOrEqual(0);
    expect(await page.evaluate(() => [...document.querySelectorAll('.adm-main button, .adm-main input, .adm-main select')].filter(e => !(e.innerText?.trim() || e.getAttribute('aria-label') || e.labels?.length)).length), `${path} unnamed controls`).toBe(0);
  }
  if (width <= 900) { await page.getByRole('button', { name: 'Open menu' }).click(); await page.getByRole('link', { name: 'Members', exact: true }).click(); await expect(page).toHaveURL(/users/); await expect(page.locator('.is-menu-open')).toHaveCount(0); }
});

test('learned foods: reported first, corrected with unknown fiber, merged and removed only after asking', async ({ page }, info) => {
  const state = await adminBackend(page);
  await page.goto('/admin/food');
  const foods = page.locator('.adm-learned button');
  await expect(foods.first()).toContainText('Kare-kare');
  await expect(foods.first()).toContainText('2 people say the numbers are wrong');
  await foods.first().click();
  const drawer = page.getByRole('dialog', { name: 'Kare-kare' });
  await page.screenshot({ path: info.outputPath('learned-foods.png') });
  await drawer.getByLabel('Calories (kcal)').fill('155');
  await drawer.getByRole('button', { name: 'Save correction' }).click();
  await expect(drawer).toHaveCount(0);
  expect(state.patches.at(-1)).toEqual([100000000001, { action: 'correct', values: { kcal: 155, protein: 10, carbs: 8, fat: 9, fiber: null } }]);
  await page.getByRole('button', { name: /Pares mami/ }).click();
  await page.getByLabel('Keep this food instead').selectOption({ label: 'Beef pares' });
  await page.getByRole('button', { name: 'Merge into it' }).click();
  await expect(foods).toHaveCount(2);
  expect(state.patches.at(-1)).toEqual([100000000002, { action: 'merge', into: 100000000003 }]);
  await page.getByRole('button', { name: /Beef pares/ }).click();
  await page.getByRole('button', { name: 'Remove food' }).click();
  await expect(page.getByRole('dialog', { name: 'Remove Beef pares?' })).toContainText('Saved meals stay as they are');
  expect(state.patches).toHaveLength(2);
  await page.getByRole('dialog', { name: 'Remove Beef pares?' }).getByRole('button', { name: 'Remove food' }).click();
  await expect(foods).toHaveCount(1);
});
