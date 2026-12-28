import { fitnessTier, type BodyIndexProfile } from '../profile/body-index.js';
import { commonMovementScore, matchesFocus, movementFamily, primaryCategory, PULL_UP_BAR_MOVES, suitableStrengthMovement } from './movement-curation.js';

const WEEKDAYS = [
  { label: 'Mon', name: 'Monday', index: 0 },
  { label: 'Tue', name: 'Tuesday', index: 1 },
  { label: 'Wed', name: 'Wednesday', index: 2 },
  { label: 'Thu', name: 'Thursday', index: 3 },
  { label: 'Fri', name: 'Friday', index: 4 },
  { label: 'Sat', name: 'Saturday', index: 5 },
  { label: 'Sun', name: 'Sunday', index: 6 },
];

// Preferred training slots, in order, so a plan of N sessions spreads out
// instead of clustering at the start of the week.
const SLOT_ORDER = [0, 2, 4, 5, 1, 3, 6];
const WEEKDAY_INDEX: Record<string, number> = Object.fromEntries(
  WEEKDAYS.map(day => [day.name.toLowerCase(), day.index]),
);
const LEGACY_WEEKDAY_INDEX: Record<string, number> = {
  'm-0': 0,
  't-1': 1,
  'w-2': 2,
  't-3': 3,
  'f-4': 4,
  's-5': 5,
  's-6': 6,
};
const LEGACY_INITIALS: Record<string, number[]> = {
  m: [0],
  t: [1, 3],
  w: [2],
  f: [4],
  s: [5, 6],
};

export function scheduledWeekdays(days: string[] | undefined): Set<number> {
  const selected = new Set<number>();
  const totals = new Map<string, number>();
  const occurrences = new Map<string, number>();
  for (const value of days ?? []) {
    const key = value.trim().toLowerCase();
    if (LEGACY_INITIALS[key]) totals.set(key, (totals.get(key) ?? 0) + 1);
  }

  for (const value of days ?? []) {
    const key = value.trim().toLowerCase();
    const index = WEEKDAY_INDEX[key] ?? LEGACY_WEEKDAY_INDEX[key];
    if (index !== undefined) {
      selected.add(index);
      continue;
    }
    const matches = LEGACY_INITIALS[key];
    if (!matches) continue;
    const occurrence = occurrences.get(key) ?? 0;
    occurrences.set(key, occurrence + 1);
    selected.add(matches[Math.min(occurrence, (totals.get(key) ?? 1) - 1)]);
  }

  if (selected.size > 0) return selected;
  const sessionCount = Math.min(days?.length || 3, 7);
  return new Set(SLOT_ORDER.slice(0, sessionCount));
}

/** A 'heavy' day uses low reps on the big lifts, for experienced lifters without health limits only (see build). */
type Focus = [title: string, keywords: string[], load?: 'heavy'];

const FOCUS_BY_GOAL: Record<string, Focus[]> = {
  'Build muscle': [['Upper Body — Push', ['chest', 'shoulder', 'triceps']], ['Lower Body', ['leg', 'glute', 'quad', 'hamstring']], ['Upper Body — Pull', ['back', 'biceps', 'lat']], ['Full Body', ['*']]],
  Strength: [['Lower Body Strength', ['leg', 'squat', 'deadlift', 'glute']], ['Upper Body Strength', ['chest', 'back', 'press', 'row']], ['Full Body Strength', ['*']], ['Core & Carry', ['core', 'ab']]],
  'Weight loss': [['Conditioning Circuit', ['*']], ['Lower Body Burn', ['leg', 'glute']], ['Upper Body Circuit', ['chest', 'back', 'shoulder']], ['Core & Cardio', ['core', 'cardio']]],
  Endurance: [['Interval Cardio', ['cardio', 'endurance']], ['Full Body Circuit', ['*']], ['Core & Stability', ['core', 'ab']], ['Endurance Mix', ['cardio', 'full body', 'endurance']]],
  'General fitness': [['Full Body', ['*']], ['Upper Body', ['chest', 'back', 'shoulder']], ['Lower Body', ['leg', 'glute']], ['Core & Mobility', ['core', 'ab']]],
};

