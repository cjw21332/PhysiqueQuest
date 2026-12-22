export type Pattern = 'Push' | 'Pull' | 'Legs' | 'Core';
/** `slug` values are regions of react-native-body-highlighter 3.2.0, which has no separate lats region. */
export type MuscleTarget = { muscle: string; slug: string; pattern: Pattern };

// First match wins, so narrow names ("lower back", "abductors") come before broad ones ("back").
const targets: [RegExp, MuscleTarget][] = [
  [/\b(pectorals?|pecs?|chest|serratus)\b/i, { muscle: 'Chest', slug: 'chest', pattern: 'Push' }],
  [/\b(delts?|deltoids?|shoulders?)\b/i, { muscle: 'Shoulders', slug: 'deltoids', pattern: 'Push' }],
  [/\btriceps\b/i, { muscle: 'Triceps', slug: 'triceps', pattern: 'Push' }],
  [/\b(spine|lower back|spinal erectors?)\b/i, { muscle: 'Back', slug: 'lower-back', pattern: 'Pull' }],
  [/\b(traps?|trapezius|levator scapulae)\b/i, { muscle: 'Back', slug: 'trapezius', pattern: 'Pull' }],
  [/\b(lats?|latissimus|upper back|rhomboids?|back)\b/i, { muscle: 'Back', slug: 'upper-back', pattern: 'Pull' }],
  [/\b(biceps|brachialis|brachioradialis)\b/i, { muscle: 'Biceps', slug: 'biceps', pattern: 'Pull' }],
  [/\b(forearms?|wrists?)\b/i, { muscle: 'Forearms', slug: 'forearm', pattern: 'Pull' }],
  [/\b(quadriceps|quads?)\b/i, { muscle: 'Quadriceps', slug: 'quadriceps', pattern: 'Legs' }],
  [/\bhamstrings?\b/i, { muscle: 'Hamstrings', slug: 'hamstring', pattern: 'Legs' }],
  [/\b(glutes?|gluteals?|abductors?)\b/i, { muscle: 'Glutes', slug: 'gluteal', pattern: 'Legs' }],
  [/\badductors?\b/i, { muscle: 'Adductors', slug: 'adductors', pattern: 'Legs' }],
  [/\b(calves|calf|gastrocnemius|soleus)\b/i, { muscle: 'Calves', slug: 'calves', pattern: 'Legs' }],
  [/\bobliques?\b/i, { muscle: 'Core', slug: 'obliques', pattern: 'Core' }],
  [/\b(abs|abdominals?|core|waist)\b/i, { muscle: 'Core', slug: 'abs', pattern: 'Core' }],
];
// The same name hints the app uses (frontend/lib/progressMuscles.ts), narrow movements first.
const nameHints: [RegExp, string][] = [
  [/\b(romanian deadlift|leg curl|hamstrings?)\b/i, 'hamstrings'], [/\b(glutes?|hip thrust|glute bridge)\b/i, 'glutes'],
  [/\b(calf raise|calves)\b/i, 'calves'], [/\b(squats?|leg press|leg extension|lunges?)\b/i, 'quads'],
  [/\b(triceps?|pushdown|skull[ -]?crusher)\b/i, 'triceps'], [/\b(biceps?|hammer curl|preacher curl|concentration curl)\b/i, 'biceps'],
  [/\b(overhead press|shoulder press|lateral raise|front raise|reverse fly)\b/i, 'shoulders'],
  [/\b(bench press|chest press|chest fly|pec(?: deck)? fly|push[ -]?up|floor press)\b/i, 'chest'],
  [/\b(rows?|pull[ -]?ups?|pulldowns?|chin[ -]?ups?|lat pullover)\b/i, 'lats'], [/\b(plank|crunch|dead bug|bird dog|sit[ -]?up)\b/i, 'abs'],
];
const find = (text: string) => targets.find(([pattern]) => pattern.test(text))?.[1];

/** One primary muscle per exercise, so volume is never counted twice. Null when neither the record nor the name says. */
export function primaryMuscle(name: string, recorded: string[] = []): (MuscleTarget & { estimated: boolean }) | null {
  for (const value of recorded) { const match = find(value); if (match) return { ...match, estimated: false }; }
  const hint = nameHints.find(([pattern]) => pattern.test(name))?.[1];
  return hint ? { ...find(hint)!, estimated: true } : null;
}
