import type { ProgramDay, SavedProgram } from './api';

/**
 * Finds what an imported program leaves out, down to the heads of each muscle, and fills it with exercises for the
 * equipment the person has. It only adds: nothing they wrote is changed. Plain rules, on the phone; notes are sent nowhere.
 */
type Head = 'chestMid' | 'chestUpper' | 'front' | 'side' | 'rear' | 'lats' | 'upperBack' | 'traps' | 'lowerBack' | 'bicepsShort' | 'bicepsLong' | 'brachialis'
  | 'tricepsLateral' | 'tricepsLong' | 'quads' | 'quadsFront' | 'hinge' | 'legCurl' | 'glutes' | 'calves' | 'core';
type Family = 'chest' | 'shoulders' | 'back' | 'biceps' | 'triceps' | 'quads' | 'hams' | 'glutes' | 'calves' | 'core';
export const HEADS: Record<Head, { label: string; family: Family; muscle: string }> = {
  chestMid: { label: 'Middle chest', family: 'chest', muscle: 'Chest' }, chestUpper: { label: 'Upper chest', family: 'chest', muscle: 'Upper chest' },
  front: { label: 'Front delts', family: 'shoulders', muscle: 'Shoulders' }, side: { label: 'Side delts', family: 'shoulders', muscle: 'Side delts' }, rear: { label: 'Rear delts', family: 'shoulders', muscle: 'Rear delts' },
  lats: { label: 'Lats', family: 'back', muscle: 'Lats' }, upperBack: { label: 'Upper back', family: 'back', muscle: 'Upper back' }, traps: { label: 'Traps', family: 'back', muscle: 'Traps' }, lowerBack: { label: 'Lower back', family: 'back', muscle: 'Lower back' },
  bicepsShort: { label: 'Biceps, short head', family: 'biceps', muscle: 'Biceps' }, bicepsLong: { label: 'Biceps, long head', family: 'biceps', muscle: 'Biceps' }, brachialis: { label: 'Brachialis', family: 'biceps', muscle: 'Brachialis' },
  tricepsLateral: { label: 'Triceps, side head', family: 'triceps', muscle: 'Triceps' }, tricepsLong: { label: 'Triceps, long head', family: 'triceps', muscle: 'Triceps' },
  quads: { label: 'Quads', family: 'quads', muscle: 'Quads' }, quadsFront: { label: 'Quads, front', family: 'quads', muscle: 'Quads' },
  hinge: { label: 'Hamstrings and glutes', family: 'hams', muscle: 'Hamstrings' }, legCurl: { label: 'Hamstrings', family: 'hams', muscle: 'Hamstrings' },
  glutes: { label: 'Glutes', family: 'glutes', muscle: 'Glutes' }, calves: { label: 'Calves', family: 'calves', muscle: 'Calves' }, core: { label: 'Core', family: 'core', muscle: 'Core' },
};

// What a move mainly trains. First match wins, so narrow names come before broad ones ("Chest-Supported Row" is a back exercise).
const TRAINS: [RegExp, Head[]][] = [
  [/crunch|plank|(?:leg|knee) raise|sit.?up|ab wheel|russian twist|dead bug|\babs?\b/, ['core']],
  [/cal(?:f|ves)/, ['calves']],
  [/leg curl|hamstring curl|nordic/, ['legCurl']],
  [/leg extension|sissy/, ['quadsFront']],
  [/romanian|\brdl\b|stiff.?leg|good morning|pull.?through|swing/, ['hinge', 'glutes', 'lowerBack']],
  [/deadlift/, ['hinge', 'glutes', 'lowerBack']],
  [/hip thrust|glute|bridge|hip abduct/, ['glutes']],
  [/back extension|hyperextension|superman|bird dog/, ['lowerBack']],
  [/leg press/, ['quads']],
  [/squat|lunge|step.?up/, ['quads', 'glutes']],
  [/shrug|farmer/, ['traps']],
  [/upright row/, ['side', 'traps']],
  [/rear delt|reverse (?:pec|fly|flye)|face pull|pull.?apart|y-t raise/, ['rear']],
  [/(?:lateral|side) raise/, ['side']],
  [/overhead.*(?:tricep|extension)|tricep.*overhead|french press|skull|lying.*tricep/, ['tricepsLong']],
  [/tricep|push.?down|kickback|close.?grip.*(?:bench|press)|diamond/, ['tricepsLateral']],
  [/hammer|reverse.*curl|rope.*curl|zottman|brachialis/, ['brachialis']],
  [/incline.*curl|drag curl|behind.*curl|bayesian|close.?grip.*curl/, ['bicepsLong']],
  // A plain curl trains both heads and leans on neither; counting it here is what makes a long-head move worth adding.
  [/curl/, ['bicepsShort']],
  [/shoulder press|overhead press|\bohp\b|military|arnold|pike push|front raise/, ['front']],
  [/chin.?up/, ['lats', 'bicepsShort']],
  [/pull ?-?down|pull.?up|pullover|straight.?arm/, ['lats']],
  [/\brows?\b/, ['upperBack']],
  [/incline.*(?:press|bench|fly|push)|low.to.high|upward fly|(?:feet.elevated|decline) push|reverse.?grip.*press|incline chest/, ['chestUpper']],
  [/\bdips?\b/, ['chestMid', 'tricepsLateral']],
  [/bench|chest|\bpec\b|\bfl(?:y|ye|ies)\b|push.?up|floor press|crossover/, ['chestMid']],
];
export const headsOf = (name: string): Head[] => TRAINS.find(([pattern]) => pattern.test(name.toLowerCase()))?.[1] ?? [];

