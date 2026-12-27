import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FOODS } from './food-library.generated.js';
import { foodKey, isSpecificName, libraryFoodByName } from './food-library.js';
import { learnedFoods, WEB_FOODS_PER_DAY, type FoodDb } from './learned-foods.js';

// The Worker's in-memory database, loaded by path: it lies outside this package's TypeScript root.
const { memoryDb } = await import(/* @vite-ignore */ `/@fs/${fileURLToPath(new URL('../../../../workers/api/test/memory-db.ts', import.meta.url)).replaceAll('\\', '/')}`) as { memoryDb: () => { data: Record<string, any[]> } }; // eslint-disable-line @typescript-eslint/no-explicit-any
const web = (name: string, kcal = 150, url = 'https://a.org/x') => ({ entry: { name, url, kcal, protein: kcal / 10, carbs: 5, fat: 8, fiber: null }, agree: false });
let db: ReturnType<typeof memoryDb>, foods: ReturnType<typeof learnedFoods>;
beforeEach(() => { vi.stubEnv('JWT_SECRET', 'secret'); db = memoryDb(); foods = learnedFoods(db as unknown as FoodDb); });
const id = async (name: string) => (await foods.find([name]))?.fdcId;

describe('which food a name means', () => {
  it('is the same for every order, spelling and language of one name', () => {
    for (const [a, b] of [['Sinigang na baboy', 'pork sinigang'], ['Fried chicken wings', 'Chicken wing, fried'], ['Adobong manok', 'chicken adobo'], ['Estofadong Baboy', 'Pork estofado'], ['Skinless chicken', 'Chicken, no skin']]) expect(foodKey(a), a).toBe(foodKey(b));
  });
  it('is different for another cut, cooking, skin or meat', () => {
    const names = ['Chicken wing, fried', 'Chicken wing, adobo', 'Chicken thigh, fried', 'Chicken wing, fried, no skin', 'Pork sinigang', 'Shrimp sinigang', 'Boiled pork', 'Nilagang baboy'];
    expect(new Set(names.map(foodKey)).size).toBe(names.length);
  });
  it('never makes two library foods share a name', () => {
    const owner = new Map<string, number>();
    for (const food of FOODS) for (const name of [food.description, ...food.aliases]) { const key = foodKey(name); expect(owner.get(key) ?? food.fdcId, name).toBe(food.fdcId); owner.set(key, food.fdcId); }
  });
});

describe('learned foods', () => {
  it('keeps one record however often and however fast a food is saved', async () => {
    const all = await Promise.all(['Kare-kare', 'kare kare', 'KARE-KARE', 'Kare-Kare'].map((name, i) => foods.learn(name, web(name, 150 + i))));
    expect(new Set(all.map(food => food!.fdcId)).size).toBe(1);
    expect(db.data.learned_foods).toHaveLength(1);
    const first = JSON.stringify(await foods.record(all[0]!.fdcId));
    for (let i = 0; i < 100; i++) expect(JSON.stringify(await foods.find(['kare-kare']))).toBe(first);
  });
  it('uses our own record instead of learning a second one', async () => {
    expect((await foods.learn('Pork nilaga', web('Pork nilaga')))?.fdcId).toBe(libraryFoodByName('nilagang baboy')!.fdcId);
    expect((await foods.learn('nilagng babboy', web('Nilagang baboy')))?.kcal_per_100g).toBe(97);
    expect(db.data.learned_foods ?? []).toHaveLength(0);
  });
  it('refuses numbers far from every similar food', async () => {
    expect(await foods.learn('Chicken adobo flakes', web('Chicken adobo flakes', 900))).toBeUndefined();
  });
  it('finds every match while typing, in either language', async () => {
    await foods.learn('Estofadong baboy', web('Pork estofado')); await foods.learn('Beef pares', web('Beef pares'));
    expect((await foods.search('esto')).map(food => food.description)).toEqual(['Estofadong baboy']);
    expect((await foods.search('pork est')).length).toBe(1);
    expect(await foods.search('pork pares')).toEqual([]);
  });
  it('stops paid searches at the daily limit, per person', async () => {
    for (let i = 0; i < WEB_FOODS_PER_DAY; i++) expect(await foods.allowWeb('a')).toBe(true);
    expect(await foods.allowWeb('a')).toBe(false);
    expect(await foods.allowWeb('b')).toBe(true);
  });
});

describe('learning from people', () => {
  it('needs three different people for a new name, and stores none of them', async () => {
    const food = (await foods.learn('Kare-kare', web('Kare-kare')))!.fdcId;
    for (const user of ['u1', 'u1', 'u1', 'u2']) expect(await foods.vote(food, 'Oxtail peanut stew', user)).toBe(false);
    expect(await id('Oxtail peanut stew')).toBeUndefined();
    expect(await foods.vote(food, 'Peanut oxtail stew', 'u3')).toBe(true);
    expect(await id('oxtail peanut stew')).toBe(food);
    expect(JSON.stringify(db.data)).not.toMatch(/"u[123]"/);
  });
  it('never lets a general name mean one dish, or takes a name from another food', async () => {
    expect(isSpecificName('Boiled pork')).toBe(false);
    const nilaga = libraryFoodByName('nilagang baboy')!.fdcId;
    for (const user of ['u1', 'u2', 'u3', 'u4']) { expect(await foods.vote(nilaga, 'Boiled pork', user)).toBe(false); expect(await foods.vote(nilaga, 'Chicken tinola', user)).toBe(false); }
    expect(await id('Boiled pork')).toBeUndefined();
  });
});

describe('admin review', () => {
  const learn = async (name: string, kcal = 150, url?: string) => (await foods.learn(name, web(name, kcal, url)))!.fdcId;
  it('changes numbers only as a new version and keeps the old ones', async () => {
    const food = await learn('Kare-kare');
    await foods.report(food, 'u1');
    expect((await foods.review())[0]).toMatchObject({ id: food, reports: 1 });
    expect(await foods.decide(food, 'correct', { values: { kcal: 160, protein: 10, carbs: 8, fat: 10, fiber: 2 } })).toBe(true);
    expect(await foods.record(food)).toMatchObject({ kcal_per_100g: 160, fiber_g_per_100g: 2, dataType: 'Reviewed' });
    expect(db.data.learned_foods[0]).toMatchObject({ version: 2, history: [{ version: 1, kcal: 150 }] });
    expect((await foods.review())[0].reports).toBe(0);
  });
  it('merges a duplicate: both names and the old number lead to the one that stays', async () => {
    const keep = await learn('Beef pares'), extra = await learn('Pares mami');
    expect(await foods.decide(extra, 'merge', { into: keep })).toBe(true);
    expect(await id('pares mami')).toBe(keep);
    expect((await foods.record(extra))?.fdcId).toBe(keep);
    expect(await foods.decide(keep, 'merge', { into: extra })).toBe(false);
    expect((await foods.changes(null)).foods.map(food => food.id)).toEqual([keep]);
  });
  it('forgets a removed food, does not learn the same page again, but accepts a better one', async () => {
    const food = await learn('Kare-kare', 150, 'https://bad.org/x'), before = new Date(Date.now() - 1000);
    await foods.decide(food, 'remove');
    expect(await id('Kare-kare')).toBeUndefined();
    expect((await foods.changes(before)).gone).toEqual([food]);
    expect(await foods.learn('Kare-kare', web('Kare-kare', 150, 'https://bad.org/x'))).toBeUndefined();
    expect(await foods.learn('Kare-kare', web('Kare-kare', 170, 'https://good.org/x'))).toMatchObject({ fdcId: food, kcal_per_100g: 170 });
  });
});
