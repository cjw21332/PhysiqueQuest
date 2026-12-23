// Draws the link preview (public/og-it-all-adds-up.jpg, 1200x630): the page's own first screen, without its button.
// Start the site (npm run dev in promo/), then from the repo root: node promo/scripts/make-og.mjs
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('../../node_modules/playwright-core');
const b = await chromium.launch({ executablePath: ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync) });
const p = await b.newPage({ viewport: { width: 1200, height: 630 } });
await p.goto('http://localhost:3100/'); await p.addStyleTag({ content: '.top nav, .top .button, .ask .button, nextjs-portal { display: none !important } .panel h1 { font-size: 104px !important } .panel p { font-size: 23px !important } .ask span { font-size: 21px !important; font-weight: 620; color: #0b5d42 !important }' });
await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(2500);
await p.screenshot({ path: 'promo/public/og-it-all-adds-up.jpg', type: 'jpeg', quality: 90 }); await b.close();