type Option = { name: string; equipment: string; muscle: string };
// Best first. A third value means it needs a bench or something to sit on, so floor-only training is never given one.
const OPTIONS: Record<Head, [name: string, tool: string, bench?: true][]> = {
  chestMid: [['Barbell Bench Press', 'Barbell', true], ['Dumbbell Bench Press', 'Dumbbells', true], ['Smith Machine Bench Press', 'Smith machine', true], ['Machine Chest Press', 'Machine'], ['Cable Chest Fly', 'Cable'], ['Dumbbell Floor Press', 'Dumbbells'], ['Barbell Floor Press', 'Barbell'], ['Dumbbell Floor Fly', 'Dumbbells'], ['Push-Up', 'Bodyweight']],
  chestUpper: [['Incline Dumbbell Press', 'Dumbbells', true], ['Incline Smith Machine Press', 'Smith machine', true], ['Incline Barbell Bench Press', 'Barbell', true], ['Low-to-High Cable Fly', 'Cable'], ['Standing Dumbbell Upward Fly', 'Dumbbells'], ['Feet-Elevated Push-Up', 'Bodyweight']],
  front: [['Seated Dumbbell Shoulder Press', 'Dumbbells', true], ['Machine Shoulder Press', 'Machine'], ['Smith Machine Shoulder Press', 'Smith machine', true], ['Overhead Press', 'Barbell'], ['Standing Dumbbell Shoulder Press', 'Dumbbells'], ['Kettlebell Overhead Press', 'Kettlebell'], ['Pike Push-Up', 'Bodyweight']],
  side: [['Cable Lateral Raise', 'Cable'], ['Dumbbell Lateral Raise', 'Dumbbells'], ['Machine Lateral Raise', 'Machine'], ['Band Lateral Raise', 'Resistance bands']],
  rear: [['Cable Face Pull', 'Cable'], ['Reverse Pec Deck', 'Machine'], ['Bent-Over Rear Delt Fly', 'Dumbbells'], ['Band Pull-Apart', 'Resistance bands'], ['Prone Y-T Raise', 'Bodyweight']],
  lats: [['Lat Pulldown', 'Cable'], ['Pull-Up', 'Pull-up bar'], ['Cable Straight-Arm Pulldown', 'Cable'], ['Dumbbell Pullover', 'Dumbbells', true], ['Dumbbell Floor Pullover', 'Dumbbells'], ['Band Lat Pulldown', 'Resistance bands']],
  upperBack: [['Seated Cable Row', 'Cable'], ['Chest-Supported Dumbbell Row', 'Dumbbells', true], ['Barbell Row', 'Barbell'], ['Machine Row', 'Machine'], ['Bent-Over Dumbbell Row', 'Dumbbells'], ['Smith Machine Row', 'Smith machine'], ['Kettlebell Row', 'Kettlebell'], ['Band Row', 'Resistance bands']],
  traps: [['Dumbbell Shrug', 'Dumbbells'], ['Barbell Shrug', 'Barbell'], ['Smith Machine Shrug', 'Smith machine'], ['Cable Shrug', 'Cable'], ['Kettlebell Shrug', 'Kettlebell']],
  lowerBack: [['Back Extension', 'Machine'], ['Superman Hold', 'Bodyweight']],
  bicepsShort: [['Machine Preacher Curl', 'Machine'], ['Cable Curl', 'Cable'], ['EZ-Bar Curl', 'Barbell'], ['EZ-Bar Curl', 'EZ bar'], ['Dumbbell Curl', 'Dumbbells'], ['Band Curl', 'Resistance bands']],
  bicepsLong: [['Incline Dumbbell Curl', 'Dumbbells', true], ['Behind-the-Back Cable Curl', 'Cable'], ['Dumbbell Drag Curl', 'Dumbbells'], ['Barbell Drag Curl', 'Barbell'], ['Close-Grip EZ-Bar Curl', 'EZ bar']],
  brachialis: [['Dumbbell Hammer Curl', 'Dumbbells'], ['Cable Rope Hammer Curl', 'Cable'], ['Reverse Barbell Curl', 'Barbell'], ['Reverse EZ-Bar Curl', 'EZ bar'], ['Band Hammer Curl', 'Resistance bands']],
  tricepsLateral: [['Cable Triceps Pushdown', 'Cable'], ['Close-Grip Bench Press', 'Barbell', true], ['Dumbbell Triceps Kickback', 'Dumbbells'], ['Band Triceps Pushdown', 'Resistance bands'], ['Diamond Push-Up', 'Bodyweight']],
  tricepsLong: [['Overhead Cable Triceps Extension', 'Cable'], ['Overhead Dumbbell Triceps Extension', 'Dumbbells'], ['EZ-Bar Skull Crusher', 'Barbell', true], ['EZ-Bar Skull Crusher', 'EZ bar', true], ['Band Overhead Triceps Extension', 'Resistance bands']],
  quads: [['Barbell Back Squat', 'Barbell'], ['Leg Press', 'Machine'], ['Smith Machine Squat', 'Smith machine'], ['Bulgarian Split Squat', 'Dumbbells', true], ['Goblet Squat', 'Dumbbells'], ['Dumbbell Reverse Lunge', 'Dumbbells'], ['Kettlebell Goblet Squat', 'Kettlebell'], ['Bodyweight Squat', 'Bodyweight']],
  quadsFront: [['Leg Extension', 'Machine']],
  hinge: [['Romanian Deadlift', 'Barbell'], ['Dumbbell Romanian Deadlift', 'Dumbbells'], ['Smith Machine Romanian Deadlift', 'Smith machine'], ['Cable Pull-Through', 'Cable'], ['Kettlebell Swing', 'Kettlebell'], ['Single-Leg Romanian Deadlift', 'Bodyweight']],
  legCurl: [['Seated Leg Curl', 'Machine'], ['Lying Leg Curl', 'Machine'], ['Lying Dumbbell Leg Curl', 'Dumbbells'], ['Sliding Leg Curl', 'Bodyweight']],
  glutes: [['Barbell Hip Thrust', 'Barbell', true], ['Dumbbell Glute Bridge', 'Dumbbells'], ['Smith Machine Hip Thrust', 'Smith machine', true], ['Cable Glute Kickback', 'Cable'], ['Single-Leg Glute Bridge', 'Bodyweight']],
  calves: [['Standing Calf Raise', 'Machine'], ['Seated Calf Raise', 'Machine'], ['Smith Machine Calf Raise', 'Smith machine'], ['Dumbbell Calf Raise', 'Dumbbells'], ['Single-Leg Calf Raise', 'Bodyweight']],
  core: [['Cable Crunch', 'Cable'], ['Hanging Leg Raise', 'Pull-up bar'], ['Reverse Crunch', 'Bodyweight'], ['Plank', 'Bodyweight']],
};
// The same moves the Coach plan leaves out for these injuries.
const AVOID: Record<string, RegExp> = { 'Knee injury': /squat|lunge|leg press|leg extension/, 'Lower back pain': /deadlift|good morning|barbell row|bent-over|smith machine row|swing/, 'Shoulder impingement': /overhead|shoulder press|upright row|lateral raise|upward fly|pike/ };