const UPPER: Focus = ['Upper Body', ['chest', 'back', 'shoulder', 'biceps', 'triceps']];
const LOWER: Focus = ['Lower Body', ['leg', 'glute', 'quad', 'hamstring', 'core']];
const UPPER_HEAVY: Focus = ['Upper Heavy', UPPER[1], 'heavy'];
const LOWER_HEAVY: Focus = ['Lower Heavy', LOWER[1], 'heavy'];
const PUSH: Focus = ['Push', ['chest', 'shoulder', 'triceps']];
const PULL: Focus = ['Pull', ['back', 'biceps', 'lat']];
const LEGS: Focus = ['Legs', ['leg', 'glute', 'quad', 'hamstring']];
const PUSH_QUADS: Focus = ['Push + Quads', ['chest', 'shoulder', 'triceps', 'quad']];
const PULL_HAMS: Focus = ['Pull + Hamstrings', ['back', 'biceps', 'lat', 'hamstring', 'glute']];
const CHEST_BACK: Focus = ['Chest & Back', ['chest', 'back']];
const SHOULDERS_ARMS: Focus = ['Shoulders & Arms', ['shoulder', 'biceps', 'triceps']];
const FULL_A: Focus = ['Full Body A', ['*']];
const FULL_B: Focus = ['Full Body B', ['*']];
const FULL: Focus = ['Full Body', ['*']];
const FULL_NAMED: Focus = ['Full Body', ['leg', 'chest', 'back', 'shoulder', 'biceps', 'triceps', 'core']];

/** Each muscle a day names gets an exercise before any gets a second; biggest first, so short sessions drop arms before legs, chest or back. */
const COVER_ORDER = [['leg', 'quad', 'hamstring', 'glute'], ['chest'], ['back'], ['shoulder'], ['biceps'], ['triceps']];
const UPPER_LIFTS = ['bodyweight push', 'horizontal push', 'vertical push', 'row', 'vertical pull'];

/** Optional split chosen at sign-up (ids match the frontend program catalog). Used only when the
 * number of training days is one the split is designed for; otherwise the goal rotation applies. */
