/**
 * Finds the library exercise a written name means: "Overhand DB Row", "Chest-Supported Row", "Skullcrushers".
 * A match brings the demo, the steps and the camera's movement pattern with it, so a wrong one is worse than none:
 * the movement must be the same, stated equipment must agree, and opposite positions never match.
 */
export type MatchEntry = { id: string; names: string[]; equipment: string[] };
export type Match = { id: string; score: number; /** The same exercise, or the closest one to show. */ exact: boolean };

// Spelling and gym shorthand, longest phrases first. A word on the right is what the libraries use.
const PHRASES: [RegExp, string][] = [
  [/\([^)]*\b(back pov|side pov|male|female|version \d+)\b[^)]*\)/g, ' '], [/[’']/g, ''],
  [/^\s*bench\s*$/g, 'bench press'], [/^\s*dips?\s*$/g, 'chest dip'], [/^\s*(?:bodyweight |weighted )dips?\s*$/g, 'chest dip'],
  [/\bcgbp\b/g, 'close grip bench press'], [/\bohp\b/g, 'overhead press'], [/\brdls?\b/g, 'romanian deadlift'], [/\bsldl\b/g, 'stiff leg deadlift'], [/\bbss\b/g, 'bulgarian split squat'],
  [/\bdbs?\b/g, 'dumbbell'], [/\bbb\b/g, 'barbell'], [/\bkbs?\b/g, 'kettlebell'], [/\bbw\b/g, 'bodyweight'], [/\be ?z[ -]?(?:curl )?bar\b/g, 'ezbar'], [/\btrap[ -]?bar\b|\bhex bar\b/g, 'trapbar'], [/\bt[ -]bar\b/g, 'tbar'],
  [/\bsmith(?:[ -]machine)?\b/g, 'smith'], [/\bresistance bands?\b|\bbands\b/g, 'band'], [/\bpull[ -]?up bar\b/g, ' '], [/\bstability ball\b|\bswiss ball\b|\bexercise ball\b/g, 'ball'],
  [/\b(?:rear|reverse)[ -]pec[ -]?dec?k\b/g, 'machine reverse fly'], [/\bpec[ -]?dec?k\b|\bbutterfly machine\b/g, 'machine fly'],
  [/\bskull ?-?crushers?\b/g, 'lying triceps extension'], [/\bfrench press\b/g, 'overhead triceps extension'], [/\brope push ?-?downs?\b/g, 'triceps pushdown rope'], [/\b(?:tricep|triceps) (?:push|press)[ -]?downs?\b|\bpush[ -]?downs?\b|\bpress ?downs?\b/g, 'triceps pushdown'],
  [/\bpull[ -]?downs?\b/g, 'pulldown'], [/\bpull[ -]?ups?\b/g, 'pullup'], [/\bchin[ -]?ups?\b/g, 'chinup'], [/\bpush[ -]?ups?\b|\bpress[ -]?ups?\b/g, 'pushup'], [/\bsit[ -]?ups?\b/g, 'situp'], [/\bstep[ -]?ups?\b/g, 'stepup'], [/\bpull[ -]?overs?\b/g, 'pullover'], [/\bget[ -]?ups?\b/g, 'getup'], [/\bpull[ -]?aparts?\b/g, 'pullapart'], [/\broll ?-?outs?\b/g, 'rollout'],
  [/\bfl(?:y|ye|yes|ies|ys)\b/g, 'fly'], [/\bcross ?-?overs?\b/g, 'fly crossover'], [/\bmilitary press\b|\bshoulder press\b|\bstrict press\b/g, 'overhead press'], [/\bside laterals?\b|\blateral raises?\b|\bside raises?\b|\bside lateral raises?\b/g, 'lateral raise'],
  [/\b(seated|standing) press\b/g, '$1 overhead press'], [/\brear delts?\b|\breverse delts?\b|\bdeltoid rear\b/g, 'reardelt'], [/\bchest[ -]supported\b/g, 'incline'], [/\bbent[ -]?over\b/g, 'bentover'],
  [/\bunder ?hand(?:ed)?\b|\bsupinated\b|\breverse[ -]grip\b/g, 'reversegrip'], [/\bover ?hand(?:ed)?\b|\bpronated\b|\bregular grip\b/g, ' '], [/\bneutral(?:[ -]grip)?\b|\bpalms (?:in|facing)\b|\bv[ -]?bar\b/g, 'neutralgrip'], [/\bclose[ -]?grip\b|\bnarrow[ -]?grip\b/g, 'closegrip'], [/\bwide[ -]?grip\b/g, 'widegrip'],
  [/\b(?:one|single|1)[ -]?arm(?:ed)?\b|\bunilateral\b/g, 'singlearm'], [/\b(?:one|single|1)[ -]?leg(?:ged)?\b/g, 'singleleg'], [/\balternat(?:e|ing)\b/g, 'alternating'], [/\bstiff[ -]?leg(?:ged)?\b|\bstraight[ -]?leg(?:ged)?\b/g, 'stiffleg'], [/\bstraight[ -]?arm\b/g, 'straightarm'],
  [/\blow[ -]to[ -]high\b|\bupward\b/g, 'lowtohigh'], [/\bhigh[ -]to[ -]low\b|\bdownward\b/g, 'hightolow'], [/\bbehind[ -]the[ -]back\b/g, 'behindback'], [/\bfeet[ -]elevated\b|\bdecline pushup\b/g, 'decline'], [/\bhyper ?-?extensions?\b/g, 'back extension'], [/\broman chair\b|\bcaptains? chair\b/g, 'hanging'],
  [/\bcal(?:ves|f)\b/g, 'calf'], [/\btriceps?\b/g, 'triceps'], [/\bbiceps?\b/g, 'biceps'], [/\babs?\b|\babdominals?\b/g, 'ab'], [/\blever\b|\bleverage\b|\bhammer strength\b/g, 'machine'], [/\bhamstring curls?\b/g, 'leg curl'], [/\bback squats?\b/g, 'squat'], [/\bconventional\b|\bstandard\b|\bclassic\b|\bregular\b|\bbasic\b/g, ' '],
];
const PLURAL = /(?<=[a-z]{3})(?:(?<=ch|sh|ss|x)es|s)$/;
const KEEP_S = new Set(['triceps', 'biceps', 'press', 'cross', 'abs', 'gluteus']);
const SKIP = new Set(['the', 'with', 'on', 'and', 'a', 'an', 'of', 'to', 'in', 'for', 'your', 'exercise', 'bar', 'grip', 'attachment', 'style', 'using', 'at', 'or', 'raised', 'weight', 'v', 'machine' /* kept apart, as equipment */]);
const TOOLS: Record<string, string> = { barbell: 'barbell', ezbar: 'ezbar', trapbar: 'trapbar', dumbbell: 'dumbbell', kettlebell: 'kettlebell', cable: 'cable', smith: 'smith', band: 'band', machine: 'machine', sled: 'machine', bodyweight: 'bodyweight', ball: 'ball', suspension: 'suspension', trx: 'suspension', ring: 'ring', landmine: 'landmine', bosu: 'bosu', sandbag: 'sandbag', rope: 'rope', medicine: 'medicine' };
/** The word that says what the body does. Two names match only when these agree. */
const MOVES = new Set(['row', 'press', 'curl', 'fly', 'raise', 'squat', 'deadlift', 'lunge', 'extension', 'pushdown', 'pulldown', 'pullup', 'chinup', 'pushup', 'situp', 'stepup', 'pullover', 'dip', 'crunch', 'plank', 'shrug', 'thrust', 'bridge', 'twist', 'kickback', 'rollout', 'pullapart', 'pull', 'swing', 'clean', 'snatch', 'jerk', 'thruster', 'getup', 'stretch', 'carry', 'walk', 'jump', 'hold', 'climber', 'burpee', 'rotation', 'circle', 'adduction', 'abduction', 'bend', 'chop', 'hang', 'sprint', 'run', 'morning', 'superman', 'hyperextension', 'jack', 'wipers', 'roll', 'drag', 'kick', 'crawl', 'throw', 'slam', 'hinge', 'tuck', 'flexion', 'dorsiflexion']);
/** Where the body is or which way it turns. Missing on one side is a small difference; a clash is a different exercise. */
const CLASH = [['incline', 'decline'], ['incline', 'flat'], ['seated', 'standing'], ['seated', 'lying'], ['standing', 'lying'], ['kneeling', 'lying'], ['front', 'behindback'], ['front', 'lateral'], ['front', 'reardelt'], ['lateral', 'reardelt'], ['reversegrip', 'neutralgrip'], ['closegrip', 'widegrip'], ['lowtohigh', 'hightolow'], ['upright', 'bentover'], ['leg', 'calf'], ['overhead', 'chest'], ['overhead', 'bench'], ['chest', 'leg'], ['singlearm', 'alternating']];
const POSITION = new Set(['incline', 'decline', 'reversegrip', 'neutralgrip', 'closegrip', 'widegrip', 'singlearm', 'singleleg', 'alternating', 'seated', 'standing', 'lying', 'kneeling', 'bentover', 'floor', 'flat', 'bench', 'rope']);
/** Words that turn a move into another one, so they must be on both sides. */
const DEFINING = new Set(['upright', 'reardelt', 'lateral', 'front', 'calf', 'leg', 'wrist', 'neck', 'hip', 'romanian', 'stiffleg', 'sumo', 'bulgarian', 'split', 'goblet', 'hack', 'overhead', 'face', 'lat', 'preacher', 'hammer', 'concentration', 'spider', 'drag', 'triceps', 'chest', 'glute', 'hanging', 'reverse', 'side', 'russian', 'bicycle', 'arnold', 'pike', 'diamond', 'straightarm', 'decline', 'incline', 'singleleg', 'ab', 'back', 'jump', 'walking', 'box', 'pistol', 'inverted', 'renegade', 'pendlay', 'tbar', 'seal', 'zottman', 'nordic', 'donkey', 'good', 'dead', 'lowtohigh', 'hightolow', 'reversegrip']);

/** Low enough that a left-out "bent-over" or "bench" is still the same exercise; checked against the 1,500 older names. */
const EXACT = 0.835;
/** What people mean when a name states no equipment. */
const USUAL: [string[], string[]][] = [[['leg', 'curl'], ['machine']], [['leg', 'extension'], ['machine']], [['leg', 'press'], ['machine']], [['pulldown'], ['cable']], [['pushdown'], ['cable']], [['face', 'pull'], ['cable']], [['lateral', 'raise'], ['dumbbell']], [['hammer', 'curl'], ['dumbbell']], [['reardelt'], ['dumbbell']], [['calf', 'raise'], ['machine', 'bodyweight']], [['goblet'], ['dumbbell']], [['arnold'], ['dumbbell']], [['concentration'], ['dumbbell']], [['lunge'], ['bodyweight', 'dumbbell']], [['fly'], ['dumbbell']], [['incline', 'curl'], ['dumbbell']], [['split', 'squat'], ['dumbbell', 'bodyweight']], [['hack'], ['machine']]];

type Parsed = { words: Set<string>; moves: Set<string>; tools: Set<string> };
export function parseExercise(name: string, equipment = ''): Parsed {
  let text = ` ${name.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')} `;
  for (const [pattern, word] of PHRASES) text = text.replace(pattern, ` ${word} `);
  const words = new Set<string>(), moves = new Set<string>(), tools = new Set<string>();
  for (let word of text.split(/[^a-z0-9]+/)) {
    if (!word) continue;
    if (!KEEP_S.has(word) && word !== 'press' && !word.endsWith('ss')) word = word.replace(PLURAL, '');
    if (Object.hasOwn(TOOLS, word)) { tools.add(TOOLS[word]); continue; }
    if (SKIP.has(word) || /^\d+$/.test(word)) continue;
    if (MOVES.has(word)) moves.add(word);
    words.add(word);
  }
  if (!tools.size && equipment) for (const tool of parseExercise(equipment).tools) tools.add(tool);
  return { words, moves, tools };
}

type Indexed = MatchEntry & { parsed: Parsed[]; tools: Set<string> };
export type MatchIndex = { rows: Indexed[]; byWord: Map<string, Indexed[]>; weight: (word: string) => number };
export function buildMatchIndex(entries: MatchEntry[]): MatchIndex {
  const rows = entries.map(entry => ({ ...entry, parsed: entry.names.map(name => parseExercise(name)), tools: new Set(entry.equipment.flatMap(item => [...parseExercise(item).tools])) }));
  const count = new Map<string, number>(), byWord = new Map<string, Indexed[]>();
  for (const row of rows) for (const word of new Set(row.parsed.flatMap(item => [...item.words]))) {
    count.set(word, (count.get(word) ?? 0) + 1);
    if (!byWord.has(word)) byWord.set(word, []);
    byWord.get(word)!.push(row);
  }
  return { rows, byWord, weight: word => Math.log(1 + rows.length / (1 + (count.get(word) ?? 0))) };
}

function scoreOf(wanted: Parsed, found: Parsed, tools: Set<string>, weight: MatchIndex['weight']) {
  // "Overhead Triceps" leaves the movement out: every word it does have must be there.
  if (!wanted.moves.size ? ![...wanted.words].every(word => found.words.has(word)) || !wanted.words.size : ![...wanted.moves].every(move => found.moves.has(move)) || found.moves.size > wanted.moves.size) return 0;
  if (CLASH.some(([a, b]) => wanted.words.has(a) && found.words.has(b) || wanted.words.has(b) && found.words.has(a))) return 0;
  // A fly opens or closes the arms; the name's one word for that decides which muscles work.
  const back = (item: Parsed) => item.words.has('reverse') || item.words.has('reardelt');
  if (wanted.moves.has('fly') && back(wanted) !== back(found)) return 0;
  // Equipment that is stated must agree. What the name leaves out is taken as the usual bar or bodyweight below.
  const has = found.tools.size ? found.tools : tools;
  if (has.size && [...wanted.tools].some(tool => tool !== 'ball' && tool !== 'bodyweight' && !has.has(tool))) return 0;
  if (wanted.tools.has('bodyweight') && [...has].some(tool => tool !== 'bodyweight' && tool !== 'ball')) return 0;
  if (wanted.tools.size && !wanted.tools.has('bodyweight') && !has.size) return 0;
  let shared = 0, missing = 0, extra = 0;
  const cost = (word: string) => weight(word) * (word === 'bentover' ? 0.12 : word === 'singlearm' || word === 'singleleg' || word === 'alternating' ? 0.8 : DEFINING.has(word) ? 1.6 : POSITION.has(word) ? 0.45 : 1);
  for (const word of wanted.words) if (found.words.has(word)) shared += cost(word); else missing += cost(word);
  for (const word of found.words) if (!wanted.words.has(word)) extra += cost(word);
  const usual = USUAL.find(([pattern]) => pattern.every(word => wanted.words.has(word)))?.[1] ?? ['barbell', 'bodyweight'];
  const plain = wanted.tools.size || !has.size && !usual.includes('machine') || usual.some(tool => has.has(tool)) ? 1 : 0.93;
  return shared / (shared + missing + extra || 1) * plain * (wanted.tools.has('ball') === has.has('ball') ? 1 : 0.8);
}

/** `loose` accepts the closest exercise to show; without it only the same exercise counts. */
export function matchExercise(index: MatchIndex, name: string, equipment = '', loose = true): Match | null {
  const wanted = parseExercise(name, equipment), found = bestMatch(index, wanted, loose);
  if (found || !loose || !wanted.tools.size) return found;
  // Nothing with that equipment: the same movement done with another, only when the rest of the name fits well.
  const other = bestMatch(index, { ...wanted, tools: new Set() }, true);
  return other && other.score >= 0.75 ? { ...other, exact: false } : null;
}
function bestMatch(index: MatchIndex, wanted: Parsed, loose: boolean): Match | null {
  if (!wanted.words.size) return null;
  const pool = new Set<Indexed>();
  for (const word of wanted.moves.size ? wanted.moves : wanted.words) for (const row of index.byWord.get(word) ?? []) pool.add(row);
  let best: Match | null = null, shortest = Infinity;
  for (const row of pool) for (const found of row.parsed) {
    const score = scoreOf(wanted, found, row.tools, index.weight);
    // On a tie the plainer name wins, then the library that comes first.
    if (score > (best?.score ?? 0) + 1e-6 || best && Math.abs(score - best.score) <= 1e-6 && found.words.size < shortest) { best = { id: row.id, score, exact: score >= EXACT }; shortest = found.words.size; }
  }
  return best && best.score >= (loose ? 0.55 : EXACT) ? best : null;
}
