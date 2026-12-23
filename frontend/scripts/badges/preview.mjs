// node scripts/badges/preview.mjs <out.png> <family|all|ids> : flat contact sheet of the artwork (from frontend/).
import { createRequire } from 'node:module'; import { pathToFileURL } from 'node:url'; import { readFileSync } from 'node:fs';
const { chromium } = createRequire(process.cwd() + '/')('@playwright/test');
const { ART } = await import('./art.mjs'); const { layer } = await import('./flat.mjs');
const { badgeMeta } = await import(pathToFileURL(process.cwd() + '/sections/Quests Section/badgeCatalog.ts'));
const [out, pick = 'all', px = 300] = process.argv.slice(2), ids = Object.keys(ART).filter(id => pick === 'all' || pick.split(',').includes(id) || ART[id].family === pick);
const font = readFileSync('public/fonts/Inter-Variable.ttf').toString('base64');
const b = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' }), p = await b.newPage({ viewport: { width: 5 * (+px + 16) + 16, height: 400 } });
const scope = (svg, i) => svg.replace(/id="(\w)"/g, `id="$1${i}"`).replace(/url\(#(\w)\)/g, `url(#$1${i})`).replace('width="400" height="400"', `width="${px}" height="${px}"`);
await p.setContent(`<style>@font-face{font-family:Inter;src:url(data:font/ttf;base64,${font});font-weight:100 900}body{margin:16px;background:#faf7f1;display:flex;flex-wrap:wrap;gap:16px;font:12px Inter}figure{margin:0;width:${px}px;text-align:center}</style>` + ids.map((id, i) => `<figure>${scope(layer(id, badgeMeta(id).tier, 'flat'), i)}<br>${id}</figure>`).join(''));
await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(300); await p.screenshot({ path: out, fullPage: true }); await b.close(); console.log(ids.length);