export const TRAINING_SPLITS: Record<string, { days: number[]; rotation: Focus[] }> = {
  'fb-1': { days: [1], rotation: [FULL] },
  'fb-ab-2': { days: [2], rotation: [FULL_A, FULL_B] },
  'ppl-3': { days: [3], rotation: [PUSH, PULL, LEGS] },
  'fb-4': { days: [4], rotation: [FULL_A, FULL_B] },
  'fb-hf': { days: [5, 6], rotation: [FULL_A, FULL_B] },
  'ul-6': { days: [6], rotation: [UPPER, LOWER] },
  'ul-2': { days: [2], rotation: [UPPER, LOWER] },
  fbeod: { days: [3, 4], rotation: [FULL_A, FULL_B] },
  'fb-u-l-3': { days: [3], rotation: [FULL, UPPER, LOWER] },
  'u-l-fb-3': { days: [3], rotation: [UPPER, LOWER, FULL] },
  'u-l-u-3': { days: [3], rotation: [UPPER, LOWER] },
  'l-u-l-3': { days: [3], rotation: [LOWER, UPPER] },
  'fb-strength-3': { days: [3], rotation: [['Full Heavy A', ['chest', 'back', 'quad'], 'heavy'], ['Full Heavy B', ['shoulder', 'back', 'hamstring', 'glute'], 'heavy']] },
  'ul-4': { days: [4], rotation: [UPPER, LOWER] },
  'ant-post-4': { days: [4], rotation: [['Front of Body', ['chest', 'shoulder', 'quad', 'core']], ['Rear of Body', ['back', 'hamstring', 'glute']]] },
  'phul-4': { days: [4], rotation: [UPPER_HEAVY, LOWER_HEAVY, UPPER, LOWER] },
  'push-pull-2': { days: [2], rotation: [PUSH_QUADS, PULL_HAMS] },
  'push-pull-4': { days: [4], rotation: [PUSH_QUADS, PULL_HAMS] },
  'ppl-fb-4': { days: [4], rotation: [PUSH, PULL, LEGS, FULL_NAMED] },
  'bro-4': { days: [4], rotation: [['Chest + Triceps', ['chest', 'triceps']], ['Back + Biceps', ['back', 'lat', 'biceps']], LEGS, ['Shoulders', ['shoulder']]] },
  'torso-limbs-4': { days: [4], rotation: [['Torso', ['chest', 'back', 'shoulder', 'core']], ['Limbs', ['leg', 'glute', 'quad', 'hamstring', 'biceps', 'triceps']]] },
  'ppl-ul-5': { days: [5], rotation: [PUSH, PULL, LEGS, UPPER, LOWER] },
  'arnold-ul-5': { days: [5], rotation: [CHEST_BACK, SHOULDERS_ARMS, LEGS, UPPER, LOWER] },
  'phat-5': { days: [5], rotation: [UPPER_HEAVY, LOWER_HEAVY, ['Back + Shoulders', ['back', 'lat', 'shoulder']], LOWER, ['Chest + Arms', ['chest', 'biceps', 'triceps']]] },
  'bro-5': { days: [5], rotation: [['Chest', ['chest']], ['Back', ['back', 'lat']], ['Shoulders', ['shoulder']], LEGS, ['Arms', ['biceps', 'triceps']]] },
  'ppl-6': { days: [6], rotation: [PUSH, PULL, LEGS] },
  'arnold-6': { days: [6], rotation: [['Chest & Back', ['chest', 'back']], ['Shoulders & Arms', ['shoulder', 'biceps', 'triceps']], ['Legs', ['leg', 'glute', 'quad', 'hamstring', 'core']]] },
  'ppl-arnold-6': { days: [6], rotation: [PUSH, PULL, LEGS, CHEST_BACK, SHOULDERS_ARMS, LEGS] },
  // Athlete programs (Coach › Programs).
  'arnold-golden-era': { days: [6], rotation: [['Chest & Back', ['chest', 'back']], ['Shoulders & Arms', ['shoulder', 'biceps', 'triceps']], LEGS] },
  'ronnie-heavy-mass': { days: [6], rotation: [['Back + Biceps', ['back', 'lat', 'biceps']], ['Chest + Triceps', ['chest', 'triceps']], LEGS, ['Back + Biceps', ['back', 'lat', 'biceps']], ['Shoulders + Triceps', ['shoulder', 'triceps']], LEGS] },
  'dorian-hit': { days: [4], rotation: [['Chest + Biceps', ['chest', 'biceps']], LEGS, ['Shoulders + Triceps', ['shoulder', 'triceps']], ['Back', ['back', 'lat']]] },
  'mentzer-heavy-duty': { days: [3], rotation: [['Chest + Back', ['chest', 'back']], LEGS, ['Shoulders + Arms', ['shoulder', 'biceps', 'triceps']]] },
  'reeves-classic': { days: [3], rotation: [FULL] },
  'zane-symmetry': { days: [6], rotation: [['Back + Biceps', ['back', 'lat', 'biceps']], ['Legs + Abs', ['leg', 'glute', 'quad', 'hamstring', 'core', 'ab']], ['Chest + Shoulders + Triceps', ['chest', 'shoulder', 'triceps']]] },
  'cbum-classic': { days: [5], rotation: [PUSH, PULL, LEGS, UPPER, LOWER] },
  'sulek-volume': { days: [5], rotation: [['Chest', ['chest']], ['Back', ['back', 'lat']], ['Shoulders', ['shoulder']], ['Arms', ['biceps', 'triceps']], LEGS] },
  // Condition-friendly programs; the planner's condition exclusions still apply on top.
  'knee-friendly-3': { days: [3], rotation: [['Hips + Hamstrings', ['glute', 'hamstring', 'core']], UPPER, ['Full Body (knee-safe)', ['*']]] },
  'back-care-3': { days: [3], rotation: [['Core + Lower Body', ['core', 'glute', 'leg']], ['Supported Upper Body', UPPER[1]], ['Full Body (spine-neutral)', ['*']]] },
  'shoulder-safe-3': { days: [3], rotation: [['Upper Back + Chest', ['back', 'chest']], LOWER, ['Upper Body Control', ['back', 'shoulder', 'biceps', 'triceps']]] },
  'heart-healthy-3': { days: [3], rotation: [['Circuit A', ['*']], ['Circuit B', ['*']], ['Circuit C', ['*']]] },
  'asthma-friendly-3': { days: [3], rotation: [['Full Body A', ['*']], ['Full Body B', ['*']], ['Full Body C', ['*']]] },
};

