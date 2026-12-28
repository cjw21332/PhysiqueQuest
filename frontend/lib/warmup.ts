// Warm-ups built from the day's own exercises.
// 1. A short general warm-up before the session: easy cardio, then dynamic moves for the joints
//    and muscles the day trains (push: shoulders/chest/elbows, pull: upper back/shoulders, legs: hips/knees/ankles).
// 2. Ramp-up (warm-up) sets before the first loaded exercise of each movement family. Later exercises
//    for the same muscles are already warm, so they go straight to working sets: a push day ramps once,
//    a full-body day ramps once for legs, once for pushing and once for pulling.
import { classify } from './programSuggest';

export type Family = 'push' | 'pull' | 'legs' | 'core';
export type WarmupMove = { name: string; dose: string; cue: string };
export type RampSet = { percent: number; reps: number };

type Exercise = { exerciseId: string; name: string; equipment?: string; prescription?: string };

const PULL = /row|pull|chin|pulldown|curl|face pull|rear delt|reverse (pec|fly)|shrug|pullover|\blats?\b/i;

export function movementFamily(name: string, equipment = ''): Family {
  const info = classify(name, equipment);
  if (info.kind === 'core') return 'core';
  if (info.region === 'lower') return 'legs';
  return PULL.test(name) ? 'pull' : 'push';
}

const GENERAL: WarmupMove = { name: 'Easy cardio', dose: '2-3 min', cue: 'March, jog in place, jumping jacks or an easy bike. Breathe faster, not hard.' };
const MOVES: Record<Family, WarmupMove[]> = {
  push: [
    { name: 'Arm circles', dose: '10 each way', cue: 'Small to big circles, shoulders relaxed.' },
    { name: 'Band pull-aparts or wall slides', dose: '12 reps', cue: 'Squeeze the shoulder blades back and down.' },
    { name: 'Scapular push-ups', dose: '10 reps', cue: 'Arms straight; let the chest sink, then push the floor away.' },
    { name: 'Incline push-ups', dose: '8 reps', cue: 'Slow and controlled to wake up the chest, shoulders and triceps.' },
  ],
  pull: [
    { name: 'Cat-cow', dose: '8 reps', cue: 'Round, then arch the whole spine slowly.' },
    { name: 'Thoracic rotations', dose: '6 each side', cue: 'On all fours, hand behind the head, open the elbow to the ceiling.' },
    { name: 'Band rows or scapular pulls', dose: '12 reps', cue: 'Pull the shoulder blades together before the arms bend.' },
    { name: 'Dead hang or doorway lat stretch', dose: '20 sec', cue: 'Let the shoulders open up gently.' },
  ],
  legs: [
    { name: 'Leg swings', dose: '10 each leg', cue: 'Front-to-back, then side-to-side, holding a wall.' },
    { name: 'Hip circles', dose: '8 each way', cue: 'Hands on hips, big slow circles.' },
    { name: 'Bodyweight squats', dose: '12 reps', cue: 'Full depth you can control, knees tracking over toes.' },
    { name: 'Walking lunges', dose: '6 each leg', cue: 'Tall chest; a slight pause at the bottom.' },
    { name: 'Glute bridges', dose: '12 reps', cue: 'Squeeze the glutes at the top for a second.' },
  ],
  core: [
    { name: 'Cat-cow', dose: '8 reps', cue: 'Round, then arch the whole spine slowly.' },
    { name: 'Dead bugs', dose: '8 each side', cue: 'Low back stays pressed to the floor.' },
  ],
};

/** The pre-session warm-up for a day's exercises: easy cardio, then moves for each family it trains. */
export function warmupRoutine(exercises: Pick<Exercise, 'name' | 'equipment'>[]): WarmupMove[] {
  const families = new Set(exercises.map(row => movementFamily(row.name, row.equipment)));
  // Legs first (hips and knees take longest to loosen); core moves only when the day is core-only.
  const picked = (['legs', 'push', 'pull', 'core'] as Family[]).filter(family => families.has(family) && (family !== 'core' || families.size === 1));
  const moves = picked.flatMap(family => MOVES[family]);
  return [GENERAL, ...moves.filter((move, index) => moves.findIndex(other => other.name === move.name) === index)];
}

const timed = (prescription?: string) => /[×x]\s*\d+\s*(s|sec|min)\b/i.test(prescription ?? '');

/**
 * Warm-up sets per exercise id: only the first loaded exercise of each family gets a ramp.
 * Heavy barbell lifts ramp in three steps, other compounds in two, an isolation opener in one.
 */
export function warmupSetPlan(exercises: Exercise[]): Record<string, RampSet[]> {
  const seen = new Set<Family>();
  const plan: Record<string, RampSet[]> = {};
  for (const row of exercises) {
    const family = movementFamily(row.name, row.equipment);
    if (family === 'core' || seen.has(family)) continue;
    const info = classify(row.name, row.equipment);
    // Bodyweight, band or timed work has no load to ramp; the general warm-up covers it.
    if (info.load === 'bodyweight' || info.load === 'band' || timed(row.prescription)) continue;
    seen.add(family);
    plan[row.exerciseId] = info.kind === 'main' && info.load === 'barbell'
      ? [{ percent: 40, reps: 8 }, { percent: 60, reps: 5 }, { percent: 80, reps: 3 }]
      : info.kind === 'iso' ? [{ percent: 50, reps: 10 }]
      : [{ percent: 50, reps: 8 }, { percent: 75, reps: 4 }];
  }
  return plan;
}

/** Rest after a warm-up set: short between them, longer before the first working set, never more than the person's own rest. */
export const warmupRest = (last: boolean, ownRest: number) => Math.min(ownRest, last ? 90 : 60);

/** Warm-up weight for a working weight, rounded to loadable steps; undefined when no working weight is known. */
export function rampWeight(working: number, percent: number, unit: 'kg' | 'lbs') {
  if (!(working > 0)) return undefined;
  const step = unit === 'lbs' ? 5 : 2.5;
  return Math.round(working * percent / 100 / step) * step;
}