// What a day should reach, most important first. 'arms' is the day's own arm muscle; a list means any one of them.
type Need = Head | 'arms' | Head[];
const DAY: Record<string, Need[]> = {
  push: ['chestMid', 'front', 'chestUpper', 'side', 'arms'], pull: ['lats', 'upperBack', 'arms', 'rear', 'traps', 'lowerBack'],
  legs: ['quads', 'hinge', 'legCurl', 'calves', 'quadsFront', 'glutes', 'core'], lower: ['quads', 'hinge', 'legCurl', 'calves', 'quadsFront', 'glutes', 'core'],
  upper: [['chestMid', 'chestUpper'], 'upperBack', 'lats', 'front', 'side', ['bicepsLong', 'bicepsShort', 'brachialis'], ['tricepsLong', 'tricepsLateral'], 'rear'],
  'full body': ['quads', ['chestMid', 'chestUpper'], 'upperBack', 'hinge', 'front', 'core'],
  chest: ['chestMid', 'chestUpper'], back: ['lats', 'upperBack', 'traps', 'rear', 'lowerBack'], shoulders: ['front', 'side', 'rear'], arms: ['bicepsShort', 'tricepsLateral', 'bicepsLong', 'tricepsLong', 'brachialis'],
  biceps: ['bicepsShort', 'bicepsLong', 'brachialis'], triceps: ['tricepsLateral', 'tricepsLong'], core: ['core'], quads: ['quads', 'quadsFront'], hamstrings: ['hinge', 'legCurl'], glutes: ['glutes', 'hinge'], calves: ['calves'],
};
/** Muscles that must be trained enough on their own day, not only touched. */
const MAIN: Record<string, Family[]> = { push: ['chest'], chest: ['chest'], pull: ['back'], back: ['back'], legs: ['quads', 'hams'], lower: ['quads', 'hams'], shoulders: ['shoulders'] };
/** Once in the week is enough for these. */
const ONCE = new Set<Head>(['traps', 'lowerBack', 'core', 'glutes', 'quadsFront', 'rear']);
// The back is several large muscles, so its day holds more.
const ENOUGH = 6, familyDay = (family: Family) => family === 'back' ? 14 : 10, familyWeek = (family: Family) => family === 'back' ? 26 : 20, MOST_EXERCISES = 9;

