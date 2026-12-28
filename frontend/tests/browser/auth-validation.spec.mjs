import { test, expect } from '@playwright/test';
import { expectPalette } from './theme-layout-helpers.mjs';

// The session check returns 401 so the logged-out forms render without the backend.
async function mockLoggedOut(page) {
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/auth/session/refresh')) return route.fulfill({ status: 401, json: {} });
    return route.fulfill({ json: {} });
  });
}

test('log in shows one linked message per invalid field and focuses the first', async ({ page }) => {
  await mockLoggedOut(page);
  await page.goto('/login');
  await page.getByRole('button', { name: 'Log in', exact: true }).last().click();

  const email = page.getByLabel('Email address');
  await expect(email).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('#auth-email-error')).toHaveText('Enter a valid email address, like you@email.com.');
  await expect(email).toHaveAttribute('aria-describedby', 'auth-email-error');
  await expect(page.getByLabel('Password', { exact: true })).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('#auth-password-error')).toHaveText('Enter your password.');
  await expect(email).toBeFocused();
  await expectPalette(page);
  await page.screenshot({ path: 'test-results/auth-login-errors.png', fullPage: true });
});

test('typing in a field clears only its own message', async ({ page }) => {
  await mockLoggedOut(page);
  await page.goto('/login');
  await page.getByRole('button', { name: 'Log in', exact: true }).last().click();
  await page.getByLabel('Email address').fill('you@example.com');
  await expect(page.locator('#auth-email-error')).toHaveCount(0);
  await expect(page.locator('#auth-password-error')).toHaveText('Enter your password.');
});

test('forgot password links each step message to its field and ends in success', async ({ page }) => {
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/auth/session/refresh')) return route.fulfill({ status: 401, json: {} });
    if (path.endsWith('/auth/password-reset/request')) return route.fulfill({ json: { requestId: 'a'.repeat(64), delivery: 'email' } });
    if (path.endsWith('/auth/password-reset/verify')) return route.fulfill({ json: { verified: true, resetToken: 'reset-token' } });
    if (path.endsWith('/auth/password-reset/confirm')) return route.fulfill({ json: { updated: true } });
    return route.fulfill({ json: {} });
  });
  await page.goto('/login');
  await page.getByRole('button', { name: 'Forgot password?' }).click();
  const dialog = page.getByRole('dialog');

  const email = dialog.getByLabel('Email address');
  await email.fill('not-an-email');
  await dialog.getByRole('button', { name: 'Send code' }).click();
  await expect(email).toHaveAttribute('aria-invalid', 'true');
  await expect(email).toHaveAttribute('aria-describedby', 'forgot-error');
  await expect(dialog.locator('#forgot-error')).toHaveText('Enter a valid email address, like you@email.com.');

  await email.fill('juan@example.test');
  await expect(email).not.toHaveAttribute('aria-invalid', 'true');
  await dialog.getByRole('button', { name: 'Send code' }).click();
  await dialog.getByLabel('Digit 1 of 6').fill('123456');

  const fresh = dialog.getByLabel('New password', { exact: true });
  await fresh.fill('weak');
  await dialog.getByRole('button', { name: 'Update password' }).click();
  await expect(dialog.locator('#forgot-error')).toHaveText('Your new password does not meet all the requirements.');
  await expect(fresh).toHaveAttribute('aria-invalid', 'true');
  await page.screenshot({ path: 'test-results/auth-reset-password-errors.png' });

  await fresh.fill('Testing123');
  await expect(fresh).not.toHaveAttribute('aria-invalid', 'true');
  // One field and an eye to check it, in place of typing it twice.
  await dialog.getByRole('button', { name: 'Show new password' }).click();
  await expect(fresh).toHaveAttribute('type', 'text');
  await dialog.getByRole('button', { name: 'Update password' }).click();
  await expect(dialog.getByRole('heading', { name: 'Password updated' })).toBeVisible();
  await expectPalette(page);
});

test('register names every field that fails and keeps the others', async ({ page }) => {
  await mockLoggedOut(page);
  await page.goto('/register');
  await page.getByLabel('Email address').fill('juan@example.test');
  await page.getByLabel('Password', { exact: true }).fill('weak');
  await page.getByRole('button', { name: 'Create account', exact: true }).click();

  await expect(page.locator('#auth-name-error')).toHaveText('Enter your full name.');
  await expect(page.getByLabel('Full name')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('#auth-password-error')).toHaveText('Your password does not meet all the requirements.');
  await expect(page.getByLabel('Email address')).not.toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByLabel('Full name')).toBeFocused();
  await expectPalette(page);
});

test('password checks stay calm while typing and explain what is missing after leaving', async ({ page }) => {
  await mockLoggedOut(page);
  await page.goto('/register');
  const password = page.getByLabel('Password', { exact: true }), checks = page.getByRole('list', { name: 'Password requirements' });
  await expect(page.getByText('Use 8 to 64 characters')).toBeVisible();
  await expect(password).toHaveAttribute('aria-describedby', 'password-rules');
  await password.fill('Test');
  await expect(checks.locator('.is-met')).toHaveText(['A capital letter, done', 'A small letter, done']);
  await expect(checks.locator('.is-missing')).toHaveCount(0);
  // The eye belongs to the field, so using it is not leaving.
  await page.getByRole('button', { name: 'Show password', exact: true }).click();
  await password.focus();
  await password.blur();
  await expect(checks.locator('.is-missing')).toHaveText(['8 to 64 characters, still needed', 'A number, still needed']);
  await expect(password).toHaveAttribute('aria-invalid', 'true');
  await expectPalette(page);
  await password.fill('Testing');
  await expect(checks.locator('.is-missing')).toHaveCount(0);
  // A long passphrase is kept whole, never cut while typing or pasting.
  const long = 'Correct horse battery staple 2026, with room to spare for the app';
  await password.fill(long.slice(0, 64));
  await expect(checks.locator('.is-met')).toHaveCount(4);
  await expect(page.getByText('Password meets every requirement.')).toBeAttached();
  await password.fill(`${long} 1`);
  await expect(password).toHaveValue(`${long} 1`);
  await expect(checks.locator('.is-met')).toHaveCount(3);
  await password.fill(`Aa1${'é'.repeat(40)}`);
  await expect(page.getByText('Accented letters and emoji take more room.')).toBeVisible();
});

test('forgot password starts with the email typed at log in, its button right below', async ({ page }) => {
  await mockLoggedOut(page);
  await page.goto('/login');
  await page.getByLabel('Email address').fill('juan@example.test');
  await page.getByRole('button', { name: 'Forgot password?' }).click();
  const email = page.getByRole('dialog').getByLabel('Email address');
  await expect(email).toHaveValue('juan@example.test');
  await expect(email).toBeFocused();
  const field = await email.boundingBox(), button = await page.getByRole('button', { name: 'Send code' }).boundingBox();
  expect(button.y - (field.y + field.height)).toBeLessThan(60);
});