/** The chosen split when it fits this many training days, else null (the goal rotation is used). */
export function effectiveSplit(split: string | undefined, sessionCount: number) {
  return split && TRAINING_SPLITS[split]?.days.includes(sessionCount) ? split : null;
}

const SETS_BY_GOAL: Record<string, string> = {
  'Build muscle': '3 × 10',
  Strength: '4 × 6',
  'Weight loss': '3 × 15',
  Endurance: '3 × 20',
  'General fitness': '3 × 12',
};

export const EXERCISES_BY_DURATION: Record<string, number> = { '20 min': 3, '30 min': 4, '45 min': 6, '60 min': 8, '60+ min': 10 };

const EXCLUSIONS: Record<string, string[]> = {
  'Knee injury': ['squat', 'lunge', 'leg press', 'jump'],
  'Lower back pain': ['deadlift', 'good morning', 'bent-over', 'back extension'],
  'Shoulder impingement': ['overhead', 'shoulder press', 'upright row', 'lateral raise'],
  Hypertension: ['hiit', 'max effort', 'sprint'],
  Asthma: ['hiit', 'sprint', 'max effort'],
  'Heart condition': ['hiit', 'sprint', 'max effort', 'jump', 'burpee'],
};

export interface LibraryExercise {
  id: string;
  name: string;
  group: string;
  targetMuscle: string;
  equipment: string;
  pose: string;
  instructions: string[];
  gifUrl?: string;
}

const normalized = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export interface CoachFeedback {
  exercise: string;
  rpe: number;
  difficulty: string;
  enjoyment?: number;
  pain: boolean;
}

const restrictionAliases: Record<string, string> = {
  knee: 'Knee injury', shoulder: 'Shoulder impingement', 'lower back': 'Lower back pain',
  'high blood pressure': 'Hypertension',
  heart: 'Heart condition', 'heart problem': 'Heart condition', 'heart disease': 'Heart condition',
};
function exclusionsFor(label: string) {
  const key = normalized(label);
  const canonical = restrictionAliases[key] ?? Object.keys(EXCLUSIONS).find(name => normalized(name) === key);
  return canonical ? EXCLUSIONS[canonical] : undefined;
}

const MAXIMAL_TERMS = ['max effort', 'one rep max', '1rm', 'depth jump'];
const HIGH_IMPACT_TERMS = [...MAXIMAL_TERMS, 'sprint', 'plyometric', 'box jump', 'jump squat', 'burpee'];
const SENIOR_TERMS = [...HIGH_IMPACT_TERMS, 'jump', 'snatch', 'clean and jerk', 'power clean', 'hang clean', 'kipping'];

export type AgeBand = 'under35' | '35to49' | '50to64' | '65plus';
export function ageBand(age: unknown): AgeBand {
  const years = Number(age);
  if (!Number.isFinite(years) || years < 35) return 'under35';
  return years < 50 ? '35to49' : years < 65 ? '50to64' : '65plus';
}

/** Preventive limits that grow with age: fewer maximal/impact moves, no more than 3 sets,
 * moderate rep ranges (lighter loads) and shorter holds. Volume is capped, not cut to "easy". */
