import { libraryFood, searchLibrary } from '../../backend/src/foodscan/services/food-library';
import type { FoodCandidate, FoodDetail } from './api';

/** The same food records the server uses, kept in the app: they appear while typing, and offline. */
export const phoneFoods = (query: string): FoodCandidate[] => searchLibrary(query).map(food => ({ fdc_id: food.fdcId, source: 'PhysiqueQuest', description: food.description, data_type: food.dataType }));

/** Foods on the phone first, then whatever the server adds. */
export const mergeFoods = (own: FoodCandidate[], found: FoodCandidate[], limit = 5) => [...own, ...found.filter(food => own.every(item => item.fdc_id !== food.fdc_id))].slice(0, limit);

export function phoneFoodDetail(fdcId: number): FoodDetail | undefined {
  const food = libraryFood(fdcId);
  return food && { request_id: 'phone', fdc_id: food.fdcId, source: 'PhysiqueQuest', description: food.description, data_type: food.dataType, serving_size_g: food.servingSizeG,
    per_100g: { kcal: food.kcal_per_100g, protein_g: food.protein_g_per_100g, carbs_g: food.carbs_g_per_100g, fat_g: food.fat_g_per_100g, fiber_g: food.fiber_g_per_100g } };
}
