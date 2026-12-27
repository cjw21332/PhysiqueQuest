import { afterEach, describe, expect, it, vi } from 'vitest';
import { openAIResponse } from '../../common/openai.js';
import { findOnWeb, signedWebNutrition, verifiedWebNutrition } from './web-nutrition.js';

vi.mock('../../common/openai.js', () => ({ OPENAI_MODEL: 'test-model', openAIResponse: vi.fn() }));
const page = { name: 'Cooked beans', url: 'https://example.org/beans', grams: 100, kcal: 47, protein: 3, carbs: 8, fat: 0.2, fiber: null as number | null, whole_dish: true };
const nilaga = { ...page, name: 'Nilagang baboy', url: 'https://example.org/nilaga', grams: 350, kcal: 420, protein: 28, carbs: 14, fat: 28, fiber: 3.5 };
const ask = (names: string[], pages: object[], composite = false, citations = ['https://example.org/beans', 'https://www.example.org/nilaga/', 'https://other.org/nilaga']) => {
  vi.mocked(openAIResponse).mockResolvedValueOnce({ content: JSON.stringify({ pages }), usage: undefined, citations });
  return findOnWeb(names, undefined, composite);
};
afterEach(() => { vi.unstubAllEnvs(); vi.resetAllMocks(); });

describe('web nutrition', () => {
  it('turns values for a stated serving into 100 g, and searches every name', async () => {
    expect(await ask(['Boiled pork', 'Nilagang baboy', 'boiled  PORK'], [nilaga])).toEqual({ entry: { name: 'Nilagang baboy', url: nilaga.url, kcal: 120, protein: 8, carbs: 4, fat: 8, fiber: 1 }, other: undefined, agree: false });
    expect((vi.mocked(openAIResponse).mock.calls[0][0] as { content: string }[])[0].content).toContain('["Boiled pork","Nilagang baboy"]');
  });
  it('says whether two different sites agree, and never mixes them', async () => {
    const other = { ...nilaga, url: 'https://other.org/nilaga', grams: 100, kcal: 105, protein: 7, carbs: 4, fat: 6.5 };
    expect(await ask(['Nilagang baboy'], [nilaga, other])).toMatchObject({ entry: { kcal: 120 }, other: { kcal: 105 }, agree: true });
    expect(await ask(['Nilagang baboy'], [nilaga, { ...other, kcal: 60, protein: 4, carbs: 2, fat: 4 }])).toMatchObject({ entry: { kcal: 120 }, agree: false });
    expect((await ask(['Nilagang baboy'], [nilaga, nilaga]))?.other).toBeUndefined();
  });
  it('refuses the meat alone for a dish, numbers that do not add up, and a soup as dense as meat', async () => {
    // The live answer of 2026-12-27: fatty boiled pork for a bowl of nilaga.
    const meat = { ...page, name: 'Pork, boiled', kcal: 444, protein: 13, carbs: 0, fat: 43.6 };
    expect(await ask(['Boiled pork', 'Nilagang baboy'], [meat])).toBeUndefined();
    expect(await ask(['Pork estofado'], [{ ...meat, whole_dish: false }], true)).toBeUndefined();
    expect(await ask(['Pork estofado'], [{ ...meat, kcal: 200 }])).toBeUndefined();
    expect((await ask(['Boiled pork belly'], [{ ...meat, whole_dish: false }]))?.entry).toMatchObject({ kcal: 444, fiber: null });
  });
  it('needs a page the search really returned, a stated weight and possible values', async () => {
    for (const bad of [{ ...page, url: 'https://elsewhere.org/beans' }, { ...page, grams: undefined }, { ...page, fat: 500 }]) expect(await ask(['Beans'], [bad])).toBeUndefined();
    expect(await ask(['Beans'], [])).toBeUndefined();
    expect((await ask(['Beans'], [{ ...page, fat: 500 }, page]))?.entry.kcal).toBe(47);
  });
  it('reads numbers written as text, and names the field it could not use', async () => {
    expect((await ask(['Beans'], [{ ...page, grams: '100 g', kcal: '47 kcal', protein: '3', fiber: '2.5g' }]))?.entry).toMatchObject({ kcal: 47, protein: 3, fiber: 2.5 });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    for (const [bad, field] of [[{ grams: null }, 'grams'], [{ kcal: 'about 50' }, 'kcal'], [{ protein: '3-5 g' }, 'protein'], [{ protein: 60, carbs: 60 }, 'macros']] as const) {
      expect(await ask(['Beans'], [{ ...page, ...bad }])).toBeUndefined();
      expect(warn.mock.calls.map(call => String(call[0])).join()).toContain(`unreadable_page:${field}`);
    }
  });
  it('signs a food for one account and rejects tampering', () => {
    vi.stubEnv('JWT_SECRET', 'a long test signing secret');
    const { nutrition_ref: ref } = signedWebNutrition({ name: 'Beans', url: page.url, kcal: 47, protein: 3, carbs: 8, fat: 0.2 }, 'user-one')!;
    expect(verifiedWebNutrition(ref, 'user-one')).toMatchObject({ kcal_per_100g: 47, fat_g_per_100g: 0.2 });
    expect(verifiedWebNutrition(ref, 'user-two')).toBeUndefined();
    expect(verifiedWebNutrition(ref + 'x', 'user-one')).toBeUndefined();
  });
});
