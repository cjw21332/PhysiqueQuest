// Rasterises the albedo, metal and silhouette layers of every badge for enamel.py. node scripts/badges/raster.mjs <dir> [ids|all] [px]
import { createRequire } from 'node:module'; import { pathToFileURL } from 'node:url'; import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const { chromium } = createRequire(process.cwd() + '/')('@playwright/test');
const { ART } = await import('./art.mjs'); const { layer } = await import('./flat.mjs');
const { badgeMeta } = await import(pathToFileURL(process.cwd() + '/sections/Quests Section/badgeCatalog.ts'));
const [dir, pick = 'all', px = '1536'] = process.argv.slice(2), ids = Object.keys(ART).filter(id => pick === 'all' || pick.split(',').includes(id)); mkdirSync(dir, { recursive: true });
const font = readFileSync('public/fonts/Inter-Variable.ttf').toString('base64');
const b = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' }); let i = 0;
await Promise.all([1, 2, 3, 4].map(async () => { const p = await b.newPage({ viewport: { width: +px, height: +px } });
  await p.setContent(`<style>@font-face{font-family:Inter;src:url(data:font/ttf;base64,${font});font-weight:100 900}body{margin:0;background:transparent}svg{display:block;width:${px}px;height:${px}px}</style><p style="font:800 1px Inter">1</p><div></div>`); await p.evaluate(() => document.fonts.ready);
  while (i < ids.length) { const id = ids[i++]; for (const mode of ['albedo', 'metal']) { await p.evaluate(svg => { document.body.lastElementChild.innerHTML = svg; document.querySelector('p').hidden = true; }, layer(id, badgeMeta(id).tier, mode)); await p.screenshot({ path: `${dir}/${id}.${mode}.png`, omitBackground: true }); } } }));
writeFileSync(`${dir}/list.json`, JSON.stringify(ids.map(id => [id, badgeMeta(id).tier]))); await b.close(); console.log(ids.length);