const GYM = ['Barbell', 'Cable', 'Machine', 'Smith machine'];
/** What the notes show the person trains with, most used first. */
export function noteEquipment(program: SavedProgram) {
  const count = new Map<string, number>();
  for (const row of program.days.flatMap(day => day.exercises)) {
    const used = /pull-? ?up|chin-? ?up|hanging/i.test(row.name) ? 'Pull-up bar' : row.equipment;
    if (used && used !== 'Bodyweight') count.set(used, (count.get(used) ?? 0) + 1);
  }
  return [...count].sort((a, b) => b[1] - a[1]).map(([name]) => name);
}
/** The notes and the equipment checked in Training preference together. Notes that use most of a gym mean a full gym. */
export function availableEquipment(program: SavedProgram, checked: string[] = []): { tools: string[]; bench: boolean; fullGym: boolean } {
  const found = noteEquipment(program), fullGym = checked.includes('Full gym') || found.filter(item => GYM.includes(item)).length >= 3;
  const tools = [...new Set([...found, ...checked.filter(item => item !== 'Full gym' && Object.values(OPTIONS).some(list => list.some(([, tool]) => tool === item)) && item !== 'Bodyweight'), ...(fullGym ? [...GYM, 'Dumbbells'] : [])])];
  const names = program.days.flatMap(day => day.exercises.map(row => row.name)).join(' ');
  return { tools, fullGym, bench: fullGym || tools.some(item => item !== 'Barbell' && GYM.includes(item)) || /\bbench|incline|seated|preacher|chest.?supported/i.test(names) };
}

export type NoteAddition = Option & { id: string; /** Day id, or `newDay(title)`. */ day: string; head: string; sets: number };
export const newDay = (title: string) => `new:${title}`;
export type CompleteOptions = {
  tools: string[]; bench: boolean; conditions?: string[];
  /** Training days in the schedule; a day the notes never mention is added only when one is free. */
  scheduleDays?: number;
  /** Hard sets one workout can hold before quality and recovery drop. */
  mostSets?: number;
  setsFor: (option: Option) => number;
};
/** "Cable Lateral Raises" and "Wide Grip Lat Pulldown" are the Cable Lateral Raise and Lat Pulldown a suggestion would name. */
const plain = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, '').replace(/s$/, '');
const listed = (names: Iterable<string>, name: string) => [...names].some(item => plain(item).includes(plain(name)));
type Day = { key: string; title: string; rows: { name: string; sets: number }[] };

