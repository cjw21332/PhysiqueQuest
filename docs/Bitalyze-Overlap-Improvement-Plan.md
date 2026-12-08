# Plan: Improve PhysiqueQuest Using Features It Shares with Bitalyze

**Source:** docs/Bitalyze-Feature-Spec.md, compared against the PhysiqueQuest code at commit c20ba5c.
**Complexity:** Medium overall. Each item is small to medium and can be approved on its own.
**Status:** WAITING FOR APPROVAL. No code has been written.

## 1. Requirements restated
- Find which PhysiqueQuest features match Bitalyze's.
- Use those shared features to improve PhysiqueQuest.
- Borrow functionality only. Bitalyze's names, wording and visuals are not used.
- Everything must run in Expo Go (no native modules), keep API-backed persistence, and add no Redux.

## 2. Overlap audit

Bitalyze's code is not public, so these matches are by feature description only.

### A. Already the same in both apps
| Feature | Where in PhysiqueQuest |
|---|---|
| AI photo food scan, reviewed before saving | Scan/FoodCamera.tsx, ReviewEstimate.tsx, backend foodscan (Gemini and OpenAI vision) |
| Describe a meal in words | Scan/FoodDescriptionDialog.tsx |
| Food search plus manual entry | Scan/AddFood.tsx, FoodNameSearch.tsx (USDA) |
| Meal diary and macro dashboard | Scan/MealDiary.tsx, NutritionDashboard.tsx, Home/CalorieProgress.tsx |
| Water tracking | Scan/WaterTracker.tsx |
| Day streak | hooks/useActivity.ts (`dayStreak`) |
| Workout routines, sets and reps, custom exercises | Coach/RoutineSession.tsx, ProgramBuilder.tsx, Me/PersonalExercises.tsx |
| Rest timer | Coach/RoutineSession.tsx:67,302,369 |
| Exercise demos and library | Coach/ExerciseLibrary.tsx |
| Personal records | Home/PersonalRecords.tsx, backend workouts/personal-records.ts |
| Weight and progress charts, goals | Home/Progress.tsx, MeasurementChart.tsx, GoalsMilestones.tsx |
| AI coach chat that uses your own logs | backend chat/ (OpenAI plus local fast answers) |
| Reminders and notifications | Home/Notifications.tsx, backend push/, expo-notifications |
| Leaderboard and events | Quests/OfflineLeaderboard.tsx, leaderboard/ranker-quest.ts |

### B. Only partly the same (these are the improvement targets)
| Bitalyze feature | What PhysiqueQuest has now | Gap |
|---|---|---|
| Barcode scan | `barcode` field and `'Barcode'` source already exist (Scan/types.ts:2, nutrition.dto.ts:33) | No scanner screen. The field is never filled. |
| Calorie and macro plan | Targets come only from an OpenAI prompt (dietary-recommendation.service.ts:25-35) | If the AI is down, the user gets an error and no targets |
| "Pantry" for quick re-logging | Recent foods are saved only on the device (AddFood.tsx:24,59,154) | Lost on reinstall, not shared across devices, and breaks the server-saving rule in AGENTS.md |
| Nutrition label scan | The photo scan pipeline exists | No mode that reads the Nutrition Facts panel directly |
| Share cards for meals and workouts | Badge share and export only (BadgeCelebrations.tsx:141-155 plus the native `badge-export` bridge) | Workouts can't be shared |
| Weekly insights | Nutrition period logic exists (chat-nutrition-period.ts) | No weekly summary card |

### C. Where PhysiqueQuest is already ahead
Estimated one-rep max (e1RM) and PR detection, ranker quests with penalties and badges, programs and the program builder, a form library and pose tracking, quest progression with levels and EXP, per-set effort (RPE/RIR), and the supplement guide.

### D. Bitalyze-only features left out, with reasons
| Feature | Why it is left out |
|---|---|
| Apple Health / Health Connect, Apple Watch, widgets, Live Activities | Need native modules, which don't run in Expo Go |
| GPS walks and runs | Need background location (not available in Expo Go), and the API sends a `Permissions-Policy: geolocation=()` header (security.middleware.ts:24) |
| Voice logging | expo-speech only speaks text aloud. Speech-to-text needs a new audio dependency |
| Fasting timer, community recipe feed, direct messages, subscription paywall | New products, not improvements to shared features. They need their own decision |

