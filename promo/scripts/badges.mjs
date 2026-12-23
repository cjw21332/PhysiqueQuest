// Copies the app's badges to the early-access page: pictures and the words that go with them.
// Run from the repo root after badges change: node promo/scripts/badges.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const quests = '../../frontend/sections/Quests%20Section/';
const { buildBadgeCollection } = await import(quests + 'badgeProgress.ts');
const { badgeMeta, TIER_LABEL, TIER_ORDER } = await import(quests + 'badgeCatalog.ts');
const nobody = { activity: { timezone: 'UTC', level: 1, activityDates: [] }, workouts: [], saved: [], ranking: null, summary: null, nutrition: null, profile: { weight: '80', weightUnit: 'kg' } };
const badges = buildBadgeCollection(nobody).map(({ id, title }) => { const { tier, feat } = badgeMeta(id); return { id, title, tier: TIER_LABEL[tier], feat, order: TIER_ORDER.indexOf(tier) }; })
  .sort((a, b) => a.order - b.order).map(({ order, ...badge }) => badge);
mkdirSync('promo/public/badges', { recursive: true });
writeFileSync('promo/app/badges.json', JSON.stringify(badges, null, 1) + '\n');
execFileSync('python', ['-c', `
from PIL import Image; import sys
for i in sys.argv[1:]:
    a = Image.open(f'frontend/public/badges/{i}.webp').convert('RGBA')
    for size, end in ((640, ''), (176, '-s')): a.resize((size, size), Image.LANCZOS).save(f'promo/public/badges/{i}{end}.webp', quality=82, method=6)
`, ...badges.map(b => b.id)]);
console.log(badges.length, 'badges');
