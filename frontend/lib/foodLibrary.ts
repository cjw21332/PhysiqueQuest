import { foodKey, foodWords, libraryFood, searchLibrary } from '../../backend/src/foodscan/services/food-library';
import type { FoodCandidate, FoodDetail } from './api';

type PhoneFood = { id: number; name: string; words: string[]; label: string; per_100g: FoodDetail['per_100g'] };
export type LearnedChanges = { at: string; gone: number[]; foods: PhoneFood[] };

const KEY = 'physiquequest-learned-foods', REFRESH_MS = 60 * 60 * 1000;
// shortcut: the 1,000 newest learned foods, about 250 kB; move to IndexedDB when people need more offline.
const KEEP = 1000;
let copy: { at: string; foods: PhoneFood[] } | undefined;
function learned() {
  if (copy) return copy;
  try { const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null'); if (typeof saved?.at === 'string' && Array.isArray(saved.foods)) copy = saved; } catch { /* Read again from the server. */ }
  return copy ??= { at: '', foods: [] };
}
export function applyLearned({ at, gone, foods }: LearnedChanges) {
  const replaced = new Set([...gone, ...foods.map(food => food.id)]);
  copy = { at, foods: [...foods, ...learned().foods.filter(food => !replaced.has(food.id))].slice(0, KEEP) };
  try { localStorage.setItem(KEY, JSON.stringify(copy)); } catch { /* Storage full: this copy lasts until the app closes. */ }
}
let refreshing: Promise<void> | undefined;
/** Brings the phone's copy of learned foods up to date, at most once an hour and only what changed. */
export function refreshLearned(load: (since?: string) => Promise<LearnedChanges>) {
  const { at } = learned();
  if (at && Date.now() - Date.parse(at) < REFRESH_MS) return Promise.resolve();
  return refreshing ??= load(at || undefined).then(applyLearned).catch(() => { /* Offline or an older server: the copy stays as it is. */ }).finally(() => { refreshing = undefined; });
}

const searchPhone = (query: string) => {
  const typed = query.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().split(/[^a-z0-9]+/).map(word => ({ word, same: foodWords(word)[0] })).filter(item => item.same);
  return typed.length ? learned().foods.filter(food => typed.every(({ word, same }) => food.words.some(own => own.startsWith(word) || own === same))).sort((a, b) => a.name.length - b.name.length || a.name.localeCompare(b.name)) : [];
};

/** The same food records the server uses, kept in the app: they appear while typing, and offline. */
export const phoneFoods = (query: string): FoodCandidate[] => [...searchLibrary(query).map(food => ({ fdc_id: food.fdcId, source: 'PhysiqueQuest', description: food.description, data_type: food.dataType })),
  ...searchPhone(query).map(food => ({ fdc_id: food.id, source: 'PhysiqueQuest', description: food.name, data_type: food.label }))];

/** Foods already shown first, then whatever the server adds. */
export const mergeFoods = (shown: FoodCandidate[], found: FoodCandidate[]) => [...shown, ...found.filter(food => shown.every(item => item.fdc_id !== food.fdc_id))];
/** Whether one of our own foods already is what was typed, so a paid web search is not needed. */
export const hasExact = (query: string, foods: FoodCandidate[]) => foods.some(food => food.source === 'PhysiqueQuest' && foodKey(food.description) === foodKey(query));
/** Our own and learned foods can be reported; USDA's cannot be changed by us. */
export const isOurFood = (fdcId?: number) => fdcId !== undefined && (fdcId > 900_000_000 || libraryFood(fdcId) !== undefined);

export function phoneFoodDetail(fdcId: number): FoodDetail | undefined {
  const food = libraryFood(fdcId);
  if (food) return { request_id: 'phone', fdc_id: food.fdcId, source: 'PhysiqueQuest', description: food.description, data_type: food.dataType, serving_size_g: food.servingSizeG,
    per_100g: { kcal: food.kcal_per_100g, protein_g: food.protein_g_per_100g, carbs_g: food.carbs_g_per_100g, fat_g: food.fat_g_per_100g, fiber_g: food.fiber_g_per_100g } };
  const known = learned().foods.find(item => item.id === fdcId);
  return known && { request_id: 'phone', fdc_id: known.id, source: 'PhysiqueQuest', description: known.name, data_type: known.label, per_100g: known.per_100g };
}