## 3. Proposed improvements (approve any subset by number)

### #1 Barcode scanning for packaged food (Medium)
- **How it works:**
  1. On Scan → Add food, tap **Scan barcode**.
  2. The native camera reads EAN or UPC codes through expo-camera's `onBarcodeScanned`, which Expo Go supports.
  3. The app looks the code up in USDA's branded foods.
  4. If found, the existing review screen opens with the food filled in, then saves with `source: 'Barcode'` and `barcode`.
  5. If not found, it says so plainly and offers a photo scan or manual entry.
- **Reuses:**
  - The food-camera bridge: add `mode: 'barcode'` next to `'photo'` (FoodCamera.tsx:62-64, App.tsx:692-698, FoodScannerCamera.tsx).
  - USDA search (usda.service.ts:110-123).
  - The barcode field that already exists in the data model.
- **Honest limit:** USDA is mostly US products, so many Philippine barcodes (480 prefix) won't be found. Adding Open Food Facts would improve coverage, but it is a new outside service that needs your separate approval. It is not included here.
- **Mobile update needed:** changing the native shell needs a new APK build. Expo Go picks the change up right away.

### #2 Formula-based fallback for calorie targets (Small)
- **How it works:** when the AI recommendation fails or times out, the app calculates targets with the Mifflin-St Jeor formula instead of showing an error:
  - Calories: daily calorie burn × activity factor, adjusted by goal (−20% for Weight Loss, +10% for Clean Bulk or Hypertrophy, ±0 for Maintenance), clamped to 1200–5000.
  - Macros: protein, carbs and fat as percentages, rounded so they add up to 100.
  - The response marks the result as a formula estimate, and the screen shows that label.
- **Safety:** it only produces a suggestion. Saved targets are never overwritten unless the user saves; the existing `previousCalorieTarget` logic is unchanged.
- **Test:** a new `dietary-formula.spec.ts` with known inputs and outputs.

### #3 Recent foods saved to your account (Small to Medium)
- **How it works:** the "Recent & frequent" chips are built from the meal diary on the server (most recent and most frequent foods first) instead of from the device. They follow the user across devices and reinstalls. The device copy stays only as an offline fallback.
- **Reuses:** the meal diary data Scan already loads (nutrition.service read). No new database table.

### #4 Nutrition label scan (Medium)
- **How it works:**
  1. The scanner gets a **Label** option next to Photo.
  2. The photo goes through the existing vision provider with a "read the Nutrition Facts panel" instruction.
  3. Per-serving values are read off the label, and the user reviews them on the existing review screen before saving.
- **Reuses:** foodscan vision-provider.ts and the existing review and confirm flow.
- **Risk:** AI misreads are possible. Every value must be reviewed before saving, which is how the current review screen already works.

### #5 Share card for a finished workout (Small to Medium)
- **How it works:** the workout report gets a **Share** button. It draws a card on a canvas (date, total volume, sets, any new PRs) and sends it through the existing `badge-export` native bridge to the phone's share sheet or Save to Photos.
- **Reuses:** the BadgeCelebrations.tsx canvas → PNG → bridge flow, without changing the native code.

### #6 Weekly insight card on Home (Small, optional)
- **How it works:** a Home card with the last 7 days, worked out from data the app already has, with no AI call:
  - average calories and protein against your targets
  - workouts done
  - water goal hit rate
  - streak
  - one plain-language highlight
- **Reuses:** chat-nutrition-period.ts period math and useActivity.

### Not proposed: coach tone setting
Bitalyze lets users pick a coach "persona." PhysiqueQuest answers many questions with fixed, pre-written replies (chat-fast-answers and the local provider) that a tone setting can't change, so the result would be inconsistent. Leaving it out.

