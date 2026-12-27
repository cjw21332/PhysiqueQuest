import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { describe, expect, it, vi } from 'vitest';
import { ScannedMacrosDto } from '../../nutrition/dto/nutrition.dto.js';
import { researchedRecipeByName } from './researched-recipes.js';
import { FoodScanService } from '../foodscan.service.js';
import { prepareScanMeals } from '../../nutrition/scan-meals.js';
import { FOODS } from './food-library.generated.js';
import { libraryFood, libraryFoodByName, mealGuides, searchLibrary } from './food-library.js';
import { UsdaService } from './usda.service.js';

describe('food library', () => {
  it('has one record per food and no name pointing at two foods', () => {
    expect(new Set(FOODS.map(food => food.fdcId)).size).toBe(FOODS.length);
    const names = FOODS.flatMap(food => food.aliases);
    expect(new Set(names).size).toBe(names.length);
    for (const food of FOODS) for (const alias of food.aliases) expect(libraryFoodByName(alias), alias).toBe(food);
  });
  it('keeps white rice at its USDA values', () => {
    expect(libraryFoodByName('Cooked white rice')).toMatchObject({ kcal_per_100g: 130, protein_g_per_100g: 2.7, fiber_g_per_100g: 0.4 });
  });
  it('treats different cuts and preparations as different foods', () => {
    const kcal = (name: string) => libraryFoodByName(name)!.kcal_per_100g;
    expect(kcal('chicken wing adobo')).toBeGreaterThan(kcal('chicken thigh adobo'));
    expect(kcal('chicken thigh adobo')).toBeGreaterThan(kcal('chicken drumstick adobo'));
    expect(kcal('sinangag')).toBeGreaterThan(kcal('kanin'));
  });
  it('knows nilagang baboy as a soup, and keeps plain boiled pork apart from it', () => {
    const nilaga = libraryFoodByName('Boiled pork', 'Nilagang baboy')!;
    expect(nilaga.description).toBe('Nilagang baboy');
    expect(nilaga.kcal_per_100g).toBeLessThan(120);
    expect(libraryFoodByName('Boiled pork')).toBeUndefined();
  });
  it('never borrows numbers for a near miss', () => {
    for (const name of ['adobo', 'sinigang', 'rice cake', 'fried rice with shrimp', 'egg']) expect(libraryFoodByName(name), name).toBeUndefined();
    expect(libraryFoodByName('fried rice', 'kanin')).toBeUndefined();
    expect(libraryFoodByName('chicken in soy and vinegar', 'Adobong manok')?.description).toBe('Chicken adobo');
  });
  it('finds foods while they are being typed', () => {
    expect(searchLibrary('adobo').map(food => food.description)).toContain('Pork adobo');
    expect(searchLibrary('tino')[0].description).toBe('Chicken tinola');
    expect(searchLibrary('zzz')).toEqual([]);
  });
});

describe('meal guides', () => {
  const id = (name: string) => libraryFoodByName(name)!.fdcId;
  const meal = [{ fdc_id: id('white rice'), est_weight_g: 160 }, { fdc_id: id('chicken adobo thigh'), est_weight_g: 200 }, { fdc_id: id('chicken wing adobo'), est_weight_g: 50 }, { est_weight_g: 40 }];
  it('knows the usual serving of each food', () => {
    expect(mealGuides(meal).servings).toEqual([{ serving: '1 cup', serving_g: 158 }, { serving: '1 thigh with sauce', serving_g: 100 }, { serving: '1 wing with sauce', serving_g: 50 }, null]);
  });
  it('asks only the question that changes the calories most', () => {
    expect(mealGuides(meal).question).toMatchObject({ item: 1, if_no: { description: 'Chicken adobo, thigh, no skin' } });
  });
  it('asks nothing when the answer is known or hardly matters', () => {
    expect(mealGuides(meal, 'adobo without skin').question).toBeUndefined();
    expect(mealGuides([meal[0]]).question).toBeUndefined();
    expect(mealGuides([{ ...meal[2], est_weight_g: 10 }]).question).toBeUndefined();
  });
  it('makes every skinless food lighter than the same food with skin', () => {
    for (const food of FOODS) if (food.noSkin) expect(libraryFood(food.noSkin)!.kcal_per_100g, food.description).toBeLessThan(food.kcal_per_100g);
  });
});

