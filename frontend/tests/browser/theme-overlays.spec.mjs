import { test, expect } from '@playwright/test';
import { expectPalette } from './theme-layout-helpers.mjs';
// Signed-in pages show What's New once per release; mark it seen so it never covers the controls under test.
test.beforeEach(async ({ page }) => { await page.addInitScript(() => { try { sessionStorage.setItem('pq-whats-new-shown', '1'); } catch {} }); });

async function signedIn(page) {
  await page.addInitScript(() => localStorage.setItem('physiquequest-auth', JSON.stringify({ id: 'visual', token: 'visual-test' })));
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname;
    const json = path.includes('/auth/session/') ? { access_token: 'visual-test', expires_in: 3600, user: { id: 'visual', name: 'Visual', email: 'visual@example.test', emailVerified: true } }
      : path.endsWith('/profile') ? { name: 'Visual', email: 'visual@example.test', equipment: [], days: [] }
      : path.endsWith('/nutrition') ? { meals: [], water: [] }
      : path.endsWith('/exercises') ? { items: [], total: 0, page: 1, limit: 12, pages: 0 }
      : { values: {} };
    return route.fulfill({ json, headers: { 'access-control-allow-origin': '*' } });
  });
}

test('logout, photo chooser, public library and profile errors share the dark palette', async ({ page }, info) => {
  await signedIn(page);
  await page.goto('/me');
  await page.getByRole('button', { name: 'Log out', exact: true }).click();
  await expect(page.getByRole('dialog', { name: /Log out/ })).toBeVisible();
  await expectPalette(page);
  await page.screenshot({ path: info.outputPath('logout-dark.png') });
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.getByRole('dialog', { name: /Log out/ })).toHaveCount(0);
  await page.goto('/scan');
  await page.getByRole('button', { name: /Snap your plate, scan a label/ }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('dialog').getByRole('button', { name: /barcode/i })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Take a photo/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Upload a photo/ })).toBeVisible();
  await expectPalette(page);
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.goto('/exercises');
  await expect(page.getByText('No exercises match those filters.')).toBeVisible();
  await expectPalette(page);
  await page.route('**/api/profile', route => route.fulfill({ status: 503, json: { message: 'Service unavailable' }, headers: { 'access-control-allow-origin': '*' } }));
  await page.evaluate(() => localStorage.removeItem('physiquequest-device-cache-v1'));
  await page.goto('/me');
  await expect(page.getByRole('heading', { name: 'Could not load your profile' })).toBeVisible();
  await expectPalette(page);
  await page.screenshot({ path: info.outputPath('profile-error-dark.png') });
});

test('password recovery keeps every stage and feedback on palette', async ({ page }, info) => {
  test.slow();
  await page.route('**/api/auth/password-reset/**', route => route.fulfill({
    json: route.request().url().endsWith('/request') ? { requestId: 'visual-request', delivery: 'sent' }
      : route.request().url().endsWith('/verify') ? { verified: true, resetToken: 'visual-reset' } : { updated: true },
    headers: { 'access-control-allow-origin': '*' },
  }));
  await page.goto('/login');
  await page.getByText('Forgot password?', { exact: true }).click();
  await page.getByLabel('Email address').last().fill('visual@example.test');
  await expectPalette(page);
  await page.getByRole('button', { name: 'Send code', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();
  await expectPalette(page);
  await page.getByLabel('Digit 1 of 6', { exact: true }).fill('123456');
  await expect(page.getByRole('heading', { name: 'Create new password' })).toBeVisible();
  await expectPalette(page);
  await page.getByLabel('New password', { exact: true }).fill('Example123');
  await page.getByLabel('Confirm new password', { exact: true }).fill('Example123');
  await page.getByRole('button', { name: 'Update password', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Password updated' })).toBeVisible();
  await expectPalette(page);
  await page.screenshot({ path: info.outputPath('recovery-success-dark.png') });
  await page.getByRole('button', { name: 'Back to sign in', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});
