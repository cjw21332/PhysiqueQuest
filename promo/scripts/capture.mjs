// Recreates the app screens on the early-access page (public/app/*.webp) from made-up data only.
// Start the demo server on port 3000, then from the repo root: node promo/scripts/capture.mjs
import { existsSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('../../node_modules/playwright-core');
const root = 'http://localhost:3000', raw = 'output/promo/shots/', plate = 'output/redesign/art/plate.png';
if ((await fetch(root + '/api/auth/me').then(r => r.json())).email !== 'mika@example.test') throw new Error('Not the fixture API');
for (const dir of [raw, 'promo/public/app']) mkdirSync(dir, { recursive: true });
const b = await chromium.launch({ executablePath: ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync) });
const flows = {
  async plan(p) { await p.goto(root + '/coach'); await p.getByRole('button', { name: 'Start session' }).waitFor(); },
  async workout(p) {
    await p.goto(root + '/coach'); await p.getByRole('button', { name: 'Start session' }).click(); await p.getByRole('button', { name: /Log manually/ }).click(); await p.getByRole('button', { name: 'Skip warm-up' }).click();
    for (const n of [1, 2]) { await p.getByRole('button', { name: `Save set ${n}`, exact: true }).click(); await p.getByRole('button', { name: 'End rest' }).click(); }
  },
  async scan(p) {
    await p.goto(root + '/scan'); await p.getByRole('button', { name: /Snap your plate, scan a label|Add food/ }).first().click(); await p.getByLabel('Upload a meal photo').setInputFiles(plate);
    await p.getByRole('button', { name: 'Confirm and analyse' }).click(); await p.getByRole('button', { name: 'Skip & Analyse' }).click(); await p.getByRole('heading', { name: 'Review your meal' }).waitFor(); await p.getByText('Steamed rice').first().waitFor();
  },
  async phiq(p) { await p.goto(root + '/home'); await p.getByRole('button', { name: 'Ask Phiq' }).click(); await p.getByLabel('Ask Phiq a question').fill('My bench press has stalled. What should I change?'); await p.getByLabel('Ask Phiq a question').press('Enter'); await p.getByText('aim for one more rep').waitFor(); },
  async nutrition(p) { await p.goto(root + '/scan'); await p.getByText('Protein').first().waitFor(); },
};
await Promise.all(Object.entries(flows).map(async ([name, run]) => {
  const c = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
  await c.addInitScript(() => sessionStorage.setItem('pq-whats-new-shown', '1')); await c.addCookies([{ name: 'pqdemo', value: 'promo-' + name + Date.now(), url: root }]);
  const p = await c.newPage(); p.setDefaultTimeout(30000);
  try {
    await run(p); await p.getByText('Everything is up to date').waitFor({ state: 'hidden' }); await p.waitForTimeout(700); await p.screenshot({ path: `${raw}${name}.png` });
    execFileSync('python', ['-c', `from PIL import Image;Image.open('${raw}${name}.png').convert('RGB').save('promo/public/app/${name}.webp',quality=84,method=6)`]); console.log('ok', name);
  } catch (e) { console.log('FAILED', name, e.message.slice(0, 260)); await p.screenshot({ path: `${raw}${name}-fail.png` }); }
}));
await b.close();
