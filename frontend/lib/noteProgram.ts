import type { ProgramDay, ProgramExercise, SavedProgram } from './api';
const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/**
 * Turns workout notes, however they were typed, into a draft program.
 * Days: "PUSH DAY - 11/25/26", "Leg Day", "Monday: Chest and triceps", "Day 2". A note with no days becomes one workout.
 * Exercises: "3. Incline Press", "- Bench press 3x8 60kg", "Leg Press: 4 sets x 10-12 reps", or a plain name above its sets.
 * Sets: "20 kg x 8", "Bar + 20 kg × 10", "60kg 8 reps", "12 reps". Warm-ups are left out, and the same day logged on
 * several dates becomes one day that keeps each exercise as it was last trained.
 */
type WorkingSet = { reps?: number; load?: number; unit?: 'kg' | 'lbs'; base?: string };
type Draft = { order: number; name: string; section?: string; declaredSets?: number; declaredReps?: string; working: WorkingSet[]; tool: string; session: number; date: number };
type Day = { title: string; weekday?: number; drafts: Draft[] };
export type NoteReading = { program: SavedProgram; /** Days named in the note without any exercise. */ missing: string[] };

const SECTION = /^(chest|back|shoulders?|biceps|triceps|core|abs|arms)$/i;
const DAY_WORDS: Record<string, string> = {
  push: 'Push', pull: 'Pull', leg: 'Legs', legs: 'Legs', upper: 'Upper', lower: 'Lower', full: 'Full Body', chest: 'Chest', back: 'Back', shoulder: 'Shoulders', shoulders: 'Shoulders', delts: 'Shoulders',
  bicep: 'Biceps', biceps: 'Biceps', bis: 'Biceps', tricep: 'Triceps', triceps: 'Triceps', tris: 'Triceps', arm: 'Arms', arms: 'Arms', core: 'Core', abs: 'Core', glutes: 'Glutes', quads: 'Quads', hamstrings: 'Hamstrings', calves: 'Calves',
  dibdib: 'Chest', likod: 'Back', balikat: 'Shoulders', braso: 'Arms', binti: 'Legs', hita: 'Legs', tiyan: 'Core',
};
const WHOLE = /^(Push|Pull|Legs|Upper|Lower|Full Body)/;
const WEEKDAY = /^(?:(mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?|sun)(?:day)?|(lunes|martes|miy[ey]rkules|huwebes|biyernes|sabado|linggo))\b[\s:.–-]*/i;
const ARAW = ['lunes', 'martes', 'mi', 'huwebes', 'biyernes', 'sabado', 'linggo'];
const LOAD = /(\d+(?:\.\d+)?)\s*(kg|kgs|kilos?|lbs?)\b/i;
const SCHEME = /(?:^|[^\d.])(\d{1,2})\s*(?:sets?\s*)?(?:x|of)\s*(\d{1,3}(?:\s*(?:-|–|to)\s*\d{1,3})?|amrap|max|failure)(?:\s*reps?)?\b(?!\s*(?:kg|lb))/i;
/** "8, 8, 6": the reps of each set. */
const REP_LIST = /(?:^|[^\d.])(\d{1,2}(?:\s*[,/]\s*\d{1,2}){1,9})(?![\d/]|\s*(?:kg|lb))/;
/** A line that is only a set: it starts with a number or a bar, and says reps. */
const isSet = (line: string) => !/^\d+\s*[.)]\s*[a-z]/i.test(line) && /^(?:[\d•*-]|(?:smith|ez|olympic|straight|machine|t-?bar|bar)\b.*?(?:\+|x\s*\d))/i.test(line) && /x\s*\d+|\d+\s*reps?|(?:kg|lbs?)\s*[-–:,]?\s*\d/i.test(line) && !/^[•*-]\s*[a-z]/i.test(line);

