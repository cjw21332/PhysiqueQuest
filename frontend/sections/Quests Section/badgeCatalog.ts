/**
 * What every badge is: its family (silhouette and enamel colours), its rarity (the metal) and what earning it means.
 * The pictures are drawn in scripts/badges/art.mjs and rendered into public/badges; run that again after changing a shape, a ground or a rarity.
 */
export type BadgeCategory = 'personal' | 'rhythm' | 'forge' | 'iron' | 'fuel' | 'questline' | 'ascension';
export type BadgeTier = 'common' | 'rare' | 'epic' | 'legendary';

/** `shape` is the medal's outline on a 400 x 400 board; `ground` and `band` are its two main enamels. */
export const BADGE_CATEGORIES: { id: BadgeCategory; name: string; ground: string; band: string; shape: string }[] = [
  { id: 'personal', name: 'Yours alone', ground: '#4e213b', band: '#7c3350',
    shape: 'M386 200 L385.6 202.9 L384.5 207.7 L382.7 213.6 L380.3 220.3 L377.1 227.7 L373.3 235.5 L368.8 243.8 L363.7 252.3 L358.1 261.1 L351.8 270.0 L345.1 279.0 L338 288 L330.4 296.8 L322.4 305.6 L314.1 314.1 L305.6 322.4 L296.8 330.4 L288 338 L279.0 345.1 L270.0 351.8 L261.1 358.1 L252.3 363.7 L243.8 368.8 L235.5 373.3 L227.7 377.1 L220.3 380.3 L213.6 382.7 L207.7 384.5 L202.9 385.6 L200 386 L197.0 385.6 L192.2 384.5 L186.3 382.7 L179.6 380.3 L172.2 377.1 L164.4 373.3 L156.1 368.8 L147.6 363.7 L138.8 358.1 L129.9 351.8 L120.9 345.1 L112 338 L103.1 330.4 L94.3 322.4 L85.8 314.1 L77.5 305.6 L69.6 296.8 L62 288 L54.8 279.0 L48.1 270.0 L41.9 261.1 L36.2 252.3 L31.1 243.8 L26.6 235.5 L22.8 227.7 L19.7 220.3 L17.2 213.6 L15.4 207.7 L14.3 202.9 L14 200 L14.3 197.0 L15.4 192.2 L17.2 186.3 L19.7 179.6 L22.8 172.2 L26.6 164.4 L31.1 156.1 L36.2 147.6 L41.9 138.8 L48.1 129.9 L54.8 120.9 L62 112 L69.6 103.1 L77.5 94.3 L85.8 85.8 L94.3 77.5 L103.1 69.6 L112 62 L120.9 54.8 L129.9 48.1 L138.8 41.9 L147.6 36.2 L156.1 31.1 L164.4 26.6 L172.2 22.8 L179.6 19.7 L186.3 17.2 L192.2 15.4 L197.0 14.3 L200 14 L202.9 14.3 L207.7 15.4 L213.6 17.2 L220.3 19.7 L227.7 22.8 L235.5 26.6 L243.8 31.1 L252.3 36.2 L261.1 41.9 L270.0 48.1 L279.0 54.8 L288 62 L296.8 69.6 L305.6 77.5 L314.1 85.8 L322.4 94.3 L330.4 103.1 L338 112 L345.1 120.9 L351.8 129.9 L358.1 138.8 L363.7 147.6 L368.8 156.1 L373.3 164.4 L377.1 172.2 L380.3 179.6 L382.7 186.3 L384.5 192.2 L385.6 197.0 Z' },
  { id: 'rhythm', name: 'Rhythm', ground: '#7d2418', band: '#c9452a',
    shape: 'M26 200 a174 174 0 1 0 348 0 a174 174 0 1 0 -348 0 Z' },
  { id: 'forge', name: 'The Forge', ground: '#0b5d42', band: '#073b2b',
    shape: 'M200 22 C240 48 296 58 354 56 V196 C354 292 284 350 200 382 C116 350 46 292 46 196 V56 C104 58 160 48 200 22 Z' },
  { id: 'iron', name: 'Iron', ground: '#25323c', band: '#7f97a4',
    shape: 'M160.1 33 Q200 10 239.8 33 L324.7 82 Q364.5 105 364.5 151 L364.5 249 Q364.5 295 324.7 318 L239.8 367 Q200 390 160.1 367 L75.3 318 Q35.4 295 35.4 249 L35.4 151 Q35.4 105 75.3 82 Z' },
  { id: 'fuel', name: 'Fuel', ground: '#11697c', band: '#0a4050',
    shape: 'M200 14 C244 92 352 150 352 244 A152 138 0 0 1 48 244 C48 150 156 92 200 14 Z' },
  { id: 'questline', name: 'Questline', ground: '#4b2c18', band: '#c98a1f',
    shape: 'M167.2 35.2 A47 47 0 0 1 232.7 35.2 A47 47 0 0 1 293.3 60.3 A47 47 0 0 1 339.6 106.6 A47 47 0 0 1 364.7 167.2 A47 47 0 0 1 364.7 232.7 A47 47 0 0 1 339.6 293.3 A47 47 0 0 1 293.3 339.6 A47 47 0 0 1 232.7 364.7 A47 47 0 0 1 167.2 364.7 A47 47 0 0 1 106.6 339.6 A47 47 0 0 1 60.3 293.3 A47 47 0 0 1 35.2 232.7 A47 47 0 0 1 35.2 167.2 A47 47 0 0 1 60.3 106.6 A47 47 0 0 1 106.6 60.3 A47 47 0 0 1 167.2 35.2 Z' },
  { id: 'ascension', name: 'Ascension', ground: '#15244a', band: '#3f5590',
    shape: 'M52 176 A148 152 0 0 1 348 176 V346 a28 28 0 0 1 -28 28 H80 a28 28 0 0 1 -28 -28 Z' },
];