const AGE_LIMITS: Record<AgeBand, { excluded: string[]; maxSets: number; minReps: number; maxHoldSeconds: number; note: string | null }> = {
  under35: { excluded: [], maxSets: 99, minReps: 0, maxHoldSeconds: 999, note: null },
  '35to49': { excluded: MAXIMAL_TERMS, maxSets: 3, minReps: 8, maxHoldSeconds: 60,
    note: 'Age 35+: maximal-effort lifts are left out, sets are capped at 3 and heavy low-rep work uses 8+ reps to protect joints and recovery.' },
  '50to64': { excluded: HIGH_IMPACT_TERMS, maxSets: 3, minReps: 10, maxHoldSeconds: 45,
    note: 'Age 50+: high-impact and maximal efforts are left out, sets are capped at 3 and loads stay moderate (10+ reps).' },
  '65plus': { excluded: SENIOR_TERMS, maxSets: 3, minReps: 10, maxHoldSeconds: 30,
    note: 'Age 65+: jumping, Olympic lifts and maximal efforts are left out; sets are capped at 3 with moderate loads and holds up to 30 s. Keep a stable support nearby for balance.' },
};

/** Applies the age caps to a prescription such as "4 × 6" or "3 × 45 s at easy effort". */
const INTENSITY_NOTES: Record<'starter' | 'building' | 'advanced', string | null> = {
  starter: 'Starter intensity from your activity level and body index: 2 sets per exercise, no jumping or max-effort work. Intensity rises as you log consistent weeks.',
  building: null,
  advanced: 'Advanced intensity from your activity level and body index: one extra working set per exercise.',
};
function tierPrescription(prescription: string, tier: 'starter' | 'building' | 'advanced') {
  return prescription.replace(/^\d+/, sets => String(tier === 'starter' ? Math.min(Number(sets), 2) : tier === 'advanced' ? Math.min(Number(sets) + 1, 5) : Number(sets)));
}

export function limitPrescription(prescription: string, band: AgeBand) {
  const limits = AGE_LIMITS[band];
  return prescription.replace(/^(\d+) × (\d+)( s)?/, (_, sets: string, amount: string, timed?: string) =>
    `${Math.min(Number(sets), limits.maxSets)} × ${timed ? Math.min(Number(amount), limits.maxHoldSeconds) : Math.max(Number(amount), limits.minReps)}${timed ?? ''}`);
}

function feedbackEffort(entry?: CoachFeedback): 'hard' | 'easy' | 'normal' {
  if (!entry) return 'normal';
  if (entry.difficulty === 'too_hard' || entry.rpe >= 8) return 'hard';
  if (entry.difficulty === 'too_easy' && entry.rpe <= 5) return 'easy';
  return 'normal';
}

/** Most recent report per exercise; input is newest first. */
function latestFeedback(feedback: CoachFeedback[]) {
  const latest = new Map<string, CoachFeedback>();
  for (const entry of feedback) {
    const key = normalized(entry.exercise);
    if (key && !latest.has(key)) latest.set(key, entry);
  }
  return latest;
}

/** Only the signals the planner acts on. Hashing these instead of raw reports
 * means a new RPE that changes nothing (6 → 7) does not regenerate the program. */
export function feedbackSignals(feedback: CoachFeedback[]) {
  return [...latestFeedback(feedback)].map(([exercise, entry]) => ({ exercise, effort: feedbackEffort(entry), pain: entry.pain, enjoyment: entry.enjoyment ?? null }))
    .filter(signal => signal.pain || signal.effort !== 'normal' || signal.enjoyment !== null)
    .sort((a, b) => a.exercise.localeCompare(b.exercise));
}

export interface PlanProfile extends BodyIndexProfile { goal: string; age?: string; injuries?: string[]; healthRisks?: string[]; days?: string[]; duration?: string; equipment?: string[]; conditions?: string[]; split?: string; createdAt?: string | Date; }

/** A focus on only the front (quads) or only the back (hamstrings, glutes) of the legs keeps to that side; calves fit both. */
function matchesLegSide(exercise: LibraryExercise, keywords: string[]) {
  const front = keywords.includes('quad'), rear = keywords.includes('hamstring') || keywords.includes('glute');
  if (keywords.includes('*') || keywords.includes('leg') || front === rear) return true;
  if (/calf|calves/i.test(exercise.name)) return true;
  if (/squat|lunge|leg press|leg extension|step[ -]?up|wall sit/i.test(exercise.name)) return front;
  return /deadlift|good morning|curl|thrust|bridge|kickback|hamstring|glute/i.test(`${exercise.name} ${exercise.targetMuscle}`) ? rear : front;
}

