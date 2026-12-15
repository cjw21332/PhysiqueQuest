/**
 * coach_programs.contextHash fixtures for the Cloudflare Worker port, made with the real coachProgramContext.
 *   DUMP_FIXTURES=1 npx vitest run scripts/coach-context-fixtures.spec.ts   → workers/api/test/fixtures/coach-context.json
 * The Worker must produce the same hash for every case, or its saved-plan reads miss (and pass through to Render).
 */
import { describe, it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { coachProgramContext } from '../src/coach/coach.service.js';
import { applyFeedback, CoachPlanner } from '../src/coach/coach-planner.js';

const DIR = new URL('../../workers/api/test/fixtures/', import.meta.url);
const goals = ['Build muscle', 'Strength', 'Weight loss', 'Endurance', 'General fitness'];
const daySets = [['Monday', 'Wednesday', 'Friday'], ['m', 't', 'w', 't', 'f'], ['m-0', 't-3', 's-6'], ['Tuesday'], [], undefined,
  ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']];
const ages = [undefined, '22', '34', '35', '49', '50', '64', '65', '80', 'abc'];
const equipments = [undefined, [], ['Full gym'], ['Dumbbells', 'barbell'], [' Cable ', 'cable', 'Kettlebell'], ['Bodyweight only', 'Pull-up bar']];
const health = [{}, { injuries: ['Knee', ' knee '], healthRisks: ['Asthma'] }, { injuries: ['Shoulder'], healthRisks: ['Heart'], healthConsentAt: '2026-01-01T00:00:00.000Z' }];
const durations = [undefined, '20 min', '60+ min'];
const settingsValues = [{}, { equipment: ['Machine', 'Cable'], duration: '30 min' }];
const conditions = [undefined, [], ['Asthma', ' asthma', 'Diabetes']];
const extras = [{}, { split: 'ppl' }, { split: 'upper-lower', height: '180', weight: '80', activity: 'Very active' }, { createdAt: '2026-01-05T00:00:00.000Z' }];

describe.skipIf(!process.env.DUMP_FIXTURES)('dump coach context fixtures', () => {
  it('writes contextHash per profile shape', () => {
    const cases: { profile: Record<string, unknown>; values: Record<string, unknown>; contextHash: string }[] = [];
    // Seeded pseudo-random picks per dimension (mulberry32), so the matrix is varied but reproducible.
    let seed = 0x9e3779b9;
    const rand = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const pick = <T>(items: T[]) => items[Math.floor(rand() * items.length)];
    for (let n = 0; n < 420; n++) {
      const profile: Record<string, unknown> = {
        goal: pick(goals), days: pick(daySets), age: pick(ages), equipment: pick(equipments), duration: pick(durations),
        conditions: pick(conditions), ...pick(health), ...pick(extras),
      };
      for (const k of Object.keys(profile)) if (profile[k] === undefined) delete profile[k];
      const values = pick(settingsValues);
      cases.push({ profile, values, contextHash: coachProgramContext(profile as never, values).contextHash });
    }
    // Full plans from a fixed library, weekLabel removed (it depends on today's date), with and without feedback.
    const library = ['Bench Press:Chest:Barbell', 'Push-up:Chest:Bodyweight', 'Barbell Row:Back:Barbell', 'Pull-up:Back:Bodyweight', 'Squat:Legs:Barbell',
      'Lunge:Legs:Dumbbells', 'Plank:Core:Bodyweight', 'Crunch:Core:Bodyweight', 'Overhead Press:Shoulders:Barbell', 'Lateral Raise:Shoulders:Dumbbells',
      'Biceps Curl:Arms:Dumbbells', 'Triceps Dip:Arms:Bodyweight'].map((row, k) => {
      const [name, group, equipment] = row.split(':');
      return { id: `ex${k}`, _id: `ex${k}`, name, group, targetMuscle: group, equipment, gifUrl: '', instructions: [], bodyParts: [], targetMuscles: [], secondaryMuscles: [] };
    });
    const feedback = [{ exercise: 'Squat', rpe: 9, difficulty: 'too_hard', enjoyment: 2, pain: true }, { exercise: 'Bench Press', rpe: 5, difficulty: 'too_easy', pain: false }];
    const strip = (p: Record<string, unknown>) => { const { weekLabel: _w, ...rest } = p; return rest; };
    const plans = cases.slice(0, 40).map(({ profile, values }) => {
      const { context } = coachProgramContext(profile as never, values);
      const plan = new CoachPlanner().build(context, library as never, []);
      const withFeedback = applyFeedback(structuredClone(plan), feedback as never);
      return { profile, values, plan: strip(plan as never), withFeedback: strip(withFeedback as never) };
    });
    writeFileSync(new URL('coach-context.json', DIR), JSON.stringify({ cases, feedback, library, plans }));
  });
});
