import { test, expect } from '@playwright/test';
test.describe.configure({ mode: 'parallel' });
const names = ['What PhysiqueQuest does', 'Scan your food', 'Log every set', 'Ask Phiq', 'Earn badges'].map(name => `Show ${name}`);
const current = page => page.locator('.welcome-dots [aria-current]');
const open = async page => { await page.route('**/api/**', route => route.fulfill({ status: 401, json: { message: 'Signed out.' } })); await page.goto('/launch'); await expect(current(page)).toHaveAttribute('aria-label', names[0]); };
const position = page => page.locator('.welcome-strip').evaluate(node => node.scrollLeft / node.clientWidth);

test('moves on at a fixed time and loops 1 to 5 to 1, always forwards', async ({ page }) => {
  test.setTimeout(60_000);
  await open(page);
  await page.evaluate(() => { const node = document.querySelector('.welcome-dots'); window.seen = []; new MutationObserver(() => { const name = node.querySelector('[aria-current]')?.getAttribute('aria-label'); if (name && window.seen.at(-1)?.name !== name) window.seen.push({ name, at: performance.now() }); }).observe(node, { subtree: true, attributes: true, attributeFilter: ['aria-current'] }); });
  await expect.poll(() => page.evaluate(() => window.seen.length), { timeout: 45_000 }).toBeGreaterThanOrEqual(7);
  const seen = await page.evaluate(() => window.seen);
  expect(seen.slice(0, 7).map(item => item.name)).toEqual([...names.slice(1), names[0], names[1], names[2]]);
  const gaps = seen.slice(1, 7).map((item, index) => item.at - seen[index].at);
  console.log('gaps', gaps.map(Math.round).join(' '));
  expect(Math.min(...gaps)).toBeGreaterThan(3500);
  expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThan(900);
});

test('a tap and mouse hover each show the next photo, and every photo fills the frame', async ({ browser }) => {
  test.setTimeout(40_000);
  const phone = await browser.newContext({ viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true, baseURL: 'http://localhost:3000' });
  const page = await phone.newPage(); await open(page);
  await expect(page.getByRole('button', { name: /slideshow/ })).toHaveCount(0);
  const uncovered = await page.locator('.welcome-strip > div').evaluateAll(slides => slides.filter(slide => { const frame = slide.getBoundingClientRect(), image = slide.querySelector('img').getBoundingClientRect(); return image.left > frame.left + 1 || image.right < frame.right - 1 || image.top > frame.top + 1 || image.bottom < frame.bottom - 1; }).length);
  expect(uncovered).toBe(0);
  for (const name of [...names.slice(1), names[0]]) { await page.locator('.welcome-strip').tap(); await expect(current(page)).toHaveAttribute('aria-label', name); await page.waitForTimeout(700); }
  await expect.poll(() => position(page)).toBeLessThan(0.01);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await phone.close();
  const desktop = await browser.newContext({ viewport: { width: 1000, height: 800 }, reducedMotion: 'reduce', baseURL: 'http://localhost:3000' });
  const wide = await desktop.newPage(); await open(wide);
  await wide.locator('.welcome-strip').hover();
  await expect(current(wide)).toHaveAttribute('aria-label', names[1]);
  await wide.locator('.welcome-strip').click();
  await expect(current(wide)).toHaveAttribute('aria-label', names[2]);
  expect(await position(wide)).toBeCloseTo(2, 1);
  await desktop.close();
});