export class CoachPlanner {
  build(profile: PlanProfile, library: LibraryExercise[], feedback: CoachFeedback[] = []) {
    const equipment = profile.equipment ?? [];
    const duration = profile.duration ?? '45 min';
    const available = this.filterByEquipment(library, equipment);
    const scheduled = scheduledWeekdays(profile.days);
    const sessionCount = scheduled.size;
    const split = effectiveSplit(profile.split, sessionCount);
    const focusRotation = split ? TRAINING_SPLITS[split].rotation : FOCUS_BY_GOAL[profile.goal] ?? FOCUS_BY_GOAL['General fitness'];
    // Resistance training matters more with age, so the program keeps its
    // exercises but applies graduated preventive limits from 35 (AGE_LIMITS).
    const band = ageBand(profile.age);
    const perWorkout = EXERCISES_BY_DURATION[duration] ?? 5;
    const restrictions = [...(profile.injuries ?? []), ...(profile.healthRisks ?? [])];
    const unknownRestriction = restrictions.some(label => !exclusionsFor(label));
    const excluded = [...(profile.conditions ?? []), ...restrictions].flatMap(label => exclusionsFor(label) ?? []);
    excluded.push(...AGE_LIMITS[band].excluded);
    // Body index: starters skip jumps and do fewer sets; advanced users get one more set (age caps still apply).
    const tier = fitnessTier(profile);
    if (tier === 'starter') excluded.push(...HIGH_IMPACT_TERMS);
    // Heavy low-rep days need a known adult age under 35, some training experience and no reported health limit.
    const heavyAllowed = Number(profile.age) >= 18 && band === 'under35' && tier !== 'starter' && ![...(profile.conditions ?? []), ...restrictions].some(label => label !== 'None of these');
    const latest = latestFeedback(feedback);
    let workoutIndex = 0;

    const days = WEEKDAYS.map(weekday => {
      if (!scheduled.has(weekday.index)) {
        return { ...weekday, isWorkoutDay: false, title: weekday.index === 6 ? 'Rest day' : 'Recovery day', focus: null, exercises: [] };
      }
      const [focusTitle, keywords, load] = focusRotation[workoutIndex % focusRotation.length];
      const heavy = load === 'heavy' && heavyAllowed;
      const title = load === 'heavy' && !heavy ? focusTitle.replace('Heavy', 'Body') : focusTitle;
      const picked = unknownRestriction ? [] : this.pickExercises(available, keywords, excluded, perWorkout, profile.goal, latest, band, heavy);
      workoutIndex += 1;
      const tip = picked.find(exercise => /press|squat|row|deadlift/i.test(exercise.name) && exercise.formTip) ?? picked.find(exercise => exercise.formTip);
      return { ...weekday, isWorkoutDay: true, title, focus: title, exercises: picked,
        equipmentLabel: [...new Set(picked.map(exercise => exercise.equipment))].join(' + '),
        formTip: tip ? { exerciseName: tip.name, text: tip.formTip } : null,
        availabilityNote: unknownRestriction ? 'A reported health restriction needs review before exercises can be suggested.' : picked.length < perWorkout ? `Only ${picked.length} matching exercises are available for this program with your equipment and health preferences.` : null,
      };
    });

    const joinedAt = profile.createdAt ? new Date(profile.createdAt).getTime() : NaN;
    const week = Number.isFinite(joinedAt) ? `Week ${Math.max(1, Math.floor((Date.now() - joinedAt) / (7 * 86400000)) + 1)} · ` : '';
    return {
      goal: profile.goal,
      split,
      weekLabel: `${week}${sessionCount} sessions planned`,
      sessionCount,
      duration,
      libraryReady: available.length > 0,
      sets: limitPrescription(tierPrescription(SETS_BY_GOAL[profile.goal] ?? SETS_BY_GOAL['General fitness'], tier), band),
      intensity: tier,
      intensityNote: INTENSITY_NOTES[tier],
      ageNote: AGE_LIMITS[band].note,
      days,
    };
  }

