# Food scanner plan (locked 2026-12-27)

Rule: nutrition per 100 g is fixed for a food. Only the portion changes. The AI finds foods and amounts; the library decides nutrition.
One record per food, shared by the scanner, Add food and meal memory. Different cuts or preparations are different foods. Saved meals keep the numbers they were saved with.

Sources (PhilFCT has no dataset to give us): USDA for simple foods; standard recipes computed from USDA ingredients for Filipino dishes; labels and company data for packaged food. Web figures are only a cross-check. Every record names its source.

1. Filipino food library: 50 foods, then about 200, with fiber and usual servings.
2. Add food: library results first; grams, cups or pieces.
3. Smart breakdown: meat part, sauce, extras and rice listed separately; the user's words beat the AI's guess; at most one question, only when it matters. Portions shown as a range with one-tap fixes.
4. Speed: library on the phone; food names first, then numbers. Goals: repeat meals about 1 s, new meals within 5 s.
5. Meal memory on the phone: remembers which food, never how much.
6. Own model trained on the RTX 3050 with permitted photos. The API always stays as helper and fallback.

Checks: same food and grams always give the same result; public weighed photos and packaged food now; the team weighs meals in the testing period. Published photo estimates are about 36% off, so beat that first.

## Progress

- 2026-12-27: phase 1 and the Add food link (phase 2) are in code: 51 foods in `food-library.generated.ts`, built by `backend/scripts/build-food-library.mjs`. Scans, Add food and saving use the same record, with fiber. Not deployed.
- 2026-12-27: recipes cross-checked, see RECIPE_CHECK.md. Whey differs by brand, so the label is better.
- 2026-12-27: phase 3 is in code. The AI gets the library's food names, treats a known dish as one item with its sauce, lists extras separately and puts the user's words first. Review shows a likely range, one-tap servings and at most one question (chicken skin, asked at 20 kcal or more). Not deployed and not tried with a real photo or the live AI.
- The range is a flat 30% either way, from published error rates, not measured for this scanner.
- Open: compare low against high photo detail with real photos. Add food still uses one serving size per food.
- 2026-12-27: phase 4 is in code. The food library is in the app: search shows it at once and offline. A scan answers from `/nutrition/scan/names` as soon as the foods are named, with library foods already priced; `/nutrition/scan/nutrition` fills in the rest, once per scan and without counting as another AI request. The app falls back to `/nutrition/scan` on a server without the new route.
- Release order: Cloudflare Worker and Render first, then the app. An older server does not know our recipe numbers (900000001 and up), so saving such a food after "Change food" would fail.
- Speed against the goals (1 s repeat, 5 s new) is not measured. The AI photo step is still the long part; meal memory (phase 5) is what removes it for repeat meals.
- 2026-12-27: phases 1 to 4 are live on the Cloudflare Worker (version 995c35a0; the one before was 08522174) and in app 1.9.13 on the owner's phone. Render, the website and Git were not updated.
- Next: try real meals, then phase 5.

## Flash and web lookup (planned 2026-12-27)

A. Flash: a switch on the scanner camera. When on, the light stays on until the user turns it off or closes the camera. Off by default. The app never blocks it for low battery; Android itself still can. Back camera only.
B. Missing nutrition: a food with no record in our library or USDA is looked up on the web, so it counts in the totals. What triggers it is the missing record, not the confidence label: that label says how sure the AI is about which food it sees.
   1. Search every name the scan found, local name included ("nilagang baboy", not only "boiled pork").
   2. Accept values per serving when the page gives the serving weight, and convert them to 100 g. The page must be one the search really returned.
   3. Give the second half of a scan up to 30 s. Names and known foods still show at once.
   4. Keep each web answer for 90 days, so the same food gives the same numbers and is not paid for twice.
   5. Say "web estimate" and name the site. If no page qualifies, the food stays without nutrition; the AI never invents numbers.
Library first, then USDA, then the web. This replaces "web figures are only a cross-check" for foods with no record.

- 2026-12-27: A and B are in code and tested with stand-in replies, not released. The web lookup existed before but shared 10 s with everything else, took only values printed per 100 g and searched only the English name. It now logs why a search failed (`web_nutrition_missed`, without the food's name).
- Not tried with the live AI: run `backend/scripts/check-web-nutrition.mjs` first. Each new food is one paid web search.
- Release: Cloudflare Worker first, then the app. Render has the same code but is only the fallback.
