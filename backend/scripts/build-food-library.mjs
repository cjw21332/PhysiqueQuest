// Builds backend/src/foodscan/services/food-library.generated.ts: one fixed per-100 g record per food.
// Simple foods are USDA SR Legacy records. Dishes are standard recipes: cooked, edible grams of each part (bones left out,
// broth counted as water), added up from USDA values. Change a recipe here, never in the generated file.
//   node backend/scripts/build-food-library.mjs            rebuild from the saved USDA values
//   node backend/scripts/build-food-library.mjs usda.json  refresh the saved values first ({ description: { id, kcal, p, c, f, fib } })
import { readFileSync, writeFileSync } from 'node:fs';

const saved = new URL('food-library-usda.json', import.meta.url), target = new URL('../src/foodscan/services/food-library.generated.ts', import.meta.url);
const all = JSON.parse(readFileSync(process.argv[2] ?? saved, 'utf8'));
const used = {};
const pick = pattern => {
  const name = Object.keys(all).filter(key => pattern.test(key)).sort((a, b) => a.length - b.length)[0];
  if (!name) throw Error(`No USDA record for ${pattern}`);
  used[name] = all[name];
  return { name, ...all[name] };
};
const bare = part => pick(new RegExp(`^Chicken, broilers or fryers, ${part}, meat only, cooked, stewed$`));
const chicken = part => pick(new RegExp(`^Chicken, broilers or fryers, ${part}, meat and skin, cooked, stewed$`));
const I = {
  rice: pick(/^Rice, white, long-grain, regular, unenriched, cooked without salt$/), brown: pick(/^Rice, brown, medium-grain, cooked/),
  thigh: chicken('thigh'), drum: chicken('drumstick'), wing: chicken('wing'), chicken: pick(/^Chicken, broilers or fryers, meat and skin, cooked, stewed$/),
  roastChicken: pick(/^Chicken, broilers or fryers, leg, meat and skin, cooked, roasted$/), friedChicken: pick(/^Chicken, broilers or fryers, meat and skin, cooked, fried, flour$/), breast: pick(/^Chicken, broilers or fryers, breast, meat only, cooked, roasted$/),
  pork: pick(/^Pork, fresh, shoulder, whole, separable lean and fat, cooked, roasted$/), loin: pick(/^Pork, fresh, loin, whole, separable lean and fat, cooked, broiled$/), 
  // USDA has only raw belly, which loses much of its fat in the pan. Roasted spareribs are its closest cooked cut.
  belly: pick(/^Pork, fresh, spareribs, separable lean and fat, cooked, roasted$/), groundPork: pick(/^Pork, fresh, ground, cooked$/), rawPork: pick(/^Pork, fresh, shoulder, whole, separable lean and fat, raw$/),
  beef: pick(/^Beef, chuck, arm pot roast, separable lean and fat, trimmed to 0" fat, all grades, cooked, braised$/), flank: pick(/^Beef, flank, steak, separable lean and fat, trimmed to 0" fat, choice, cooked, broiled$/),
  tilapia: pick(/^Fish, tilapia, cooked, dry heat$/), bangus: pick(/^Fish, milkfish, cooked, dry heat$/), tuna: pick(/^Fish, tuna, light, canned in water, without salt, drained solids$/), sardines: pick(/^Fish, sardine, Pacific, canned in tomato sauce/), shrimp: pick(/^Crustaceans, shrimp, cooked$/),
  boiledEgg: pick(/^Egg, whole, cooked, hard-boiled$/), friedEgg: pick(/^Egg, whole, cooked, fried$/), scrambled: pick(/^Egg, whole, cooked, scrambled$/), rawEgg: pick(/^Egg, whole, raw, fresh$/),
  pasta: pick(/^Pasta, cooked, unenriched, without added salt$/), eggNoodle: pick(/^Noodles, egg, unenriched, cooked, without added salt$/), riceNoodle: pick(/^Rice noodles, cooked$/), flour: pick(/^Noodles, egg, dry, unenriched$/),
  oil: pick(/^Oil, soybean, salad or cooking$/), soy: pick(/^Soy sauce made from soy/), vinegar: pick(/^Vinegar, (distilled|cider)$/), sugar: pick(/^Sugars, granulated$/), patis: pick(/^(Sauce, fish|Fish sauce)/), tomatoSauce: pick(/^Tomato (products, canned, )?sauce|^Tomato products, canned, sauce$/),
  tomato: pick(/^Tomatoes, red, ripe, (raw|cooked)/), onion: pick(/^Onions, cooked, boiled, drained, without salt$/), garlic: pick(/^Garlic, raw$/), potato: pick(/^Potatoes, boiled, cooked without skin, flesh, without salt$/), carrot: pick(/^Carrots, cooked, boiled, drained, without salt$/), cabbage: pick(/^Cabbage, cooked, boiled, drained, without salt$/),
  radish: pick(/^Radishes, oriental, cooked, boiled, drained, without salt$/), beans: pick(/^Beans, snap, green, cooked, boiled, drained, without salt$/), eggplant: pick(/^Eggplant, cooked, boiled, drained, without salt$/), squash: pick(/^Squash, winter, .*cooked, baked, without salt$/), ampalaya: pick(/^Balsam-pear \(bitter gourd\), pods, cooked, boiled, drained, without salt$/), okra: pick(/^Okra, cooked, boiled, drained, without salt$/),
  papaya: pick(/^Papayas, raw$/), tamarind: pick(/^Tamarinds, raw$/), malunggay: pick(/^Drumstick leaves, cooked, boiled, drained, without salt$/), mung: pick(/^Mung beans, mature seeds, cooked, boiled, without salt$/), taro: pick(/^Taro leaves, cooked, steamed, without salt$/), coconut: pick(/^Nuts, coconut milk, raw/),
  tofu: pick(/^Tofu, .*(firm|regular)/), banana: pick(/^Bananas, raw$/), whey: pick(/^Beverages, Whey protein powder isolate$/), hotdog: pick(/^Frankfurter, meat, heated$/), roll: pick(/^Bread, white, commercially prepared \(includes soft bread crumbs\)$/),
  bareThigh: bare('thigh'), bareDrum: bare('drumstick'), bareWing: bare('wing'), bareChicken: pick(/^Chicken, broilers or fryers, meat only, cooked, stewed$/), bareRoast: pick(/^Chicken, broilers or fryers, leg, meat only, cooked, roasted$/),
  water: { name: 'Water', kcal: 0, p: 0, c: 0, f: 0, fib: 0 },
};
const soup = { water: 120 };
// Add new foods at the end: saved meals remember a recipe by its number, which follows this order.
/** [name, serving grams, serving words, aliases, ingredient | recipe]. Aliases are whole names, never single generic words such as "adobo". */
const FOODS = [
  ['White rice, cooked', 158, '1 cup', 'white rice|rice|steamed rice|steamed white rice|plain rice|kanin|jasmine rice', 'rice'],
  ['Brown rice, cooked', 195, '1 cup', 'brown rice', 'brown'],
  ['Garlic fried rice (sinangag)', 158, '1 cup', 'sinangag|garlic fried rice|garlic rice|fried garlic rice', { rice: 150, oil: 6, garlic: 5 }],
  ['Lugaw (plain rice porridge)', 250, '1 bowl', 'lugaw|rice porridge|congee', { rice: 60, water: 190 }],
  ['Arroz caldo', 300, '1 bowl', 'arroz caldo|chicken rice porridge', { rice: 80, chicken: 40, oil: 4, garlic: 3, onion: 8, patis: 4, water: 165 }],
  ['Pancit canton', 200, '1 plate', 'pancit canton', { eggNoodle: 130, chicken: 20, cabbage: 20, carrot: 12, soy: 8, oil: 8 }],
  ['Pancit bihon', 200, '1 plate', 'pancit bihon|bihon', { riceNoodle: 135, chicken: 20, cabbage: 20, carrot: 12, soy: 8, oil: 7 }],
  ['Filipino spaghetti', 250, '1 plate', 'filipino spaghetti|sweet style spaghetti', { pasta: 150, tomatoSauce: 55, groundPork: 20, hotdog: 15, sugar: 8, oil: 4 }],
  ['Chicken adobo', 130, '1 serving with sauce', 'chicken adobo|adobong manok', { chicken: 100, soy: 8, vinegar: 8, oil: 3, garlic: 2, water: 12 }],
  ['Chicken adobo, thigh', 100, '1 thigh with sauce', 'chicken adobo thigh|chicken thigh adobo|adobong manok thigh', { thigh: 100, soy: 8, vinegar: 8, oil: 3, garlic: 2, water: 12 }],
  ['Chicken adobo, drumstick', 80, '1 drumstick with sauce', 'chicken adobo drumstick|chicken drumstick adobo|chicken leg adobo', { drum: 100, soy: 8, vinegar: 8, oil: 3, garlic: 2, water: 12 }],
  ['Chicken adobo, wing', 50, '1 wing with sauce', 'chicken adobo wing|chicken wing adobo|chicken wings adobo', { wing: 100, soy: 8, vinegar: 8, oil: 3, garlic: 2, water: 12 }],
  ['Chicken tinola', 300, '1 bowl', 'chicken tinola|tinola|tinolang manok', { chicken: 90, papaya: 50, malunggay: 10, oil: 3, onion: 8, patis: 4, ...soup }],
  ['Sinampalukang manok', 300, '1 bowl', 'sinampalukang manok|sinampalukan na manok|chicken tamarind soup', { chicken: 90, tamarind: 8, beans: 20, radish: 20, tomato: 15, onion: 8, patis: 4, ...soup }],
  ['Fried chicken, with skin', 100, '1 piece', 'fried chicken|pritong manok', 'friedChicken'],
  ['Chicken inasal', 130, '1 leg quarter', 'chicken inasal|inasal na manok|inasal', { roastChicken: 100, oil: 4, vinegar: 4, garlic: 1, sugar: 1 }],
  ['Chicken afritada', 200, '1 cup', 'chicken afritada|afritadang manok', { chicken: 90, potato: 35, carrot: 20, tomatoSauce: 40, oil: 4, onion: 8 }],
  ['Chicken breast, grilled, no skin', 120, '1 breast half', 'grilled chicken breast|chicken breast|skinless chicken breast', 'breast'],
  ['Pork adobo', 130, '1 serving with sauce', 'pork adobo|adobong baboy', { pork: 100, soy: 8, vinegar: 8, oil: 3, garlic: 2, water: 12 }],
  ['Pork sinigang (sinigang na baboy)', 273, '1 bowl', 'pork sinigang|sinigang na baboy|pork sour soup', { given: { source: 'Philippine food-service recipe estimate (BJMP)', kcal: 1132 / 13.636, p: 50.4 / 13.636, c: 23.1 / 13.636, f: 93 / 13.636, fib: null } }],
  ['Lechon kawali', 100, '1 serving', 'lechon kawali|crispy pork belly', { belly: 100, oil: 4 }],
  ['Pork sisig', 130, '1 serving', 'pork sisig|sisig', { pork: 85, belly: 20, onion: 15, oil: 4, soy: 3 }],
  ['Pork menudo', 200, '1 cup', 'pork menudo|menudo|filipino pork menudo', { pork: 80, potato: 40, carrot: 20, tomatoSauce: 40, hotdog: 10, oil: 4, onion: 8 }],
  ['Pork giniling', 180, '1 cup', 'pork giniling|giniling|giniling na baboy', { groundPork: 85, potato: 35, carrot: 20, tomatoSauce: 30, oil: 4, onion: 8 }],
  ['Grilled liempo', 100, '1 serving', 'grilled liempo|inihaw na liempo|liempo|grilled pork belly', { belly: 100, soy: 4, sugar: 1 }],
  ['Pork tocino', 100, '1 serving', 'pork tocino|tocino', { pork: 85, sugar: 10, oil: 5 }],
  ['Pork longganisa', 50, '1 piece', 'pork longganisa|longganisa', { groundPork: 85, sugar: 8, oil: 4, garlic: 3 }],
  ['Bulalo', 350, '1 bowl', 'bulalo|beef shank soup', { beef: 90, cabbage: 30, potato: 20, onion: 8, patis: 4, water: 160 }],
  ['Nilagang baka', 300, '1 bowl', 'nilagang baka|beef nilaga', { beef: 80, cabbage: 30, potato: 40, beans: 10, onion: 8, patis: 4, ...soup }],
  ['Beef kaldereta', 200, '1 cup', 'beef kaldereta|kaldereta|kalderetang baka', { beef: 65, potato: 40, carrot: 25, tomatoSauce: 50, oil: 4, onion: 10, water: 25 }],
  ['Beef tapa', 90, '1 serving', 'beef tapa|tapa', { flank: 90, oil: 6, soy: 5, sugar: 3 }],
  ['Bistek Tagalog', 150, '1 serving', 'bistek tagalog|bistek|filipino beef steak', { flank: 90, onion: 30, soy: 10, oil: 5, water: 10 }],
  ['Fried tilapia', 100, '1 fish, edible part', 'fried tilapia|pritong tilapia', { tilapia: 95, oil: 7 }],
  ['Fried bangus', 100, '1 serving', 'fried bangus|pritong bangus|fried milkfish', { bangus: 95, oil: 6 }],
  ['Sinigang na hipon', 300, '1 bowl', 'sinigang na hipon|shrimp sinigang', { shrimp: 80, tamarind: 8, beans: 20, radish: 25, tomato: 15, onion: 8, patis: 4, water: 130 }],
  ['Tuna, canned in water, drained', 85, '1 small can', 'canned tuna|tuna in water', 'tuna'],
  ['Sardines in tomato sauce', 100, '1 serving', 'sardines in tomato sauce|canned sardines|sardinas', 'sardines'],
  ['Pinakbet', 150, '1 cup', 'pinakbet|pakbet', { squash: 40, eggplant: 30, okra: 20, ampalaya: 20, beans: 20, pork: 12, tomato: 10, oil: 4, patis: 4 }],
  ['Chopsuey', 160, '1 cup', 'chopsuey|chop suey', { cabbage: 55, carrot: 25, beans: 25, chicken: 20, shrimp: 8, oil: 5, soy: 5, water: 15 }],
  ['Ginisang monggo', 240, '1 cup', 'ginisang monggo|ginisang munggo|monggo|munggo|mung bean stew', { mung: 130, pork: 15, malunggay: 10, tomato: 10, onion: 8, oil: 4, patis: 3, water: 60 }],
  ['Laing', 150, '1 cup', 'laing', { taro: 80, coconut: 55, pork: 10, garlic: 2 }],
  ['Tortang talong', 120, '1 piece', 'tortang talong|eggplant omelette|eggplant omelet', { eggplant: 75, rawEgg: 40, oil: 7 }],
  ['Boiled egg', 50, '1 large egg', 'boiled egg|hard boiled egg|hard boiled eggs|boiled eggs|nilagang itlog', 'boiledEgg'],
  ['Fried egg', 46, '1 large egg', 'fried egg|fried eggs|pritong itlog|sunny side up egg', 'friedEgg'],
  ['Scrambled egg', 61, '1 large egg', 'scrambled egg|scrambled eggs', 'scrambled'],
  ['Hotdog', 45, '1 piece', 'hotdog|hot dog|hotdogs', 'hotdog'],
  ['Lumpiang shanghai', 20, '1 piece', 'lumpiang shanghai|lumpia shanghai', { groundPork: 45, flour: 14, carrot: 16, onion: 12, oil: 7, water: 8 }],
  ['Pandesal', 30, '1 piece', 'pandesal|pan de sal', { roll: 100, sugar: 5, oil: 3 }],
  ['Banana', 118, '1 medium', 'banana|saging', 'banana'],
  ['Tofu', 100, '1 serving', 'tofu|tokwa', 'tofu'],
  ['Whey protein powder', 30, '1 scoop', 'whey protein|whey protein powder|protein powder', 'whey'],
  ['Chicken adobo, no skin', 130, '1 serving with sauce', 'skinless chicken adobo', { bareChicken: 100, soy: 8, vinegar: 8, oil: 3, garlic: 2, water: 12 }],
  ['Chicken adobo, thigh, no skin', 90, '1 thigh with sauce', 'skinless chicken thigh adobo', { bareThigh: 100, soy: 8, vinegar: 8, oil: 3, garlic: 2, water: 12 }],
  ['Chicken adobo, drumstick, no skin', 70, '1 drumstick with sauce', 'skinless chicken drumstick adobo', { bareDrum: 100, soy: 8, vinegar: 8, oil: 3, garlic: 2, water: 12 }],
  ['Chicken adobo, wing, no skin', 35, '1 wing with sauce', 'skinless chicken wing adobo', { bareWing: 100, soy: 8, vinegar: 8, oil: 3, garlic: 2, water: 12 }],
  ['Chicken inasal, no skin', 110, '1 leg quarter', 'skinless chicken inasal', { bareRoast: 100, oil: 4, vinegar: 4, garlic: 1, sugar: 1 }],
  ['Potato, cooked', 75, '1/2 cup', 'potato|potatoes|boiled potato|boiled potatoes|patatas', 'potato'],
  ['Carrot, cooked', 78, '1/2 cup', 'carrots|boiled carrots|cooked carrots', 'carrot'],
  ['Cabbage, cooked', 75, '1/2 cup', 'boiled cabbage|cooked cabbage', 'cabbage'],
  // Not "boiled pork": that is the meat alone, with three to four times the calories.
  ['Nilagang baboy', 300, '1 bowl', 'nilagang baboy|nilaga na baboy|pork nilaga|filipino boiled pork soup', { pork: 80, cabbage: 30, potato: 40, beans: 10, onion: 8, patis: 4, ...soup }],
];
/** Eaten without the skin, these become the second food. */
const NO_SKIN = ['Chicken adobo', 'Chicken adobo, thigh', 'Chicken adobo, drumstick', 'Chicken adobo, wing', 'Chicken inasal'];
const round = value => value === null ? null : Math.round(value * 10) / 10;
let next = 900000001;
const foods = FOODS.map(([name, servingSizeG, serving, aliases, source]) => {
  const fixed = source.given;
  const parts = typeof source === 'string' ? { [source]: 100 } : fixed ? {} : source, weight = Object.values(parts).reduce((sum, grams) => sum + grams, 0);
  const total = key => fixed ? round(fixed[key]) : round(Object.entries(parts).reduce((sum, [part, grams]) => sum + (I[part][key] ?? 0) * grams, 0) / weight);
  const simple = typeof source === 'string';
  const row = { fdcId: simple ? I[source].id : next++, description: name, dataType: simple ? 'USDA record' : 'Standard recipe', source: fixed ? fixed.source : simple ? 'USDA FoodData Central' : 'PhysiqueQuest standard recipe, from USDA ingredients',
    kcal_per_100g: total('kcal'), protein_g_per_100g: total('p'), carbs_g_per_100g: total('c'), fat_g_per_100g: total('f'), fiber_g_per_100g: total('fib'), servingSizeG, serving, aliases: aliases.split('|'), from: Object.keys(parts).map(part => I[part].name) };
  if (['kcal', 'protein_g', 'carbs_g', 'fat_g'].some(key => !Number.isFinite(row[`${key}_per_100g`]))) throw Error(`${name} has a missing value`);
  const fromMacros = row.protein_g_per_100g * 4 + row.carbs_g_per_100g * 4 + row.fat_g_per_100g * 9;
  if (Math.abs(fromMacros - row.kcal_per_100g) > Math.max(15, row.kcal_per_100g * 0.15)) throw Error(`${name}: ${row.kcal_per_100g} kcal does not fit its macros (${Math.round(fromMacros)})`);
  return row;
});
for (const name of NO_SKIN) foods.find(food => food.description === name).noSkin = foods.find(food => food.description === `${name}, no skin`).fdcId;
writeFileSync(saved, `${JSON.stringify(used, null, 1)}\n`);
writeFileSync(target, `// GENERATED by backend/scripts/build-food-library.mjs. Do not edit by hand.\nimport type { LibraryFood } from './food-library.js';\nexport const FOODS: readonly LibraryFood[] = [\n${foods.map(food => `  ${JSON.stringify(food)},`).join('\n')}\n];\n`);
for (const f of foods) console.log(f.description.padEnd(36), [f.kcal_per_100g, f.protein_g_per_100g, f.carbs_g_per_100g, f.fat_g_per_100g, f.fiber_g_per_100g].join(' / '), typeof f.from === 'object' && f.from.length === 1 ? `<- ${f.from[0]}` : '');