  /** Keeps exercises whose equipment matches the profile, requiring no match when the library is silent. */
  private filterByEquipment(library: LibraryExercise[], equipment: string[]): LibraryExercise[] {
    if (equipment.includes('Full gym') || equipment.length === 0) return library;
    const wanted = equipment.map(value => value.toLowerCase());
    const hasBar = wanted.includes('pull-up bar');
    return library.filter(exercise => {
      const available = exercise.equipment.trim().toLowerCase();
      if (!available) return false;
      const normalize = (value: string) => value.replace(' only', '').replace(/s$/, '').trim();
      // Bodyweight always fits, except hanging moves, which need a pull-up bar.
      if (available.includes('bodyweight')) return hasBar || !PULL_UP_BAR_MOVES.test(exercise.name);
      return wanted.some(value => normalize(value) === normalize(available));
    });
  }

  private pickExercises(library: LibraryExercise[], keywords: string[], excluded: string[], count: number, goal: string, feedback: Map<string, CoachFeedback>, band: AgeBand = 'under35', heavy = false) {
    // Feedback never changes which exercises are picked; applyFeedback adjusts their sets, reps and tips instead.
    const safe = library.filter(exercise => {
      const haystack = normalized(`${exercise.name} ${exercise.group} ${exercise.targetMuscle}`);
      const category = primaryCategory(exercise.targetMuscle, exercise.group);
      const eligible = category === 'Cardio' ? goal === 'Endurance' : suitableStrengthMovement(exercise.name);
      return !excluded.some(term => haystack.includes(normalized(term))) && eligible && matchesFocus(category, exercise.name, keywords) && (category !== 'Legs' || matchesLegSide(exercise, keywords));
    });
    const priority = (exercise: LibraryExercise) => ['bodyweight push', 'horizontal push', 'vertical push', 'squat', 'hinge', 'row', 'vertical pull'].includes(movementFamily(exercise.name)) ? 0 : primaryCategory(exercise.targetMuscle, exercise.group) === 'Core' ? 2 : 1;
    const scored = safe
      .map(exercise => ({ exercise, score: commonMovementScore(exercise.name) }))
      .sort((a, b) => priority(a.exercise) - priority(b.exercise) || b.score - a.score || a.exercise.name.localeCompare(b.exercise.name))
      .map(entry => entry.exercise);
    // Prefer distinct movement families before adding a second variant.
    const coreFocus = keywords.includes('core') || keywords.includes('ab');
    const family = (exercise: LibraryExercise) => primaryCategory(exercise.targetMuscle, exercise.group) === 'Core' && !coreFocus ? 'core' : movementFamily(exercise.name);
    const picked: LibraryExercise[] = [];
    const families = new Set<string>();
    const pick = (exercise?: LibraryExercise) => { if (exercise && picked.length < count && !families.has(family(exercise))) { picked.push(exercise); families.add(family(exercise)); } };
    for (const muscle of COVER_ORDER.filter(names => names.some(name => keywords.includes(name)))) {
      // A "calf press" or "pulldown biceps curl" must not use up the bench press or pulldown of the session.
      const ownLift = muscle.some(name => ['chest', 'back', 'shoulder'].includes(name));
      pick(scored.find(exercise => !families.has(family(exercise)) && (ownLift || !UPPER_LIFTS.includes(family(exercise))) && matchesFocus(primaryCategory(exercise.targetMuscle, exercise.group), exercise.name, muscle)));
    }
    for (const exercise of scored) pick(exercise);
    picked.sort((a, b) => scored.indexOf(a) - scored.indexOf(b));
    return picked.map(exercise => ({
      exerciseId: exercise.id,
      slug: exercise.id,
      gifUrl: exercise.gifUrl,
      instructions: exercise.instructions,
      name: exercise.name,
      group: exercise.group,
      targetMuscle: exercise.targetMuscle,
      equipment: exercise.equipment,
      tracking: 'Manual',
      prescription: limitPrescription(prescription(exercise), band),
      formTip: exercise.instructions.find(step => step.trim()) ?? null,
      feedbackTip: null as string | null,
    }));
    function prescription(exercise: LibraryExercise) {
      const bigLift = heavy && !/bodyweight/i.test(exercise.equipment) && /press|squat|row|deadlift|pulldown/i.test(exercise.name);
      if (bigLift) return '4 × 5';
      const timed = primaryCategory(exercise.targetMuscle, exercise.group) === 'Cardio' || /plank|wall sit|hold/i.test(exercise.name);
      const base = timed ? '3 × 45 s' : goal === 'Build muscle' ? (/bench|incline|floor press|squat|row|deadlift/i.test(exercise.name) ? '4 × 10' : /lateral raise/i.test(exercise.name) ? '3 × 15' : /overhead|shoulder press/i.test(exercise.name) ? '3 × 10' : '3 × 12') : SETS_BY_GOAL[goal] ?? SETS_BY_GOAL['General fitness'];
      return base;
    }
  }
}