## 4. Patterns to follow
| Category | Source | Pattern |
|---|---|---|
| Native bridge | mobile/App.tsx:692-698, FoodCamera.tsx:62-64 | `postMessage({type, requestId, …})` → native → `injectJavaScript(CustomEvent)` |
| Native export | BadgeCelebrations.tsx:141-155 | canvas.toBlob, then `badge-export` with a 20-second timeout |
| Errors | dietary-recommendation.service.ts:34 | NestJS `ServiceUnavailableException` with a plain-language message |
| Data validation | nutrition.dto.ts:33 | class-validator `@Matches` on the barcode |
| Outside lookups | usda.service.ts:110-123 | private `search()`; the API key is never logged |
| Backend tests | backend/src/**/*.spec.ts, backend/test/*.spec.ts | Jest-style specs next to the code |
| Frontend tests | frontend/tests/browser/*.spec.mjs | Playwright, one spec at a time, dark palette, dismiss What's New |

## 5. Files to change
| # | File | Action |
|---|---|---|
| 1 | mobile/FoodScannerCamera.tsx | UPDATE: barcode mode with `onBarcodeScanned` |
| 1 | mobile/App.tsx | UPDATE: accept `mode: 'barcode'` and return `{type:'barcode', code}` |
| 1 | frontend/sections/Scan/FoodCamera.tsx, AddFood.tsx | UPDATE: Scan barcode entry, then the review screen |
| 1 | backend/src/foodscan/foodsearch.controller.ts, services/usda.service.ts | UPDATE: barcode lookup (Branded, match on gtinUpc) |
| 1 | API GET allowlist | UPDATE: allow the `barcode` query parameter (per memory) |
| 2 | backend/src/nutrition/dietary-formula.ts (+ .spec.ts) | CREATE |
| 2 | backend/src/nutrition/dietary-recommendation.service.ts | UPDATE: use the formula fallback in the catch block |
| 2 | frontend/sections/Scan/DietaryPlan.tsx | UPDATE: show the "Formula estimate" label |
| 3 | frontend/sections/Scan/AddFood.tsx | UPDATE: build recents from the diary; keep the device copy as offline fallback |
| 4 | backend/src/foodscan/foodscan.service.ts / vision-provider.ts | UPDATE: label mode prompt and schema |
| 4 | frontend/sections/Scan/FoodCamera.tsx | UPDATE: Photo / Label toggle |
| 5 | frontend/sections/Coach/WorkoutReport.tsx | UPDATE: Share button and canvas card |
| 6 | frontend/sections/Home/HomeDashboard.tsx | UPDATE: weekly insight card |

## 6. Validation
- Backend: run the jest spec for each changed module (nutrition, foodscan), plus the new formula spec.
- Frontend: the relevant Playwright spec, one at a time (food-review, routine, progress configs).
- Phone: check on your phone over adb for #1 (camera), #4 and #5 (share sheet), with screenshots.
- Read `node_modules/next/dist/docs` before any frontend edit (AGENTS.md).

## 7. Risks
| Risk | Likelihood | Mitigation |
|---|---|---|
| USDA lacks Philippine barcodes | High | Clear not-found message with photo or manual fallback. Open Food Facts offered as a separate decision |
| Native shell change needs a new APK | Certain for #1 | Works in Expo Go right away; the APK rebuild follows memory's build steps |
| Label scan misreads values | Medium | Mandatory review before saving (existing flow) |
| Formula targets differ from AI targets | Low | Labelled as an estimate, never auto-saved |
| Push triggers a Render deploy | Certain on push | No commit or push without your separate yes |

## 8. Acceptance
- [ ] Each approved item works on the phone and in the browser.
- [ ] New logic has a spec; existing specs still pass.
- [ ] No new dependency or outside service without approval.
- [ ] Nothing committed or pushed without your yes.

## Estimated effort
| Item | Estimate |
|---|---|
| #1 | ~4–6 h |
| #2 | ~1–2 h |
| #3 | ~2 h |
| #4 | ~3–4 h |
| #5 | ~2–3 h |
| #6 | ~2 h |
| **All six** | **~14–19 h** |
