// Renders the 1200x630 link-preview card (public/og-early-access.jpg) used when the site is shared.
// Usage: node scripts/make-og.mjs  (uses the repo's Playwright and sharp)
import { chromium } from '@playwright/test';
import sharp from 'sharp';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const pub = new URL('../public/', import.meta.url);
const font = new URL('../../frontend/public/fonts/Inter-Variable.ttf', import.meta.url);
const data = (file, type) => `data:${type};base64,${readFileSync(new URL(file, pub)).toString('base64')}`;
const icon = data('physiquequest-icon.png', 'image/png');
const home = data('landing/home.webp', 'image/webp');
const coach = data('landing/coach.webp', 'image/webp');

const html = `<!doctype html><html><head><style>
@font-face { font-family: Inter; src: url(data:font/ttf;base64,${readFileSync(font).toString('base64')}); font-weight: 100 900; }
* { box-sizing: border-box; margin: 0; }
body { width: 1200px; height: 630px; overflow: hidden; font-family: Inter, sans-serif; color: #f8fafc;
  background: radial-gradient(circle at 18% 20%, #14532d 0, transparent 45%), radial-gradient(circle at 85% 90%, #115e59 0, transparent 45%), #0b0f15; }
.wrap { position: relative; height: 100%; padding: 60px 0 56px 72px; display: flex; flex-direction: column; }
.brand { display: flex; align-items: center; gap: 16px; font-size: 30px; font-weight: 800; letter-spacing: -.01em; }
.brand img { width: 56px; height: 56px; border-radius: 14px; }
.ea { display: flex; align-items: center; gap: 10px; margin-left: 10px; font-size: 17px; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; color: #bbf7d0; padding: 9px 16px; border-radius: 999px; background: rgb(34 197 94 / .14); border: 1px solid rgb(74 222 128 / .4); }
.ea i { width: 9px; height: 9px; border-radius: 50%; background: #4ade80; box-shadow: 0 0 12px #4ade80; }
h1 { margin-top: 40px; font-size: 62px; line-height: 1.02; letter-spacing: -.035em; font-weight: 800; width: 560px; position: relative; z-index: 2; }
h1 em { font-style: normal; background: linear-gradient(90deg, #4ade80, #2dd4bf); -webkit-background-clip: text; color: transparent; }
.tags { margin-top: 30px; display: flex; gap: 10px; flex-wrap: wrap; width: 600px; }
.tags span { font-size: 20px; font-weight: 600; color: #cbd5e1; padding: 10px 18px; border-radius: 999px;
  background: linear-gradient(180deg, rgb(255 255 255 / .09), rgb(255 255 255 / .03)); border: 1px solid rgb(255 255 255 / .12); box-shadow: inset 0 1px 0 rgb(255 255 255 / .15); }
.cta { margin-top: auto; width: fit-content; display: flex; align-items: center; gap: 14px; font-size: 24px; font-weight: 800; color: #04130a;
  background: linear-gradient(180deg, #34d36f, #1fb455); padding: 16px 28px; border-radius: 18px; box-shadow: inset 0 1px 0 rgb(255 255 255 / .45), 0 16px 50px -12px #22c55eaa; }
.phone { position: absolute; width: 280px; aspect-ratio: 390 / 844; border-radius: 44px; padding: 10px;
  background: linear-gradient(160deg, #3a4a60, #121923 38%, #1c2533); box-shadow: 0 0 0 1px #445570, 0 40px 90px -20px #000, 0 30px 120px -40px #22c55e88; }
.phone img { width: 100%; height: 100%; object-fit: cover; object-position: top; border-radius: 34px; display: block; }
.p1 { right: 64px; top: 64px; transform: rotate(6deg); }
.p2 { right: 270px; top: 130px; transform: rotate(-7deg); opacity: .85; }
</style></head><body><div class="wrap">
<div class="brand"><img src="${icon}">PhysiqueQuest<span class="ea"><i></i>Early access · Invite-only</span></div>
<h1>Your AI fitness coach, <em>in your pocket.</em></h1>
<div class="tags"><span>AI coach</span><span>Food tracking</span><span>Quests</span></div>
<div class="cta">Get early access</div>
<div class="phone p2"><img src="${coach}"></div>
<div class="phone p1"><img src="${home}"></div>
</div></body></html>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
await page.setContent(html, { waitUntil: 'load' });
await page.evaluate(() => document.fonts.ready);
// New filename so Threads and other apps fetch the new card instead of a cached old one.
const out = fileURLToPath(new URL('og-early-access.jpg', pub));
// JPEG under ~300 KB: WhatsApp and Messenger skip large or WebP previews.
await sharp(await page.screenshot()).jpeg({ quality: 86, mozjpeg: true }).toFile(out);
await browser.close();
console.log('saved', out);
