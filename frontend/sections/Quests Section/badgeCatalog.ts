/**
 * What every badge is: its family (field colour), its rarity (frame shape and metal), its symbol and milestone number,
 * and what earning it means. BadgeCrest.tsx draws the picture from this.
 */
export type BadgeCategory = 'personal' | 'rhythm' | 'forge' | 'iron' | 'fuel' | 'questline' | 'ascension';
export type BadgeTier = 'common' | 'rare' | 'epic' | 'legendary';

/** `field` colours the badge (light, dark); `glow`, `ground` and `deep` are the full-screen and share-image background. */
export const BADGE_CATEGORIES: { id: BadgeCategory; name: string; field: [string, string]; glow: string; ground: string; deep: string }[] = [
  { id: 'rhythm', name: 'Streaks', field: ['#e58a1f', '#9a4a06'], glow: '#a8570c', ground: '#7a3a05', deep: '#4a2303' },
  { id: 'forge', name: 'Workouts', field: ['#168a63', '#07402d'], glow: '#1c8a62', ground: '#0b5d42', deep: '#073b2b' },
  { id: 'iron', name: 'Strength', field: ['#4a5650', '#171c19'], glow: '#46514b', ground: '#262d29', deep: '#151a17' },
  { id: 'fuel', name: 'Food and water', field: ['#3a97cf', '#114567'], glow: '#1f6f9c', ground: '#114567', deep: '#0b2e46' },
  { id: 'questline', name: 'Quests', field: ['#17988e', '#0a4a45'], glow: '#137a72', ground: '#0a4a45', deep: '#06302d' },
  { id: 'ascension', name: 'Levels and rank', field: ['#8d6be0', '#40278a'], glow: '#6a4bc0', ground: '#40278a', deep: '#281759' },
  { id: 'personal', name: 'Your goals', field: ['#d8574a', '#7c1f17'], glow: '#a8372c', ground: '#7c1f17', deep: '#4f120d' },
];

/** The star with eight soft points, on the 200 x 200 board. */
function star() {
  const at = (radius: number, degrees: number) => [100 + radius * Math.cos((degrees - 90) * Math.PI / 180), 100 + radius * Math.sin((degrees - 90) * Math.PI / 180)];
  const text = (point: number[]) => point.map(value => value.toFixed(1)).join(' '), mix = (from: number[], to: number[]) => from.map((value, i) => value + (to[i] - value) * .78);
  return Array.from({ length: 8 }, (_, k) => {
    const tip = at(99, k * 45), from = at(79, k * 45 - 22.5), to = at(79, k * 45 + 22.5);
    return `${k ? 'L' : 'M'}${text(from)} L${text(mix(from, tip))} Q${text(tip)} ${text(mix(to, tip))}`;
  }).join(' ') + 'Z';
}

/** Outline (200 x 200 board) and the four metal stops of each rarity. */
export const TIER_ART: Record<BadgeTier, { d: string; metal: [string, string, string, string] }> = {
  common: { metal: ['#f3c9a2', '#b8713c', '#7c4319', '#d99a66'], d: 'M100 8 C151 8 192 49 192 100 C192 151 151 192 100 192 C49 192 8 151 8 100 C8 49 49 8 100 8Z' },
  rare: { metal: ['#ffffff', '#a9b4b8', '#69777d', '#dbe2e4'], d: 'M88 9 Q100 2 112 9 L173 44 Q185 51 185 65 L185 135 Q185 149 173 156 L112 191 Q100 198 88 191 L27 156 Q15 149 15 135 L15 65 Q15 51 27 44Z' },
  epic: { metal: ['#fff0b3', '#e0a63a', '#94630f', '#f7d57a'], d: 'M100 4 C122 19 149 25 176 24 Q187 24 187 36 V96 C187 146 150 179 100 197 C50 179 13 146 13 96 V36 Q13 24 24 24 C51 25 78 19 100 4Z' },
  legendary: { metal: ['#fff0b3', '#e8b13f', '#8f5d0b', '#ffe08a'], d: star() },
};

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

const SERIES_ICON: Record<string, string> = { streak: 'Flame', workouts: 'Dumbbell', variety: 'Shapes', calories: 'Zap', lift: 'Weight', volume: 'Layers', hydration: 'Droplet', goal: 'ListChecks', gauntlet: 'Swords', oath: 'ShieldCheck', 'self-made': 'ScrollText', top: 'Trophy' };
/** Badges outside a numbered series, plus the two numbered ids that carry no number. */
const SINGLE_ART: Record<string, [icon: string, num?: string]> = {
  'seven-suns': ['CalendarCheck'], 'weekend-vanguard': ['CalendarDays'], 'first-workout': ['Dumbbell'], 'early-bird': ['Sunrise'], 'night-owl': ['Moon'], 'phoenix': ['RotateCcw'],
  'personal-record': ['TrendingUp'], 'macro-master': ['ChartPie'], 'summit': ['Mountain'], 'top-1': ['Crown'],
  'level-beginner': ['ChevronsUp', '1'], 'level-amateur': ['ChevronsUp', '5'], 'level-pro': ['ChevronsUp', '15'], 'level-veteran': ['ChevronsUp', '30'],
};

/** The symbol (a lucide icon name, `Award` for an unknown id) and the milestone printed under it, or '' for none. */
export function badgeArt(id: string): { symbol: string; num: string } {
  const single = SINGLE_ART[id];
  if (single) return { symbol: single[0], num: single[1] ?? '' };
  const [, series = '', raw] = /^([a-z-]+?)-(\d+)$/.exec(id) ?? [];
  const n = Number(raw);
  return SERIES_ICON[series] ? { symbol: SERIES_ICON[series], num: n >= 1000 ? `${n / 1000}K` : String(n) } : { symbol: 'Award', num: '' };
}
