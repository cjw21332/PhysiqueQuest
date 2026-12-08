import { describe, expect, it } from 'vitest';
import { CoachPlanner, type LibraryExercise } from './coach-planner.js';
import { EQUIPMENT } from '../exercises/exercisedb.service.js';

const row = (name: string, equipment: string): LibraryExercise => ({ id: name, name, group: 'Back', targetMuscle: 'lats', equipment, pose: '', instructions: [] });
const library = [row('Smith Machine Squat', 'Smith machine'), row('EZ Bar Curl', 'EZ bar'), row('Pull-up', 'Bodyweight'), row('Push-up', 'Bodyweight'), row('Barbell Row', 'Barbell')];
const pick = (equipment: string[]) => ((new CoachPlanner() as unknown as { filterByEquipment(l: LibraryExercise[], e: string[]): LibraryExercise[] }).filterByEquipment(library, equipment)).map(item => item.name);

describe('equipment matching (Bitalyze set)', () => {
  it('matches Smith machine and EZ bar as their own equipment', () => {
    expect(pick(['Smith machine'])).toEqual(['Smith Machine Squat', 'Push-up']);
    expect(pick(['EZ bar'])).toEqual(['EZ Bar Curl', 'Push-up']);
  });
  it('keeps hanging moves for people with a pull-up bar only', () => {
    expect(pick(['Bodyweight only'])).toEqual(['Push-up']);
    expect(pick(['Bodyweight only', 'Pull-up bar'])).toEqual(['Pull-up', 'Push-up']);
  });
  it('Full gym keeps everything', () => {
    expect(pick(['Full gym'])).toHaveLength(library.length);
  });
  it('maps catalog raw names so smith machine and EZ bar are no longer folded into Machine and Barbell', () => {
    expect(EQUIPMENT.Machine).not.toContain('smith machine');
    expect(EQUIPMENT.Barbell).not.toContain('EZ bar');
    expect(EQUIPMENT['Smith machine']).toEqual(['smith machine']);
  });
});
