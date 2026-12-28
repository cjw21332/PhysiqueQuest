import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { CoachPlanner, effectiveSplit, TRAINING_SPLITS, type LibraryExercise, type PlanProfile } from './coach-planner.js';
import { coachProgramContext } from './coach.service.js';
import type { Profile } from '../profile/schemas/profile.schema.js';

const base = { goal: 'Build muscle', age: '25', height: '175', weight: '70', activity: 'Moderate', duration: '45 min', equipment: ['Full gym'] };
const titles = (plan: ReturnType<CoachPlanner['build']>) => plan.days.filter(day => day.isWorkoutDay).map(day => day.title);

describe('optional training split', () => {
  it('uses the chosen split when it fits the training days', () => {
    const plan = new CoachPlanner().build({ ...base, days: ['Monday', 'Wednesday', 'Friday'], split: 'fb-u-l-3' }, []);
    expect(plan.split).toBe('fb-u-l-3');
    expect(titles(plan)).toEqual(['Full Body', 'Upper Body', 'Lower Body']);
  });

  it('falls back to the goal rotation when the split does not fit or is not chosen', () => {
    const fallback = new CoachPlanner().build({ ...base, days: ['Monday', 'Wednesday', 'Friday'], split: 'ppl-6' }, []);
    const none = new CoachPlanner().build({ ...base, days: ['Monday', 'Wednesday', 'Friday'] }, []);
    expect(fallback.split).toBeNull();
    expect(titles(fallback)).toEqual(titles(none));
    expect(effectiveSplit('', 3)).toBeNull();
    expect(effectiveSplit('unknown', 3)).toBeNull();
  });

  it('regenerates the plan only when an applied split changes', () => {
    const profile = { ...base, days: ['Monday', 'Tuesday', 'Thursday', 'Friday'] } as unknown as Profile;
    const plain = coachProgramContext(profile, {}).contextHash;
    expect(coachProgramContext({ ...profile, split: 'ppl-6' } as Profile, {}).contextHash).toBe(plain);
    expect(coachProgramContext({ ...profile, split: 'ul-4' } as Profile, {}).contextHash).not.toBe(plain);
  });

  it('matches the app catalog and the edge worker: same ids, day counts and session order', async () => {
    // Loaded by path so these files stay outside the backend's own type check.
    const load = (path: string) => import(/* @vite-ignore */ `/@fs/${fileURLToPath(new URL(`../../../${path}`, import.meta.url)).replaceAll('\\', '/').replace(/^\//, '')}`);
    const [catalog, worker, schema] = await Promise.all([load('frontend/lib/programCatalog.ts'), load('workers/api/src/coach/coach-planner.ts'), load('workers/api/src/schemas/stage2a.ts')]);
    expect(worker.TRAINING_SPLITS).toEqual(TRAINING_SPLITS);
    expect(schema.TRAINING_SPLIT_IDS).toEqual(Object.keys(TRAINING_SPLITS));
    type Template = { id: string; daysPerWeek: string; days: { weekday: number }[] };
    const templates: Template[] = [...catalog.SPLITS, ...catalog.ATHLETES, ...catalog.HEALTH_PROGRAMS];
    expect(templates.map(item => item.id).sort()).toEqual(Object.keys(TRAINING_SPLITS).sort());
    // "Upper Body" and "Upper", or "Chest & Back" and "Chest + Back", are the same session.
    const session = (title: string) => title.replace(/&/g, '+').replace(/^(Upper|Lower) Body$/, '$1');
    for (const template of templates) {
      const [low, high = low] = template.daysPerWeek.split('-').map(Number);
      const { days, rotation } = TRAINING_SPLITS[template.id];
      expect([days[0], days.at(-1)], template.id).toEqual([low, high]);
      const sessions = catalog.templateDays(template).map((day: { title: string }) => session(day.title));
      expect(sessions, template.id).toEqual(sessions.map((_: string, index: number) => session(rotation[index % rotation.length][0])));
    }
  });

  const library: LibraryExercise[] = [
    ['Barbell bench press', 'Chest', 'Barbell'], ['Dumbbell fly', 'Chest', 'Dumbbell'], ['Push-up', 'Chest', 'Bodyweight'], ['Overhead press', 'Shoulders', 'Barbell'], ['Lateral raise', 'Shoulders', 'Dumbbell'],
    ['Barbell row', 'Back', 'Barbell'], ['Lat pulldown', 'Back', 'Cable'], ['Biceps curl', 'Arms', 'Dumbbell'], ['Triceps extension', 'Arms', 'Cable'], ['Barbell squat', 'Glutes', 'Barbell'], ['Leg extension', 'Quadriceps', 'Machine'],
    ['Lunge', 'Quadriceps', 'Dumbbell'], ['Romanian deadlift', 'Hamstrings', 'Barbell'], ['Leg curl', 'Hamstrings', 'Machine'], ['Glute bridge', 'Glutes', 'Bodyweight'], ['Calf raise', 'Calves', 'Machine'], ['Plank', 'Core', 'Bodyweight'],
  ].map(([name, targetMuscle, equipment]) => ({ id: name, name, group: targetMuscle, targetMuscle, equipment, pose: '', instructions: [] }));
  const four = ['Monday', 'Tuesday', 'Thursday', 'Friday'];
  const names = (day: { exercises: { name: string }[] }) => day.exercises.map(exercise => exercise.name);
  const training = (profile: Partial<PlanProfile>) => new CoachPlanner().build({ ...base, duration: '60+ min', days: four, ...profile }, library).days.filter(day => day.isWorkoutDay);

  it('fills each new split with the muscles its days name', () => {
    const [push, pull] = training({ split: 'push-pull-4' });
    expect(names(push)).toEqual(expect.arrayContaining(['Barbell squat', 'Barbell bench press', 'Triceps extension']));
    expect(names(push)).not.toContain('Romanian deadlift');
    expect(names(pull)).toEqual(expect.arrayContaining(['Romanian deadlift', 'Barbell row', 'Biceps curl']));
    expect(names(pull)).not.toContain('Barbell squat');
    const [torso, limbs] = training({ split: 'torso-limbs-4' });
    expect(names(torso)).toEqual(expect.arrayContaining(['Barbell bench press', 'Barbell row', 'Overhead press']));
    expect(names(limbs)).toEqual(expect.arrayContaining(['Barbell squat', 'Romanian deadlift', 'Biceps curl', 'Triceps extension']));
    const days = training({ split: 'phat-5', days: [...four, 'Saturday'] });
    expect(days.map(day => day.title)).toEqual(['Upper Heavy', 'Lower Heavy', 'Back + Shoulders', 'Lower Body', 'Chest + Arms']);
    for (const day of days) expect(day.exercises.length, day.title).toBeGreaterThan(2);
  });

  it('leaves arms room on a limbs day of any length', () => {
    for (const duration of ['20 min', '30 min', '45 min']) expect(names(training({ split: 'torso-limbs-4', duration })[1]).join(), duration).toMatch(/Biceps|Triceps/);
  });

  it('uses low reps on heavy days only for experienced adults without health limits', () => {
    const bench = (profile: Partial<PlanProfile>) => { const [day] = training({ split: 'phul-4', activity: 'Active', ...profile }); return [day.title, day.exercises.find(exercise => exercise.name === 'Barbell bench press')?.prescription]; };
    expect(bench({})).toEqual(['Upper Heavy', '4 × 5']);
    expect(bench({ conditions: ['None of these'] })).toEqual(['Upper Heavy', '4 × 5']);
    for (const profile of [{ conditions: ['Hypertension'] }, { healthRisks: ['Heart condition'] }, { age: '16' }, { age: '52' }, { age: undefined }, { activity: 'Sedentary' }]) expect(bench(profile), JSON.stringify(profile)).toEqual(['Upper Body', expect.not.stringMatching(/× 5$/)]);
  });

  it('applies injury and equipment limits to every split', () => {
    for (const [split, { days }] of Object.entries(TRAINING_SPLITS)) {
      const week = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].slice(0, days[0]);
      const knee = training({ split, days: week, conditions: ['Knee injury'] }).flatMap(names).join();
      expect(knee, split).not.toMatch(/squat|lunge|leg press/i);
      const home = training({ split, days: week, equipment: ['Dumbbells'] }).flatMap(day => day.exercises.map(exercise => exercise.equipment));
      expect([...new Set(home)].filter(item => !['Dumbbell', 'Bodyweight'].includes(item)), split).toEqual([]);
    }
  });
});
