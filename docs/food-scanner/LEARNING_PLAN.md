# Self-learning food library (approved 2026-12-27)

Goal: a food found once on the web becomes a permanent record that the scanner and Add food share. USDA is a US government database we can only read, so new foods go in our own library beside it.

Lookup order: our library, learned foods, USDA, web.

## Rules
1. One food, one record, one set of numbers per 100 g: kcal, protein, carbs, fat, fiber. A value the source does not give stays "unknown", never 0.
2. Learning adds foods, names and evidence. It never changes numbers by itself. Only an admin correction can, as a new version; saved meals keep their old numbers.
3. No duplicates: a food is its dish or ingredient + cut + cooking + skin or bone + brand. "Chicken wing, fried" and "Chicken wing, adobo" are two foods; "sinigang na baboy" and "pork sinigang" are two names of one. The database itself refuses a second record or a name used twice.
4. Nothing personal is stored with a learned food.

## Before a web food is saved
- It must be the same food: a dish with broth or vegetables cannot use a page for the meat alone (the 444 kcal nilagang baboy case).
- Calories must agree with protein, carbs, fat and fiber.
- It must be in a believable range next to similar foods we have.
- Two pages that agree: "checked". One page: "web estimate". None: not saved.

## Steps
1. Correct dishes: add nilagang baboy as our own recipe; whole-dish check; fiber in web lookups; rerun the live check with several dishes.
2. Learned foods: the shared collection, the duplicate rules, saving from the scanner. Replaces the 90-day store.
3. Search: every match from all sources, best first, with "show more" instead of a stop at 5. No exact match: "Search the web", which saves the food for everyone.
4. Learning: a corrected scan name becomes a new name for that food after 3 different people agree. "Wrong numbers?" sends a food to review.
5. Admin review: approve, correct, merge or remove learned foods.
6. Speed: the phone keeps a copy of learned foods, updated in the background.

## Done when
- Foods on the phone show at once; learned foods in about 1 s; a new web food within 30 s, once.
- 100 repeated lookups give identical numbers.
- Name variants, spellings and simultaneous saves of one food give one record.
- Cost: typing never searches the web; daily limit of 10 new web foods per person.

## Progress
- 2026-12-27: step 1 is in code and tested, not released. Nilagang baboy is library food 900000044, 97 kcal per 100 g. "Boiled pork" is deliberately not one of its names: FNRI calls plain boiled pork cuts "nilaga" too, which is how the web lookup got 444 kcal.
- Web lookups now refuse a page about the meat alone for a mixed dish, calories that do not fit the macros, and more than 200 kcal per 100 g for a soup. Fiber is read when the page prints it, otherwise unknown.
- 2026-12-27: steps 2 to 6 are in code and tested, not released. Core: `backend/src/foodscan/services/learned-foods.ts`, used by the Worker and by Render.
  - Collections: `learned_foods`, `food_names`, `food_name_votes`, `food_reports`. No index is needed: a food's number is made from its name's words, and a name is its own `_id`, so the database refuses doubles.
  - Names are compared by their words: order, plurals and common Tagalog and English words do not matter; cut, cooking, skin and meat do. "Pares" and "Beef pares" still count as two; the admin page shows similar foods so they can be merged.
  - General names such as "boiled pork" can never become another name for a dish.
  - A name that came from the user's own words is never published; the web page's name is used.
  - Voters and reporters are stored as keyed marks, not account ids.
  - The phone keeps the 1,000 newest learned foods and asks for changes at most once an hour. An admin correction can therefore reach a phone up to an hour later.
- Not tried yet: the live AI with the two-page question, and the real database.
- Release order: Cloudflare Worker, then the app. The admin page needs Render and the website.
- Open: the live check with several dishes, run by the owner because it needs the API key.