describe('names first', () => {
  const found = { fdcId: 5, description: 'dragon fruit', dataType: 'SR', kcal_per_100g: 60, protein_g_per_100g: 1, carbs_g_per_100g: 13, fat_g_per_100g: 0 };
  const setup = () => {
    vi.stubEnv('JWT_SECRET', 'test-secret');
    const lookupFood = vi.fn(async () => found), detected = [{ food_name: 'White rice, cooked', est_weight_g: 100, confidence: .9 }, { food_name: 'dragon fruit', est_weight_g: 200, confidence: .9 }];
    const service = new FoodScanService({ value: {} } as never, { normalizeImagePayload: () => ({ base64: 'aGk=', mimeType: 'image/png' }) } as never, { detectFoods: async () => detected } as never, { lookupFood } as never);
    return { service, lookupFood };
  };
  it('returns names without waiting for the online lookup, then fills in the rest', async () => {
    const { service, lookupFood } = setup();
    const first = await service.analyze({ image: 'aGk=' }, 'r', undefined, 'u', true);
    expect(lookupFood).not.toHaveBeenCalled();
    expect(first).toMatchObject({ pending: [1], items: [{ found: true, kcal: 130 }, { food_name: 'dragon fruit', found: false }] });
    const body = { items: [{ evidence_ref: first.items[1].evidence_ref }] }, scanId = service.scanIdOf(body, 'u')!;
    expect(await service.scanNutrition(body, 'r2', scanId, undefined, 'u')).toMatchObject({ matches: [{ fdc_id: 5, kcal: 120 }] });
    expect(service.scanIdOf(body, 'someone-else')).toBeNull();
    await expect(service.scanNutrition(body, 'r2', 'another-scan', undefined, 'u')).rejects.toThrow('evidence');
  });
  it('answers in one go for older apps', async () => {
    const { service } = setup();
    const all = await service.analyze({ image: 'aGk=' }, 'r', undefined, 'u');
    expect(all.pending).toBeUndefined();
    expect(all.items.map(item => item.kcal)).toEqual([130, 120]);
  });
});

describe('one record everywhere', () => {
  const usda = new UsdaService({ value: { usda: {} } } as never, {} as never);
  const adobo = libraryFoodByName('chicken adobo')!;
  it('lets the save step accept fiber', () => {
    const per100 = plainToInstance(ScannedMacrosDto, { kcal: 130, protein_g: 2.7, carbs_g: 28.2, fat_g: 0.3, fiber_g: 0.4 });
    expect(validateSync(per100, { whitelist: true, forbidNonWhitelisted: true })).toEqual([]);
  });
  it('gives pork sinigang the same numbers in Add food and in a scan', () => {
    const scan = researchedRecipeByName('pork sinigang')!, own = libraryFoodByName('sinigang na baboy')!;
    expect(own.kcal_per_100g).toBeCloseTo(scan.kcal_per_100g, 0);
    expect(own.fat_g_per_100g).toBeCloseTo(scan.fat_g_per_100g, 0);
  });
  it('serves library foods without going online', async () => {
    expect(await usda.getNutrients(adobo.fdcId)).toBe(libraryFood(adobo.fdcId));
  });
  it('still shows library results when the online search is down', async () => {
    const service = new FoodScanService({} as never, {} as never, {} as never, { searchCandidates: vi.fn(async () => { throw new Error('down'); }) } as never);
    expect((await service.searchFoods('tinola', 'r')).candidates[0]).toMatchObject({ source: 'PhysiqueQuest', description: 'Chicken tinola' });
    await expect(service.searchFoods('zzz', 'r')).rejects.toThrow('down');
  });
  it('gives the same numbers for the same grams on every save, with fiber and an honest source', async () => {
    const rice = libraryFoodByName('white rice')!;
    const save = (grams: number) => prepareScanMeals('u', { meal: 'Lunch', items: [{ food_name: 'White rice', est_weight_g: grams, found: true, fdc_id: rice.fdcId }] } as never, usda).then(result => result.meals[0]);
    const first = await save(160);
    expect(first).toMatchObject({ calories: 208, fiber: 0.6 });
    expect((await save(160)).nutritionPer100g).toEqual(first.nutritionPer100g);
    expect((await save(320)).calories).toBe(416);
    const dish = await prepareScanMeals('u', { meal: 'Lunch', items: [{ food_name: 'Chicken adobo', est_weight_g: 100, found: true, fdc_id: adobo.fdcId }] } as never, usda);
    expect(dish.meals[0].nutritionProvider).toMatch(/standard recipe/);
  });
});