const partsOf = (title: string) => title.toLowerCase().replace(/ [a-d\d]$/, '').split(' + ').filter(part => DAY[part]);
const familiesOf = (rows: Day['rows']) => new Set(rows.flatMap(row => headsOf(row.name).map(head => HEADS[head].family)));
/** "Day 1" or "Monday": judge it by what is already in it. */
function kindOf(day: Day) {
  const parts = partsOf(day.title);
  if (parts.length) return parts;
  const has = familiesOf(day.rows), push = has.has('chest') || has.has('triceps') && !has.has('back'), pull = has.has('back') || has.has('biceps') && !has.has('chest'), legs = ['quads', 'hams', 'calves', 'glutes'].some(item => has.has(item as Family));
  return legs && (push || pull) ? ['full body'] : push && pull ? ['upper'] : legs ? ['legs'] : pull ? ['pull'] : push || has.has('shoulders') ? ['push'] : [];
}
const ARM: Record<'biceps' | 'triceps', Head[]> = { biceps: ['bicepsShort', 'bicepsLong', 'brachialis'], triceps: ['tricepsLateral', 'tricepsLong'] };
/** Push with triceps and pull with biceps, unless the person does it the other way round: then the other day follows. */
function armsOf(kind: 'push' | 'pull', rows: Day['rows'], week: Day[]) {
  const has = familiesOf(rows), own = (['biceps', 'triceps'] as const).filter(item => has.has(item));
  if (own.length) return own;
  const other = familiesOf(week.filter(day => kindOf(day).includes(kind === 'push' ? 'pull' : 'push')).flatMap(day => day.rows));
  const usual = kind === 'push' ? 'triceps' as const : 'biceps' as const, swapped = kind === 'push' ? 'biceps' as const : 'triceps' as const;
  return [other.has(usual) && !other.has(swapped) ? swapped : usual];
}

