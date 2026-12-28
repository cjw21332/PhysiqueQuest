import { test, expect } from '@playwright/test';
import { answerSetup } from './theme-layout-helpers.mjs';

test('registration and every setup question work at phone size', async ({ page }, info) => {
  let saved;
  await page.route('**/api/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/auth/session/refresh')) return route.fulfill({ status: 401, json: {} });
    let json = {};
    if (path.endsWith('/auth/registration-code/request')) json = { requestId: 'a'.repeat(64) };
    if (path.endsWith('/auth/session/register')) { saved = route.request().postDataJSON().profile; json = { access_token: 'test', expires_in: 900, user: { id:'visual-user', name:'Juan', email:'juan@example.test' } }; }
    if (path.endsWith('/profile') && route.request().method() === 'POST') { saved = route.request().postDataJSON(); json = saved; }
    return route.fulfill({ json });
  });
  await page.goto('/register');
  await page.getByLabel('Full name').fill('Juan Dela Cruz');
  await page.getByLabel('Email address').fill('juan@example.test');
  await page.getByLabel('Password', { exact:true }).fill('Testing123');
  await page.getByRole('checkbox', { name:/Agree to the Terms/ }).click();
  const dialog = page.getByRole('dialog', { name:'Review your agreement' });
  await dialog.getByRole('region', { name:'Terms and privacy notices' }).evaluate(el => { el.scrollTop=el.scrollHeight; el.dispatchEvent(new Event('scroll')); });
  await dialog.getByRole('button', { name:'Agree and continue' }).click();
  await page.screenshot({ path:info.outputPath('registration.png') });
  await page.getByRole('button', { name:'Create account', exact:true }).click();
  expect(saved).toBeUndefined();
  await answerSetup(page, 'Emergency contact');
  await page.screenshot({ path:info.outputPath('contact.png') });
  await page.getByLabel('Name', { exact:true }).fill('Maria Cruz');
  await page.getByLabel('Mobile number').fill('09123456789');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('button', { name:'Save profile' }).click();
  expect(saved).toBeUndefined();
  await page.getByLabel('Digit 1 of 6').fill('123456');
  await expect.poll(() => saved?.contactName).toBe('Maria Cruz');
});

/** Opens setup at one question with a fresh account; earlier answers are typed. */
async function openAt(page, title, options) {
  await page.route('**/api/**', route => route.fulfill(new URL(route.request().url()).pathname.endsWith('/auth/session/refresh') ? { status: 401, json: {} } : { json: {} }));
  await page.goto('/register');
  await page.getByLabel('Full name').fill('Juan Dela Cruz');
  await page.getByLabel('Email address').fill('juan@example.test');
  await page.getByLabel('Password', { exact: true }).fill('Testing123');
  await page.getByRole('checkbox', { name: /Agree to the Terms/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Review your agreement' });
  await dialog.getByRole('region', { name: 'Terms and privacy notices' }).evaluate(el => { el.scrollTop = el.scrollHeight; el.dispatchEvent(new Event('scroll')); });
  await dialog.getByRole('button', { name: 'Agree and continue' }).click();
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  await answerSetup(page, title, options);
}
const next = page => page.getByRole('button', { name: 'Continue', exact: true });
const draft = page => page.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find(key => key.startsWith('physiquequest-calibration')))).data);

test('the ruler and the typed number stay one exact value, in both units', async ({ page }) => {
  await openAt(page, 'How much do you weigh?');
  const weight = page.getByLabel('Weight', { exact: true }), ruler = page.getByRole('slider', { name: 'Weight ruler' });
  // The starting number is a suggestion: nothing is saved until the person acts, not even after a resize.
  await expect(weight).toHaveValue('');
  await expect(ruler).toHaveAttribute('aria-valuetext', '70 kg, not set yet');
  await page.setViewportSize({ width: 844, height: 390 });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);
  expect((await draft(page)).weight).toBe('');
  await ruler.focus();
  await page.keyboard.press('ArrowRight');
  await expect(weight).toHaveValue('70.1');
  await page.keyboard.press('PageUp');
  await expect(weight).toHaveValue('71.1');
  await page.keyboard.press('ArrowLeft');
  await expect(weight).toHaveValue('71.0');
  // A mouse wheel moves the strip itself; it comes to rest on a tick.
  await ruler.hover();
  await page.mouse.wheel(83, 0);
  await expect(weight).not.toHaveValue('71.0');
  await page.waitForTimeout(700);
  expect(await ruler.evaluate(el => Math.abs(el.scrollLeft / 8 - Math.round(el.scrollLeft / 8)))).toBeLessThan(0.15);
  // A typed value is kept to the digit, through any number of unit switches.
  await weight.fill('68.4');
  for (let i = 0; i < 3; i++) {
    await page.getByRole('button', { name: 'lbs', exact: true }).click();
    await expect(weight).toHaveValue('150.8');
    await page.getByRole('button', { name: 'kg', exact: true }).click();
    await expect(weight).toHaveValue('68.4');
  }
  expect((await draft(page)).weight).toBe('68.4');
});

test('height in feet never shows 12 inches, and Continue accepts the number shown', async ({ page }) => {
  await openAt(page, 'How tall are you?');
  await page.getByLabel('Height', { exact: true }).fill('182.8');
  await page.getByRole('button', { name: 'ft & in.', exact: true }).click();
  await expect(page.getByLabel('Height in feet')).toHaveValue('6');
  await expect(page.getByLabel('Height in inches')).toHaveValue('0');
  await page.getByRole('slider', { name: 'Height ruler' }).press('ArrowLeft');
  await expect(page.getByLabel('Height in feet')).toHaveValue('5');
  await expect(page.getByLabel('Height in inches')).toHaveValue('11');
  await next(page).click();
  await next(page).click(); // weight, untouched
  await expect(page.getByRole('heading', { name: 'How active are you?' })).toBeVisible();
  expect(await draft(page)).toMatchObject({ height: '5', heightInches: '11', heightUnit: 'ft & in.', weight: '70', targetWeight: '' });
});