type PlannedExercise = { name: string; exerciseId?: string; prescription?: string; feedbackTip?: string | null };
/**
 * Workout feedback never swaps or reorders exercises. It nudges the prescription of the exercise it was given for
 * (one set fewer when it was too hard, two reps more when it was too easy, at most 2 lighter sets after pain) and adds
 * a tip. Applied when the plan is read, so the latest feedback always shows without regenerating the plan.
 */
export function applyFeedback<T extends { days: { exercises: PlannedExercise[] }[] }>(plan: T, feedback: CoachFeedback[]): T {
  const latest = latestFeedback(feedback);
  if (!latest.size) return plan;
  return { ...plan, days: plan.days.map(day => ({ ...day, exercises: day.exercises.map(exercise => {
    const entry = latest.get(normalized(exercise.name)) ?? (exercise.exerciseId ? latest.get(normalized(exercise.exerciseId)) : undefined);
    if (!entry) return exercise;
    const match = /^(\d+) × (\d+)( s)?/.exec(exercise.prescription ?? '');
    const sets = match ? Number(match[1]) : null, amount = match ? Number(match[2]) : null, timed = Boolean(match?.[3]);
    const effort = feedbackEffort(entry);
    let prescription = exercise.prescription, tip: string | null = null;
    if (entry.pain) {
      if (sets !== null) prescription = exercise.prescription!.replace(/^\d+/, String(Math.min(sets, 2)));
      tip = 'You reported pain last time: use a lighter weight and a pain-free range of motion, warm up well, and stop this exercise if the pain returns. Sharp or lasting pain should be checked by a health professional.';
    } else if (effort === 'hard') {
      if (sets !== null) prescription = exercise.prescription!.replace(/^\d+/, String(Math.max(2, sets - 1)));
      tip = `Felt hard last time (effort ${entry.rpe}/10): one fewer set this week. Keep the same weight, lower it slowly and rest a little longer between sets.`;
    } else if (effort === 'easy') {
      // "3 × 8-10" becomes "3 × 10-12": both ends of a rep range move together.
      if (amount !== null) prescription = exercise.prescription!.replace(/× (\d+)(?:-(\d+))?/, (_match, low: string, high?: string) => `× ${Number(low) + (timed ? 10 : 2)}${high ? `-${Number(high) + (timed ? 10 : 2)}` : ''}`);
      tip = `Felt easy last time (effort ${entry.rpe}/10): ${timed ? 'hold 10 s longer' : 'two more reps per set'}. When every set reaches the top, add 2.5 kg (or the next dumbbell) next session.`;
    } else if ((entry.enjoyment ?? 3) <= 2) {
      tip = 'You rated this low: try a slightly different grip, stance or tempo, and ask Phiq for a variation if it still feels wrong.';
    }
    return { ...exercise, prescription, feedbackTip: tip };
  }) })) };
}
