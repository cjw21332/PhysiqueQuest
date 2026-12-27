import { FOODS } from './food-library.generated.ts';

/** One fixed record per food: its values per 100 g never change with the photo, the portion or the AI. */
export type LibraryFood = {
  /** A real USDA number for simple foods; 900000001 and up for our own recipes. */
  fdcId: number; description: string; dataType: string; source: string;
  kcal_per_100g: number; protein_g_per_100g: number; carbs_g_per_100g: number; fat_g_per_100g: number; fiber_g_per_100g: number | null;
  servingSizeG: number; serving: string; noSkin?: number; aliases: string[]; from: string[];
};
/** Words that do not change which food it is. */
const FILLER = /\b(?:cooked|filipino|homemade|style|a|of|the|piece|pieces|pcs|serving)\b/g;
const normalize = (value: string) => value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').replace(FILLER, ' ').trim().replace(/\s+/g, ' ');
/** The same word in two languages, or two spellings of "without". */
const SAME: Record<string, string> = { baboy: 'pork', manok: 'chicken', baka: 'beef', hipon: 'shrimp', prawn: 'shrimp', isda: 'fish', itlog: 'egg', kanin: 'rice', saging: 'banana', tokwa: 'tofu', prito: 'fried', inihaw: 'grilled', hamburger: 'burger', without: 'no', wala: 'no' };
const LINKS = new Set(['and', 'with', 'in', 'na', 'ng', 'sa', 'at', 'may', 'on', 'or']);
/** "Sinigang na baboy" and "Pork sinigang" give the same words; "Chicken wing, fried" and "Chicken wing adobo" do not. */
export const foodWords = (name: string): string[] => [...new Set(normalize(name.replace(/\b(skin|bone)less\b/gi, 'no $1')).split(' ').filter(word => word && !LINKS.has(word)).map(word => {
  const base = word.length >= 6 && /[ao]ng$/.test(word) ? word.slice(0, -2) : word.length > 3 && /[^s]s$/.test(word) ? word.replace(/ies$/, 'y').replace(/(o|sh|ch)es$/, '$1').replace(/s$/, '') : word;
  return SAME[base] ?? base;
}))].sort();
/** Which food a name means. Two foods never share one. */
export const foodKey = (name: string) => foodWords(name).join(' ');
/** Only ingredient and cooking words: too general to be another name for one particular dish. */
const GENERIC = new Set('pork chicken beef shrimp fish egg rice banana tofu vegetable meat noodle potato soup stew sauce broth dish food meal bowl plate fried grilled boiled braised roasted baked steamed stewed sauteed raw hot spicy sweet sour salad sandwich skin bone no wing thigh breast leg drumstick belly slice sliced ground mixed fresh white brown green red'.split(' '));
export const isSpecificName = (name: string) => { const words = foodWords(name); return words.length >= 2 && words.some(word => !GENERIC.has(word)); };
const byKey = new Map(FOODS.flatMap(food => [food.description, ...food.aliases].map(name => [foodKey(name), food] as const)));
export const libraryFoodByKey = (key: string) => byKey.get(key);
const byId = new Map(FOODS.map(food => [food.fdcId, food]));
const byName = new Map(FOODS.flatMap(food => [food.description, ...food.aliases].map(name => [normalize(name), food] as const)));

/** Given to the AI so it names foods the way the library does. */
export const LIBRARY_NAMES = FOODS.map(food => food.description);
export const libraryFood = (fdcId: number) => byId.get(fdcId);

/** Whole-name matches only: a near miss must go to USDA, not borrow another food's numbers. */
export function libraryFoodByName(name: string, localName = ''): LibraryFood | undefined {
  const exact = byName.get(normalize(name));
  if (exact) return exact;
  // "Kanin" beside "fried rice" must not turn it into plain rice, so a local name only identifies a dish.
  const local = localName ? byName.get(normalize(localName)) : undefined;
  return local?.dataType === 'Standard recipe' ? local : undefined;
}

/** Calories an answer has to change before it is worth a question. */
const WORTH_ASKING_KCAL = 20;
/** The usual serving of each scanned food, and at most one question for the whole meal: the one that matters most. */
export function mealGuides(items: { fdc_id?: number; est_weight_g: number }[], description = '') {
  const foods = items.map(item => (item.fdc_id === undefined ? undefined : libraryFood(item.fdc_id)));
  const servings = foods.map(food => (food ? { serving: food.serving, serving_g: food.servingSizeG } : null));
  if (/\b(?:skin|skinless|balat)\b/i.test(description)) return { servings };
  const best = foods.flatMap((food, item) => {
    const other = food?.noSkin === undefined ? undefined : libraryFood(food.noSkin);
    return food && other ? [{ item, other, kcal: (food.kcal_per_100g - other.kcal_per_100g) * items[item].est_weight_g / 100 }] : [];
  }).sort((a, b) => b.kcal - a.kcal)[0];
  if (!best || best.kcal < WORTH_ASKING_KCAL) return { servings };
  const { other } = best;
  return { servings, question: { item: best.item, text: 'Did you eat the skin?', if_no: { fdc_id: other.fdcId, description: other.description, nutrition_source: other.source,
    per_100g: { kcal: other.kcal_per_100g, protein_g: other.protein_g_per_100g, carbs_g: other.carbs_g_per_100g, fat_g: other.fat_g_per_100g, fiber_g: other.fiber_g_per_100g } } } };
}

/** Foods whose name contains every word typed so far, best first. */
export function searchLibrary(query: string, limit = 50): LibraryFood[] {
  const words = normalize(query).split(' ').filter(Boolean);
  if (!words.length) return [];
  const typed = words.join(' ');
  return FOODS.flatMap(food => {
    const names = [food.description, ...food.aliases].map(normalize).filter(name => words.every(word => name.split(' ').some(part => part.startsWith(word))));
    return names.length ? [{ food, rank: names.includes(typed) ? 0 : names.some(name => name.startsWith(typed)) ? 1 : 2 }] : [];
  }).sort((a, b) => a.rank - b.rank).slice(0, limit).map(item => item.food);
}