test('splits are listed by day count, always with their rest days', async ({ page }) => {
  await openAt(page, 'How many days can you train?');
  const list = page.getByRole('group', { name: 'Training split' });
  for (const [count, names] of Object.entries({ 2: ['Full Body', 'Upper / Lower', 'Push / Pull'], 3: ['Full Body', 'Upper / Lower / Full Body', 'PPL: Push / Pull / Legs', 'Upper / Lower / Upper', 'Lower / Upper / Lower', 'Full Body Strength'], 4: ['Upper / Lower', 'Full Body', 'PHUL', 'Push / Pull', 'Torso / Limbs', 'Front / Rear', 'PPL + Full Body', 'Bro Split'], 5: ['PPL + Upper / Lower (PPLUL)', 'Arnold + Upper / Lower', 'PHAT', 'Bro Split (Body Part)', 'Full Body'], 6: ['PPL: Push / Pull / Legs', 'Upper / Lower', 'Full Body', 'Arnold Split', 'PPL x Arnold'] })) {
    await page.getByRole('button', { name: `${count} days`, exact: true }).click();
    const cards = list.locator('.sp-card').filter({ visible: true });
    expect((await cards.locator('.sp-name strong').allTextContents()).sort()).toEqual([...names].sort());
    await expect(list.locator('.sp-badge')).toHaveCount(1);
    for (const card of await cards.all()) await expect(card.locator('.sp-week').getByText('Rest')).toHaveCount(7 - Number(count));
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  // Athlete programs stay out of the main list until opened.
  await expect(list.getByText('Golden Era Double Split')).toBeHidden();
  await list.getByText('Inspired by athletes').click();
  await expect(list.getByText('Golden Era Double Split')).toBeVisible();
});

test('changing the days keeps the choice until another split is picked', async ({ page }) => {
  await openAt(page, 'How many days can you train?');
  await page.getByRole('button', { name: '4 days', exact: true }).click();
  await page.getByRole('button', { name: 'Upper / Lower', exact: true }).click();
  await next(page).click();
  await page.getByRole('button', { name: 'Friday Lower' }).click();
  await expect(page.getByText('Upper / Lower does not fit 3 days.')).toBeVisible();
  await next(page).click();
  await expect(page.getByRole('button', { name: '3 days', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('Upper / Lower does not fit 3 days.')).toBeVisible();
  await page.getByRole('button', { name: 'PPL: Push / Pull / Legs', exact: true }).click();
  await next(page).click();
  // The person moved a day, so the new split keeps their days.
  for (const name of ['Monday Push', 'Tuesday Pull', 'Thursday Legs']) await expect(page.getByRole('button', { name })).toHaveAttribute('aria-pressed', 'true');
  // One day is possible here too, and leads to the one-day list instead of a dead end.
  await page.getByRole('button', { name: 'Monday Push' }).click();
  await page.getByRole('button', { name: /^Tuesday/ }).click();
  await next(page).click();
  await expect(page.getByRole('button', { name: 'Full Body', exact: true })).toBeVisible();
  await next(page).click(); // we choose
  await next(page).click();
  await expect(page.getByRole('heading', { name: 'Emergency contact' })).toBeVisible();
  expect(await draft(page)).toMatchObject({ days: ['T-3'], split: '' });
});

test('a reported condition brings its gentle split to the top', async ({ page }) => {
  await openAt(page, 'Any health conditions?');
  await page.getByRole('checkbox', { name: 'Knee injury' }).check();
  await next(page).click();
  await page.getByRole('button', { name: '3 days', exact: true }).click();
  await expect(page.locator('.sp-card').first()).toContainText('Knee-Friendly Strength');
  await page.getByRole('button', { name: 'Details of Knee-Friendly Strength' }).click();
  await expect(page.locator('.sp-detail').first()).toContainText('stop any exercise that causes knee pain');
});

test('a target too fast to be healthy is said plainly, and an untouched target stays empty', async ({ page }) => {
  await openAt(page, 'Do you have a target weight?');
  const day = ahead => { const date = new Date(); date.setDate(date.getDate() + ahead); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`; };
  await page.getByLabel('Target date').fill(day(14));
  expect((await draft(page)).targetWeight).toBe('');
  await page.getByLabel('Target weight', { exact: true }).fill('65'); // from 75 kg
  await expect(page.getByText('Too fast to be healthy: 5.0 kg a week. Aim for 0.8 kg a week or less')).toBeVisible();
  await page.getByLabel('Target date').fill(day(140));
  await expect(page.getByText('About 0.5 kg a week.')).toBeVisible();
});

test('the ruler finds its place when a hidden container opens', async ({ page }) => {
  await openAt(page, 'How much do you weigh?');
  const ruler = page.getByRole('slider', { name: 'Weight ruler' }), answer = page.locator('.ob-answer');
  await page.getByLabel('Weight', { exact: true }).fill('70');
  const resting = await ruler.evaluate(el => el.scrollLeft);
  // Changed while it has no size, like a ruler inside a dialog that is still closed.
  await answer.evaluate(el => { el.style.display = 'none'; });
  await page.getByLabel('Weight', { exact: true }).evaluate(input => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, '80'); input.dispatchEvent(new Event('input', { bubbles: true })); });
  await answer.evaluate(el => { el.style.display = ''; });
  await expect.poll(() => ruler.evaluate(el => el.scrollLeft)).toBeCloseTo(resting + 800, -1);
  await expect(page.getByLabel('Weight', { exact: true })).toHaveValue('80');
});
