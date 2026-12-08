import { describe, expect, it } from 'vitest';
import { formulaRecommendation, planGoalFromProfile } from './dietary-formula.js';

describe('dietary formula fallback', () => {
  it('computes Mifflin-St Jeor maintenance with the activity multiplier', () => {
    // (700 + 1062.5 - 150 + 5) * 1.55 = 2507.1 → 2510
    expect(formulaRecommendation({ age: '30', height: '170', heightUnit: 'cm', weight: '70', weightUnit: 'kg', gender: 'Male', activity: 'Moderate', goal: 'General fitness' }))
      .toEqual({ goal: 'Maintenance', calories: 2510, protein: 30, carbs: 45, fat: 25, source: 'formula' });
  });
  it('converts imperial units and applies the weight-loss deficit', () => {
    const plan = formulaRecommendation({ age: 40, height: 5, heightInches: 6, heightUnit: 'ft & in.', weight: 180, weightUnit: 'lbs', gender: 'Female', activity: 'Light', goal: 'Weight loss' });
    // 10*81.65 + 6.25*167.64 - 200 - 161 = 1502.2; *1.375 = 2065.5; -450 = 1615.5 → 1620
    expect(plan).toMatchObject({ goal: 'Weight Loss', calories: 1620 });
    expect(plan!.protein + plan!.carbs + plan!.fat).toBe(100);
  });
  it('clamps to the allowed range and rejects incomplete or minor profiles', () => {
    expect(formulaRecommendation({ age: 80, height: 140, weight: 35, gender: 'Female', activity: 'Sedentary', goal: 'lose fat' })!.calories).toBe(1200);
    expect(formulaRecommendation({ age: 16, height: 170, weight: 70 })).toBeNull();
    expect(formulaRecommendation({ age: 30, height: 0, weight: 70 })).toBeNull();
  });
  it('maps free-text profile goals to plan goals', () => {
    expect(planGoalFromProfile('Build muscle')).toBe('Hypertrophy');
    expect(planGoalFromProfile('Gain weight')).toBe('Clean Bulk');
    expect(planGoalFromProfile(undefined)).toBe('Maintenance');
  });
});