export const TIER_LABEL: Record<BadgeTier, string> = { common: 'Common', rare: 'Rare', epic: 'Epic', legendary: 'Legendary' };
export const TIER_ORDER: BadgeTier[] = ['legendary', 'epic', 'rare', 'common'];

type Meta = { category: BadgeCategory; tier: BadgeTier; /** What earning it means, said afterwards: used on earned badges and on the shared image. */ feat: string };
const tierBy = (value: number, steps: [number, BadgeTier][], base: BadgeTier = 'common'): BadgeTier => steps.reduce<BadgeTier>((tier, [min, next]) => value >= min ? next : tier, base);
const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;

const FIXED: Record<string, Meta> = {
  'seven-suns': { category: 'rhythm', tier: 'epic', feat: 'Active every day from Monday to Sunday' },
  'weekend-vanguard': { category: 'rhythm', tier: 'rare', feat: 'Trained on Saturday and Sunday' },
  'first-workout': { category: 'forge', tier: 'common', feat: 'Finished a first workout' },
  'early-bird': { category: 'forge', tier: 'rare', feat: 'Trained between 5 and 9 in the morning' },
  'night-owl': { category: 'forge', tier: 'rare', feat: 'Finished a workout after 8 at night' },
  'phoenix': { category: 'forge', tier: 'epic', feat: 'Came back to train after two weeks away' },
  'personal-record': { category: 'iron', tier: 'common', feat: 'Beat a personal best' },
  'macro-master': { category: 'fuel', tier: 'epic', feat: '140 g protein, 240 g carbs and 70 g fat in one day' },
  'summit': { category: 'personal', tier: 'legendary', feat: 'Reached a personal target weight' },
  'level-beginner': { category: 'ascension', tier: 'common', feat: 'Reached level 1' },
  'level-amateur': { category: 'ascension', tier: 'rare', feat: 'Reached level 5' },
  'level-pro': { category: 'ascension', tier: 'epic', feat: 'Reached level 15' },
  'level-veteran': { category: 'ascension', tier: 'legendary', feat: 'Reached level 30' },
};

export function badgeMeta(id: string): Meta {
  if (FIXED[id]) return FIXED[id];
  const [, family, raw] = /^([a-z-]+?)-(\d+)$/.exec(id) ?? [];
  const n = Number(raw);
  switch (family) {
    case 'streak': return { category: 'rhythm', tier: tierBy(n, [[7, 'rare'], [30, 'epic'], [100, 'legendary']]), feat: n === 1 ? 'Active for a first day' : `Active ${n} days in a row` };
    case 'workouts': return { category: 'forge', tier: tierBy(n, [[10, 'rare'], [50, 'epic'], [100, 'legendary']]), feat: `Finished ${count(n, 'workout')}` };
    case 'variety': return { category: 'forge', tier: n >= 25 ? 'epic' : 'rare', feat: `Trained ${n} different exercises` };
    case 'calories': return { category: 'forge', tier: tierBy(n, [[1000, 'rare'], [10000, 'epic'], [100000, 'legendary']]), feat: `An estimated ${n.toLocaleString('en-US')} kcal burned in workouts` };
    case 'lift': return { category: 'iron', tier: tierBy(n, [[100, 'epic'], [150, 'legendary']], 'rare'), feat: `Logged a ${n} kg lift` };
    case 'volume': return { category: 'iron', tier: tierBy(n, [[50000, 'rare'], [250000, 'epic']]), feat: `Moved ${n.toLocaleString('en-US')} kg in total` };
    case 'hydration': return { category: 'fuel', tier: tierBy(n, [[7, 'rare'], [50, 'epic'], [100, 'legendary']]), feat: n === 1 ? 'Drank 8 glasses of water in a day' : `Drank 8 glasses of water on ${n} days` };
    case 'goal': return { category: 'questline', tier: tierBy(n, [[7, 'rare'], [14, 'epic'], [30, 'legendary']]), feat: n === 1 ? 'Finished every daily mission in a day' : `Finished every daily mission ${n} days in a row` };
    case 'gauntlet': return { category: 'questline', tier: tierBy(n, [[4, 'epic'], [12, 'legendary']], 'rare'), feat: n === 1 ? 'Finished every weekly challenge' : `Finished every weekly challenge in ${n} weeks` };
    case 'oath': return { category: 'personal', tier: tierBy(n, [[4, 'epic'], [12, 'legendary']], 'rare'), feat: `Trained every planned day for ${count(n, 'week')}` };
    case 'self-made': return { category: 'personal', tier: tierBy(n, [[10, 'epic'], [25, 'legendary']], 'rare'), feat: `Finished ${count(n, 'personal quest')}` };
    case 'top': return { category: 'ascension', tier: n === 1 ? 'legendary' : n <= 10 ? 'epic' : 'rare', feat: n === 1 ? 'First on the all-time leaderboard' : `In the all-time top ${n}` };
    default: return { category: 'questline', tier: 'common', feat: 'Earned in PhysiqueQuest' };
  }
}
