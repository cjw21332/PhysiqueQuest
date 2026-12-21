import { afterEach, describe, expect, it, vi } from 'vitest';
import { openAIResponse } from '../../common/openai.js';
import { labelEnergyConsistent, labelItemFromReading, readNutritionLabel } from './nutrition-label.js';
import { verifiedWebNutrition } from './web-nutrition.js';

vi.mock('../../common/openai.js', () => ({ OPENAI_MODEL: 'test-model', openAIResponse: vi.fn(), OpenAIRequestError: class extends Error { status = 0; } }));
const reading = { readable: true, product_name: 'Oat crackers', serving_size_g: 30, kcal: 120, protein_g: 3, carbs_g: 20, fat_g: 3.5, confidence: 0.9 };

describe('nutrition label reading', () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.resetAllMocks(); });
  it('turns one printed serving into a signed per-100 g record bound to the user', () => {
    vi.stubEnv('JWT_SECRET', 'a long test signing secret');
    const item = labelItemFromReading(reading, 'user-one')!;
    expect(item).toMatchObject({ food_name: 'Oat crackers', est_weight_g: 30, found: true, kcal: 120, protein_g: 3, carbs_g: 20, fat_g: 3.5, nutrition_source: 'Nutrition Facts label (read by AI)' });
    expect(item.per_100g).toEqual({ kcal: 400, protein_g: 10, carbs_g: 66.7, fat_g: 11.7 });
    expect(verifiedWebNutrition(item.nutrition_ref, 'user-one')?.kcal_per_100g).toBe(400);
    expect(verifiedWebNutrition(item.nutrition_ref, 'user-two')).toBeUndefined();
  });
  it('refuses labels without grams, with missing values, or with impossible values', () => {
    vi.stubEnv('JWT_SECRET', 'a long test signing secret');
    expect(labelItemFromReading({ ...reading, serving_size_g: null }, 'user-one')).toBeNull();
    expect(labelItemFromReading({ ...reading, fat_g: null }, 'user-one')).toBeNull();
    expect(labelItemFromReading({ ...reading, readable: false }, 'user-one')).toBeNull();
    expect(labelItemFromReading({ ...reading, kcal: 900 }, 'user-one')).toBeNull(); // 3000 kcal per 100 g
  });
  it('refuses low-confidence readings and calories that contradict the macros', () => {
    expect(labelItemFromReading({ ...reading, confidence: 0.2 }, 'user-one')).toBeNull();
    expect(labelEnergyConsistent(250, 10, 30, 10)).toBe(true); // 250 vs 250
    expect(labelEnergyConsistent(110, 3, 24, 0.5)).toBe(true); // fibre-style gap
    expect(labelEnergyConsistent(25, 10, 30, 10)).toBe(false); // dropped digit
    expect(labelEnergyConsistent(950, 10, 30, 10)).toBe(false);
  });
  it('parses the model transcription and reports an unreadable label as a clear request error', async () => {
    vi.mocked(openAIResponse).mockResolvedValueOnce({ content: JSON.stringify(reading), usage: undefined });
    await expect(readNutritionLabel('aGk=', 'image/jpeg')).resolves.toEqual(reading);
    vi.mocked(openAIResponse).mockResolvedValueOnce({ content: '{"readable":"maybe"}', usage: undefined });
    await expect(readNutritionLabel('aGk=', 'image/jpeg')).rejects.toThrow('Could not read a Nutrition Facts panel');
  });
});
