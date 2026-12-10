import { describe, expect, it } from 'vitest';
import { CoachPlanner, effectiveSplit } from './coach-planner.js';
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

  it('knows every program the app offers, so any listed split shapes the plan', async () => {
    const { TRAINING_SPLITS } = await import('./coach-planner.js');
    // Mirrors SPLITS, ATHLETES and HEALTH_PROGRAMS in frontend/lib/programCatalog.ts.
    const catalog = ['fb-1', 'ppl-3', 'fb-4', 'fb-hf', 'ul-6', 'ppl-6', 'arnold-6', 'bro-5', 'ppl-ul-5', 'ul-4', 'ant-post-4', 'fbeod', 'fb-u-l-3', 'u-l-fb-3', 'fb-ab-2', 'ul-2',
      'arnold-golden-era', 'ronnie-heavy-mass', 'dorian-hit', 'mentzer-heavy-duty', 'reeves-classic', 'zane-symmetry', 'cbum-classic', 'sulek-volume',
      'knee-friendly-3', 'back-care-3', 'shoulder-safe-3', 'heart-healthy-3', 'asthma-friendly-3'];
    expect(Object.keys(TRAINING_SPLITS).sort()).toEqual([...catalog].sort());
    const plan = new CoachPlanner().build({ ...base, days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'], split: 'sulek-volume' }, []);
    expect(titles(plan)).toEqual(['Chest', 'Back', 'Shoulders', 'Arms', 'Legs']);
  });
});
