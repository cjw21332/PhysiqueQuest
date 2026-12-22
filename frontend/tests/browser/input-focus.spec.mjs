import { test, expect } from '@playwright/test';
// Positions are compared before and after a click, so the screen's entry motion must not be running.
test.use({ contextOptions: { reducedMotion: 'reduce' } });

async function style(field) {
  return field.evaluate(element => {
    const value = getComputedStyle(element);
    const bounds = element.getBoundingClientRect();
    return { outline: value.outlineStyle, shadow: value.boxShadow, border: value.borderColor,
      width: bounds.width, height: bounds.height };
  });
}

for (const viewport of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
  test(`one field border for click and keyboard focus at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto('/login');
    const email = page.getByRole('textbox', { name: 'Email address', exact: true });
    const wrapper = email.locator('xpath=ancestor-or-self::*[contains(@class,"f-box")]');
    const before = await style(wrapper);
    await email.click();
    await expect(email).toBeFocused();
    expect(await style(email)).toMatchObject({ outline: 'none', shadow: 'none' });
    await expect.poll(() => style(wrapper)).toEqual({ ...before, border: 'rgb(11, 93, 66)', outline: 'none', shadow: 'none' });
    await email.fill('focus@example.invalid');
    await page.keyboard.press('Tab');
    const password = page.locator('input[type=password]');
    await expect(password).toBeFocused();
    expect(await style(password)).toMatchObject({ outline: 'none', shadow: 'none' });
    await expect.poll(() => style(password.locator('..'))).toMatchObject({ border: 'rgb(11, 93, 66)', outline: 'none', shadow: 'none' });
    await page.keyboard.press('Tab');
    const eye = page.getByRole('button', { name: 'Show password', exact: true });
    await expect(eye).toBeFocused();
    expect((await style(eye)).outline).toBe('solid');
    expect(await page.locator('html').evaluate(element => getComputedStyle(element).webkitTapHighlightColor)).toBe('rgba(0, 0, 0, 0)');
  });
}

test('shared focus survives section themes, wrappers, standalone fields and reduced motion', async ({ page }) => {
  await page.goto('/login');
  await expect(page.getByRole('textbox', { name: 'Email address', exact: true })).toBeVisible();
  // Exercise the shared stylesheet in every owning scope without needing private account data.
  await page.evaluate(() => {
    const fixture = document.createElement('section');
    fixture.id = 'focus-fixture';
    fixture.innerHTML = `<div class="k-page"><input class="k-input" type="search" aria-label="Food search"><textarea class="k-input" aria-label="Notes"></textarea><select class="k-input" aria-label="Food"><option>Meal</option></select>
        <div class="f-box"><input aria-label="Name"></div><div class="f-box"><select class="f-unit" aria-label="Unit"><option>cm</option></select></div></div>
      <div class="admin-reference"><label class="admin-search"><input aria-label="Admin search"></label></div>
      <dialog open class="pq-sheet"><div class="f-box"><input type="password" aria-label="New password"></div><div class="fp-code"><input class="k-input" aria-label="Code"></div></dialog>`;
    document.body.replaceChildren(fixture);
  });
  for (const reducedMotion of ['no-preference', 'reduce']) {
    await page.emulateMedia({ reducedMotion });
    for (const field of await page.locator('#focus-fixture :is(input, textarea, select)').all()) {
      const before = await style(field);
      await field.focus();
      await expect(field).toBeFocused();
      const composite = field.locator('..');
      const { border: _, ...size } = before;
      expect(await style(field), await field.getAttribute('aria-label')).toMatchObject({ ...size, outline: 'none', shadow: 'none' });
      if (await field.evaluate(element => element.matches('.k-input'))) await expect.poll(async () => (await style(field)).border).toBe('rgb(11, 93, 66)');
      if (await composite.evaluate(element => element.matches('.f-box, .admin-search'))) {
        await expect.poll(async () => (await style(composite)).border).toBe('rgb(11, 93, 66)');
        expect(await style(composite)).toMatchObject({ border: 'rgb(11, 93, 66)', outline: 'none', shadow: 'none' });
      }
    }
  }
});

for (const route of ['/login', '/register']) test(`${route} password visibility stays transparent inside the textbox with an inset keyboard focus ring`, async ({ page }) => {
  await page.goto(route);
  const password = page.getByPlaceholder('At least 8 characters');
  await password.fill('SyntheticPass12');
  const wrapper = password.locator('..');
  const bounds = await wrapper.boundingBox();
  const show = page.getByRole('button', { name: 'Show password', exact: true });
  await show.click();
  const hide = page.getByRole('button', { name: 'Hide password', exact: true });
  await expect(wrapper.locator('input')).toHaveAttribute('type', 'text');
  await expect(wrapper).toHaveCSS('border-color', 'rgb(11, 93, 66)');
  expect(await wrapper.boundingBox()).toEqual(bounds);
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  await expect(hide).toBeFocused();
  await expect(hide).toHaveCSS('outline-style', 'solid');
  await expect(hide).toHaveCSS('outline-offset', '-3px');
  const eyeBounds = await hide.boundingBox();
  await expect(hide).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(hide).toHaveCSS('box-shadow', 'none');
  expect(eyeBounds.y).toBeGreaterThan(bounds.y);
  expect(eyeBounds.y + eyeBounds.height).toBeLessThan(bounds.y + bounds.height);
  expect(eyeBounds.x).toBeGreaterThan(bounds.x);
  expect(eyeBounds.x + eyeBounds.width).toBeLessThan(bounds.x + bounds.width);
  await hide.click();
  await expect(wrapper.locator('input')).toHaveAttribute('type', 'password');
  await expect(wrapper.locator('input')).toHaveValue('SyntheticPass12');
  await expect(wrapper).toHaveCSS('border-color', 'rgb(11, 93, 66)');
  if (route === '/register') {
    const confirm = page.getByRole('button', {name:'Show confirm password',exact:true});
    await confirm.click();
    await expect(page.getByRole('button', {name:'Hide confirm password',exact:true})).toHaveCSS('background-color','rgba(0, 0, 0, 0)');
  }
});
