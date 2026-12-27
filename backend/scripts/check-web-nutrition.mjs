// Live check of the food scanner's web lookup, with the real OpenAI key (each food is one paid search). Saves nothing.
// Start a mixed dish with "dish:". Build first, then: node --env-file=backend/.env backend/scripts/check-web-nutrition.mjs "dish:kare-kare" "boiled pork"
import { findOnWeb } from '../dist/foodscan/services/web-nutrition.js';

const show = page => `${page.kcal} kcal, ${page.protein} g protein, ${page.carbs} g carbs, ${page.fat} g fat, ${page.fiber ?? 'unknown'} g fiber per 100 g (${page.name}, ${page.url})`;
await Promise.all(process.argv.slice(2).map(async food => {
  const started = Date.now(), found = await findOnWeb(food.replace(/^dish:/, '').split('|'), undefined, food.startsWith('dish:'));
  console.log(`${food}, ${((Date.now() - started) / 1000).toFixed(1)} s\n  ${found ? show(found.entry) : 'nothing good enough found'}${found?.other ? `\n  second page: ${show(found.other)}\n  ${found.agree ? 'the two agree' : 'the two disagree'}` : ''}`);
}));