/** "PUSH DAY - 11/25/26" or "Monday: Chest & Triceps"; null when the line is not a day. */
function dayOf(line: string) {
  if (LOAD.test(line) || /\d\s*x\s*\d/i.test(line) || /^\d+\s*[.)]/.test(line) || line.length > 60) return null;
  let rest = line.replace(/^[#*•\s-]+/, '').replace(/[*_]+$/, '');
  const found = /(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?/.exec(rest);
  const date = found ? new Date(found[3] ? Number(found[3]) + (found[3].length === 2 ? 2000 : 0) : 2000, Number(found[1]) - 1, Number(found[2])).getTime() || 0 : 0;
  if (found) rest = rest.replace(found[0], ' ');
  const named = WEEKDAY.exec(rest), weekday = named ? named[1] ? WEEKDAYS.findIndex(day => day.toLowerCase().startsWith(named[1].slice(0, 3).toLowerCase())) : ARAW.findIndex(day => named[2].toLowerCase().startsWith(day)) : undefined;
  if (named) rest = rest.slice(named[0].length);
  const numbered = /^(?:workout\s*)?day\s*(\d+)\b[\s:.–-]*/i.exec(rest);
  if (numbered) rest = rest.slice(numbered[0].length);
  // What follows a dash or colon is a remark, unless a day number or weekday came first.
  const words = rest.split(/\s[-–]\s|:/)[0].replace(/\(.*?\)/g, ' ').toLowerCase().split(/[^a-z0-9]+/).filter(word => word && !/^(and|at|day|araw|workout|session|training|routine|body)$/.test(word));
  const suffix = words.length > 1 && /^([a-d]|\d)$/.test(words.at(-1)!) ? words.pop()!.toUpperCase() : '';
  const known = words.length > 0 && words.length <= 4 && words.every(word => Object.hasOwn(DAY_WORDS, word));
  if (!known && !(words.length === 0 && (named || numbered))) return null;
  const parts = [...new Set(words.map(word => DAY_WORDS[word]))];
  const title = parts.length ? `${parts.join(' + ')}${suffix && ` ${suffix}`}` : numbered ? `Day ${numbered[1]}` : WEEKDAYS[weekday!];
  // A lone muscle under a bigger day ("CHEST" under Upper) is a part of that day.
  return { title, weekday, date, part: !named && !numbered && SECTION.test(line.replace(/[^a-z]/gi, '')) };
}

const clean = (line: string) => line.replace(/[✅✔☑☐✓]/gu, '').replace(/[\u{1F300}-\u{1FAFF}]/gu, '').replace(/[×✕]|(?<=\d)\s*\*\s*(?=\d)/g, 'x').replace(/\*\*|__|^#+\s*/g, '').replace(/^([•*-]\s*)?set\s*\d+\s*[:.)–-]?\s*(?=\S*\d)/i, '').replace(/\s+/g, ' ').trim();
const titleCase = (text: string) => text.toLowerCase().replace(/\bdb\b/g, 'dumbbell').replace(/\bbb\b/g, 'barbell').replace(/\bkb\b/g, 'kettlebell').replace(/\b[a-z]/g, letter => letter.toUpperCase()).replace(/\bEz\b/g, 'EZ').replace(/\bT-bar\b/gi, 'T-Bar');
const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

function equipmentOf(name: string, hasLoad: boolean) {
  const n = name.toLowerCase();
  if (/smith/.test(n)) return 'Smith machine';
  if (/dumbbell|\bdb\b|hammer|goblet|arnold/.test(n)) return 'Dumbbells';
  if (/kettlebell|\bkb\b/.test(n)) return 'Kettlebell';
  if (/\bbands?\b/.test(n)) return 'Resistance bands';
  if (/cable|pushdown|pulldown|lat pullover/.test(n)) return 'Cable';
  if (/machine|pec deck|leg press|leg extension|leg curl|calf raise|t-bar/.test(n)) return 'Machine';
  if (/barbell|\bbb\b|deadlift|\bez\b|preacher|squat|bench press|\bbench$/.test(n)) return 'Barbell';
  if (/lateral raise|side raise|front raise|shoulder press|biceps? curl/.test(n) && hasLoad) return 'Dumbbells';
  // A loaded move that names nothing: better unknown than a guess that would steer the suggestions.
  return hasLoad ? '' : 'Bodyweight';
}
function muscleOf(name: string, section?: string) {
  if (section) return titleCase(section);
  const n = name.toLowerCase();
  if (/\brows?\b/.test(n) && !/upright/.test(n)) return 'Back';
  if (/bench|chest|pec|fly|dip/.test(n)) return 'Chest';
  if (/shoulder|lateral|overhead|rear delt/.test(n)) return 'Shoulders';
  if (/\brows?\b|pull ?down|pullover|pull-? ?up|chin/.test(n)) return 'Back';
  if (/curl/.test(n) && !/leg curl/.test(n)) return 'Biceps';
  if (/tricep|pushdown|kickback|skull/.test(n)) return 'Triceps';
  if (/deadlift|leg curl|rdl|hip/.test(n)) return 'Hamstrings';
  if (/leg press|squat|leg extension|lunge/.test(n)) return 'Quads';
  if (/calf/.test(n)) return 'Calves';
  if (/leg raise|crunch|plank|\bab/.test(n)) return 'Core';
  return 'Full body';
}

function toExercise(draft: Draft, dayKey: string, index: number): ProgramExercise {
  const loads = draft.working.filter(set => set.load !== undefined);
  const units = loads.map(set => set.unit ?? 'kg');
  const unit: 'kg' | 'lbs' = units.filter(value => value === 'lbs').length > units.length / 2 ? 'lbs' : 'kg';
  const sameUnit = loads.filter(set => (set.unit ?? 'kg') === unit);
  // Heaviest working set; "Bar + 30 kg" keeps its bar label so the weight reads as added plates.
  const heaviest = sameUnit.reduce<typeof sameUnit[number] | undefined>((best, set) => !best || set.load! > best.load! ? set : best, undefined);
  const reps = draft.working.map(set => set.reps).filter((value): value is number => typeof value === 'number' && value > 0);
  const repText = draft.declaredReps ?? (reps.length ? (Math.min(...reps) === Math.max(...reps) ? String(reps[0]) : `${Math.min(...reps)}-${Math.max(...reps)}`) : undefined);
  return {
    exerciseId: `note-${slug(dayKey)}-${index + 1}-${slug(draft.name)}`.slice(0, 80),
    name: titleCase(draft.name).slice(0, 120),
    targetMuscle: muscleOf(draft.name, draft.section),
    equipment: equipmentOf(`${draft.tool} ${draft.name}`, loads.length > 0),
    sets: Math.min(10, Math.max(1, draft.declaredSets ?? (draft.working.length || 3))),
    ...(repText ? { reps: repText.slice(0, 20) } : {}),
    ...(heaviest ? { weight: heaviest.load!, ...(heaviest.base ? { loadBase: heaviest.base } : {}) } : {}),
    unit,
    restSets: 30,
    restNext: 30,
  };
}

/** Text before the numbers: "Bench Press 3x8 60kg" is "Bench Press". */
const nameOf = (text: string) => text.split(':')[0].replace(/\(.*?\)/g, ' ').replace(/^[•*\s-]+/, '').split(/\s*(?:[-–@,]\s*)?(?=\b\d+(?:\.\d+)?\s*(?:x\s*(?:\d|amrap|max|failure)|,|(?:sets?|reps?|kg|lbs?)\b))/i)[0].replace(/[\s:,@–-]+$/, '').replace(/\s+/g, ' ').trim();
const sameName = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, '').replace(/s$/, '');
const topLoad = (draft: Draft) => Math.max(0, ...draft.working.map(set => (set.load ?? 0) * (set.unit === 'lbs' ? 0.4536 : 1)));

/** Reads the notes; `trainingDays` (profile day names) places the days that name no weekday. Null when there are no exercises. */
export function readNote(text: string, id: string, dayId: (index: number) => string, trainingDays: string[] = []): NoteReading | null {
  const days = new Map<string, Day>(), sessions = new Map<string, number>();
  let dayKey = '', date = 0, mode: 'warmup' | 'working' = 'working', section: string | undefined, order = 0;
  let current: Draft | null = null;
  const lines = text.split(/\r?\n/).map(clean).filter(Boolean);
  const titleLine = lines.find(line => /program|workout plan/i.test(line) && !dayOf(line) && line.length <= 60);
  const flush = () => {
    if (!current) return;
    if (!dayKey) { dayKey = 'workout'; days.set(dayKey, { title: 'Workout', drafts: [] }); }
    days.get(dayKey)!.drafts.push(current);
    current = null;
  };
  const addSet = (line: string) => {
    if (!current || mode === 'warmup') return;
    const loads = [...line.matchAll(new RegExp(LOAD, 'gi'))], last = loads.at(-1);
    const scheme = SCHEME.exec(line), bare = /^(\d+(?:\.\d+)?)\s*x\s*(\d+)$/i.exec(line);
    // "60 x 8" with no unit is a weight; "3 x 8" is sets and reps.
    const plain = bare && Number(bare[1]) > 10 ? Number(bare[1]) : undefined;
    if (scheme && !plain && !/(?:kg|lbs?)\s*x/i.test(line)) { current.declaredSets = Number(scheme[1]); current.declaredReps = scheme[2].replace(/\s|to/g, match => match === 'to' ? '-' : '').replace('–', '-'); }
    const reps = bare ? Number(bare[2]) : Number((/x\s*(\d+)(?!.*x\s*\d)/i.exec(line) ?? /(\d+)\s*reps?/i.exec(line) ?? /(?:kg|lbs?)\s*[-–:,]?\s*(\d+)/i.exec(line))?.[1]);
    if (!reps) return;
    const bar = /^(.*?)\s*\+\s*\d+(?:\.\d+)?\s*(?:kg|lbs?)\b/i.exec(line)?.[1] ?? '';
    const base = /\bbar\b/i.test(bar) && !/t-?bar/i.test(bar) ? (/\bez\b/i.test(bar) ? 'EZ bar' : 'Bar') : undefined;
    const load = last ? Number(last[1]) : plain;
    current.working.push({ reps, ...(load ? { load, unit: last && /^lb/i.test(last[2]) ? 'lbs' as const : 'kg' as const, ...(base ? { base } : {}) } : {}) });
  };

  lines.forEach((line, index) => {
    const day = dayOf(line);
    if (day && !(day.part && dayKey && WHOLE.test(days.get(dayKey)!.title))) {
      flush();
      // The same day on two weekdays is two days; on two dates it is one day trained twice.
      dayKey = `${day.title}@${day.weekday ?? ''}`.toLowerCase();
      if (!days.has(dayKey)) days.set(dayKey, { title: day.title, weekday: day.weekday, drafts: [] });
      sessions.set(dayKey, (sessions.get(dayKey) ?? 0) + 1);
      date = day.date; section = undefined; mode = 'working'; order = 0;
      return;
    }
    if (day?.part) { flush(); section = line.replace(/[^a-z]/gi, ''); return; }
    if (/^warm-?\s*up/i.test(line)) { mode = 'warmup'; return; }
    if (/^working/i.test(line)) { mode = 'working'; return; }
    if (isSet(line)) { addSet(line); return; }
    const numbered = /^(\d+)\s*[.)]\s*([A-Za-z].*)$/.exec(line), body = numbered ? numbered[2] : line.replace(/^[•*\s-]+/, '');
    const next = lines[index + 1] ?? '';
    const heads = isSet(next) || /^(warm-?\s*up|working)/i.test(next);
    if (!/^[a-z]/i.test(body) || !numbered && !SCHEME.test(body) && !(REP_LIST.test(body) && LOAD.test(body)) && !(heads && !/\d/.test(body) && body.length <= 60)) return;
    if (!numbered && /^(start|end|stretch|cool|rest|date|time|total|bmi|weight)\b/i.test(body)) return;
    const name = nameOf(body);
    if (!/[a-z]{3}/i.test(name)) return;
    flush();
    mode = 'working';
    current = { order: numbered ? Number(numbered[1]) : ++order, name, tool: /\(([^)]*)\)/.exec(body)?.[1] ?? '', section, working: [], session: sessions.get(dayKey) ?? 0, date };
    const detail = body.slice(body.indexOf(name) + name.length);
    if (SCHEME.test(detail)) { const scheme = SCHEME.exec(detail)!; current.declaredSets = Number(scheme[1]); current.declaredReps = scheme[2].replace(/\s*(?:-|–|to)\s*/, '-').toUpperCase(); const load = LOAD.exec(detail); if (load) current.working.push({ load: Number(load[1]), unit: /^lb/i.test(load[2]) ? 'lbs' : 'kg' }); }
    else if (REP_LIST.test(detail)) { const load = LOAD.exec(detail); for (const reps of REP_LIST.exec(detail)![1].split(/[,/]/)) current.working.push({ reps: Number(reps), ...(load ? { load: Number(load[1]), unit: /^lb/i.test(load[2]) ? 'lbs' as const : 'kg' as const } : {}) }); }
    else if (LOAD.test(detail)) addSet(detail.trim());
  });
  flush();

  // Without a day or a set anywhere, a numbered list is just a list.
  const listed = [...days.values()].flatMap(day => day.drafts);
  if (!sessions.size && !listed.some(draft => draft.working.length || draft.declaredSets)) return null;
  for (const day of days.values()) {
    const kept = new Map<string, Draft>();
    for (const draft of day.drafts) {
      const old = kept.get(sameName(draft.name));
      // The last date wins; without dates, the heavier one.
      if (!old || (draft.date !== old.date ? draft.date > old.date : topLoad(draft) > topLoad(old))) kept.set(sameName(draft.name), draft);
    }
    day.drafts = [...kept.values()].sort((a, b) => b.date - a.date || a.session - b.session || a.order - b.order);
  }

  const filled = [...days.entries()].filter(([, day]) => day.drafts.length).slice(0, 7);
  if (!filled.length) return null;
  const titles = new Set(filled.map(([, day]) => day.title));
  const missing = [...new Set([...days.values()].filter(day => !day.drafts.length && !titles.has(day.title)).map(day => day.title))];
  const profileDays = trainingDays.map(name => WEEKDAYS.findIndex(day => day.toLowerCase() === name.trim().toLowerCase())).filter(index => index >= 0).sort((a, b) => a - b);
  const taken = new Set(filled.flatMap(([, day]) => day.weekday ?? []));
  const open = [...(profileDays.length >= filled.length ? profileDays : []), 0, 1, 2, 3, 4, 5, 6].filter((day, index, all) => !taken.has(day) && all.indexOf(day) === index);
  const result: ProgramDay[] = filled.map(([key, day], index) => ({
    id: dayId(index),
    title: day.title.slice(0, 60),
    weekday: day.weekday ?? open.shift(),
    exercises: day.drafts.map((draft, position) => toExercise(draft, key, position)).slice(0, 100),
  }));
  const split = result.every(day => WHOLE.test(day.title)) ? [...result.map(day => day.title), ...missing].map(title => title[0]).join('') : 'My';
  return { missing, program: { id, name: (titleLine ? titleCase(titleLine) : `${split} program`).slice(0, 60), notes: 'Imported from your notes.', source: 'custom', days: result } };
}