/** Suggestions for every day, the days the notes name but leave empty, and any part of the body the week never trains. */
export function completeNotes(program: SavedProgram, missing: string[], { tools, bench, conditions = [], scheduleDays = 7, mostSets = 24, setsFor }: CompleteOptions): { additions: NoteAddition[]; newDays: string[] } {
  const owned = new Set([...tools, 'Bodyweight']), avoid = conditions.flatMap(name => AVOID[name] ?? []);
  const days: Day[] = program.days.map(day => ({ key: day.id, title: day.title, rows: day.exercises.map(row => ({ name: row.name, sets: row.sets })) }));
  const newDays = missing.filter(title => partsOf(title).length).slice(0, 7 - days.length);
  // One workout is one workout; a week of them should reach the whole body, if the schedule has the room.
  if (days.length > 1) for (const [title, wanted] of [['Push', ['chest']], ['Pull', ['back']], ['Legs', ['quads', 'hams']]] as [string, Family[]][]) {
    const reached = familiesOf(days.flatMap(day => day.rows)), planned = [...days.flatMap(kindOf), ...newDays.flatMap(partsOf)].flatMap(part => MAIN[part] ?? (part === 'upper' ? ['chest', 'back'] : part === 'full body' ? ['chest', 'back', 'quads', 'hams'] : []));
    if (days.length + newDays.length < Math.min(7, scheduleDays) && !wanted.some(family => reached.has(family) || planned.includes(family))) newDays.push(title);
  }
  const week = [...days, ...newDays.map(title => ({ key: newDay(title), title, rows: [] as Day['rows'] }))];
  const asWritten = days.map(day => ({ ...day, rows: [...day.rows] }));
  const used = days.flatMap(day => day.rows.map(row => row.name));
  const additions: NoteAddition[] = [];
  const total = (rows: Day['rows'], family?: Family) => rows.reduce((sum, row) => sum + (!family || headsOf(row.name).some(head => HEADS[head].family === family) ? row.sets : 0), 0);

  const add = (day: Day, head: Head) => {
    const names = day.rows.map(row => row.name), { family, label, muscle } = HEADS[head];
    const fits = OPTIONS[head].filter(([name, tool, seat]) => owned.has(tool) && (bench || !seat) && !listed(names, name) && !avoid.some(pattern => pattern.test(name.toLowerCase())));
    // Something the week does not have yet, so two leg days are not the same day twice. Bodyweight only when nothing else fits.
    const loaded = fits.filter(([, tool]) => tool !== 'Bodyweight'), choice = loaded.find(([name]) => !listed(used, name)) ?? loaded[0] ?? fits.find(([name]) => !listed(used, name)) ?? fits[0];
    if (!choice) return false;
    const [name, equipment] = choice, sets = setsFor({ name, equipment, muscle });
    if (day.rows.length >= MOST_EXERCISES || total(day.rows) + sets > mostSets || total(day.rows, family) + sets > familyDay(family) || week.reduce((sum, item) => sum + total(item.rows, family), 0) + sets > familyWeek(family)) return false;
    day.rows.push({ name, sets }); used.push(name);
    additions.push({ id: `${day.key}:${name}`, day: day.key, head: label, name, equipment, muscle, sets });
    return true;
  };

  for (const day of week) {
    const kinds = kindOf(day), written = day.rows.map(row => ({ ...row }));
    const needs = kinds.flatMap(kind => DAY[kind].flatMap((need): (Head | Head[])[] => need !== 'arms' ? [need] : kind === 'push' || kind === 'pull' ? armsOf(kind, written, asWritten).flatMap(arm => ARM[arm]) : []));
    // The first arm head keeps its place; the finer ones wait until every muscle has something.
    const fine = new Set<Head>(['bicepsLong', 'brachialis', 'tricepsLong', 'quadsFront', 'lowerBack']);
    const order = needs.every(need => Array.isArray(need) || !fine.has(need)) || kinds.length === 1 && (kinds[0] in ARM || kinds[0] === 'arms') ? needs : [...needs.filter(need => Array.isArray(need) || !fine.has(need)), ...needs.filter(need => !Array.isArray(need) && fine.has(need))];
    for (const need of order) {
      const covered = new Set(day.rows.flatMap(row => headsOf(row.name)));
      const all = new Set(week.flatMap(item => item.rows.flatMap(row => headsOf(row.name))));
      if (Array.isArray(need)) { if (!need.some(head => covered.has(head))) void ([...need].sort((a, b) => Number(all.has(a)) - Number(all.has(b))).some(head => add(day, head))); }
      else if (!covered.has(need) && !(ONCE.has(need) && all.has(need))) add(day, need);
    }
    // Reached, but with too little work to grow.
    for (const family of kinds.flatMap(kind => MAIN[kind] ?? [])) if (total(day.rows, family) < ENOUGH) for (const need of needs) {
      if (Array.isArray(need) || HEADS[need].family !== family || ONCE.has(need) || total(day.rows, family) >= ENOUGH) continue;
      add(day, need);
    }
  }
  return { additions, newDays: newDays.filter(title => additions.some(item => item.day === newDay(title))) };
}

export type Prescribe = (option: Option) => Pick<ProgramDay['exercises'][number], 'sets' | 'reps' | 'weight' | 'unit' | 'restSets' | 'restNext'>;
/** The program with the chosen suggestions after what was already there. Their ids are not library ids, so nothing swaps them again. */
export function withAdditions(program: SavedProgram, additions: NoteAddition[], newDays: string[], dayId: () => string, prescribe: Prescribe, schedule: number[] = []): SavedProgram {
  const rows = (day: string) => additions.filter(item => item.day === day).map(item => ({
    exerciseId: `note-add-${day}-${item.name}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 80), name: item.name, targetMuscle: item.muscle, equipment: item.equipment, ...prescribe(item),
  }));
  const days = program.days.map(day => { const extra = rows(day.id); return extra.length ? { ...day, exercises: [...day.exercises, ...extra] } : day; });
  const taken = new Set(days.map(day => day.weekday));
  for (const title of newDays) {
    const exercises = rows(newDay(title));
    if (!exercises.length) continue;
    const weekday = [...schedule, 0, 1, 2, 3, 4, 5, 6].find(day => !taken.has(day));
    taken.add(weekday);
    days.push({ id: dayId(), title, weekday, exercises });
  }
  return { ...program, days };
}

const LENGTHS: [string, number][] = [['20 min', 20], ['30 min', 30], ['45 min', 45], ['60 min', 60]];
/** The session length these minutes need, when it is longer than the one that is set; null when they fit. */
export function longerDuration(minutes: number, current = '') {
  const now = /60\+/.test(current) ? Infinity : Number.parseInt(current, 10) || 45;
  return minutes <= now ? null : LENGTHS.find(([, limit]) => minutes <= limit)?.[0] ?? '60+ min';
}
