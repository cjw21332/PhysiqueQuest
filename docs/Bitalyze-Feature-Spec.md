# Bitalyze: Feature and Functionality Specification

Compiled 2026-12-08 from Bitalyze's public pages only. Bitalyze's source code and backend are not public, so this covers what the app does, as its makers describe it, not its internals. Anything the sources don't state is marked **Not stated**. Nothing here is guessed.

Sources:
- [T] https://bitalyze.tech/ (marketing site)
- [F] https://bitalyze.fit/ (landing page)
- [S] https://bitalyze.fit/subscription (Subscription Terms, updated 2026-07-25)
- [P] https://bitalyze.fit/privacy (Privacy Policy, updated 2026-11-25)
- [I] https://indietower.com/apps/ios/6771473248 (third-party App Store tracker)
- The Google Play listing (https://play.google.com/store/apps/details?id=com.bitalyze.app) could not be read in full.

---

## 1. What it is

Bitalyze is an AI nutrition and fitness tracker for iPhone and Android, built around Filipino food. It is made in the Philippines (Bitalyze LLC) and prices in pesos. Its core loop is: set a goal → get daily calorie and macro targets → log food (photo, voice, text, label, barcode) and workouts or runs → watch progress, streaks and weight → get AI coaching and share to a community.

## 2. How it all fits together (end-to-end flow)

1. **Install and trial.** Download the app. A 7-day Premium trial is offered to everyone. [T][S]
2. **Onboarding profile.** Name or nickname, age or date of birth, sex, height, weight, activity level, goal. Profile photo is optional. [P §1a]
3. **Plan.** A standard formula (not named) turns the profile into daily kcal, protein, carbs, fat and fiber targets. You can override them. [T]
4. **Account is optional.** By default data stays on the device. Signing in (Apple, Google or email magic link) turns on cloud backup and sync through Supabase. [P §1b, §6]
5. **Daily use.** The Today dashboard shows kcal and macros against targets, plus hydration. You log meals in one of 7+ ways. Activity from Apple Health or Health Connect adds active kcal to your budget. [T]
6. **Training.** Run ready-made or custom routines with demos, a rest timer and PRs, or track a GPS walk or run. [T][I]
7. **Feedback loop.** Streaks, weight against goal, weekly insights, progress charts. [T]
8. **AI coach.** The coach reads your logs and goals and replies in a style you choose. It runs on Anthropic's Claude. [T][P §4]
9. **Social.** Share cards (meal, fast, run), the community recipe feed, events, leaderboards, raffles, DMs. [T][P]
10. **Monetization.** Free tier has usage caps. Premium/PRO removes them. Billing goes through Apple or Google and RevenueCat checks entitlement. [T][S][P]

## 3. Onboarding and account

| Item | Detail | Source |
|---|---|---|
| Data collected | Name or nickname, DOB or age, sex, height, weight, activity level, goals, optional photo | [P §1a] |
| Account | Optional. The app works without one; an account only adds backup and sync | [P §1b] |
| Sign-in | Apple, Google, email magic link ([F] lists only Apple and Google) | [P][T][F] |
| Setup time claim | "Up and running in 3 minutes" (marketing) | [T] |

## 4. Goal and plan calculation

- **Inputs:**
  - Goal: Lose weight, Build muscle, Gain, or Maintain.
  - Sex ("for the formula"), age, height and weight.
  - Activity: Mostly sitting, Lightly active, Active, or Very active.
- **Outputs:** daily kcal, protein, carbs, fats and fiber.
  - Site example: 28 y, 157 cm, 62 kg → 1,430 kcal, 112 g protein, 149 g carbs, 43 g fat, 20 g fiber.
- **Process:** "a quick estimate from a standard formula." The app then fine-tunes the targets, and you can set your own. [T]
- **Not stated:** which formula (e.g. Mifflin-St Jeor), the activity multipliers, and the deficit or surplus per goal.

## 5. Food logging (7+ methods) [T unless noted]

| Method | How it works |
|---|---|
| Snap a photo | Photograph the meal (rice included). AI vision estimates kcal, protein, carbs, fat and fiber. Review and edit, then save. |
| Type it | Describe the meal in your own words; AI parses it. |
| Say it (voice) | Speak the meal, e.g. "one cup of rice, chicken adobo, two eggs." Added Jul 2026. |
| Scan a label | Reads the Nutrition Facts panel from the pack (OCR). [I][S] |
| Scan a barcode | Looks up the barcode; you review nutrition, then log. [I] |
| Smart Compare | Two products side by side; pick the better fit for your goal. |
| Browse Filipino favorites | Curated Filipino dishes, fast food, snacks and drinks. |
| Kitchen (recipes) | Build a recipe from ingredients; macros are calculated; save and re-log anytime. [I] |
| Pantry | Your go-to foods for one-tap re-logging. |
| Manual macros | Type known numbers directly. |
| Log a Meal (search) | Search what you ate and get the closest macro match (Premium). |

Logged meals appear in **Recent logs** with per-meal macros.

### AI pipeline and data handling
- Food photos, barcodes, label images and meal descriptions are processed by **Google Gemini**. [P §4]
- Cloud food photos are auto-deleted after 30 days. The log entry stays without the photo. Photos used by a saved food, recipe, report or chat message are kept while in use. [P §6]
- Every estimate can be reviewed and adjusted before saving. All values are estimates, not medical advice. [T]
- **Community food database:** entries you confirm or correct may be added to a shared database as name and nutrition values only, with no identity attached. No opt-out is described. [P §5]

### Filipino food coverage
Named examples include adobo, sinigang, tapsilog, longsilog, pancit, kare-kare, lechon kawali, sisig, bulalo, tinola, lumpia, turon, bibingka, champorado, halo-halo, and fried chicken with sweet spaghetti. Local fast food, snacks and drinks are also covered. **Not stated:** database size and data source. [T]

## 6. Today dashboard and tracking

- **Calories and macros:** kcal eaten against target; protein, fat, carbs and fiber each against its target. [T]
- **Hydration:** mL against target (e.g. 750 / 2,000 mL), plus a glasses habit card (e.g. 6 of 8). [T][I]
- **Activity budget:** walks, runs and workouts add active kcal to the day's budget (e.g. "+420 active kcal"). Uses the Apple Health calorie budget, added Jul 2026. [T]

## 7. Workouts

| Feature | Detail | Source |
|---|---|---|
| Routines | Ready-made (e.g. "Leg day") and custom routines | [T] |
| Logging | Sets × reps per exercise | [T] |
| Custom exercises | Create your own (Aug 2026) | [T] |
| Demos | Animated demo per exercise, plus short coach explainer videos saved for offline gym use | [T] |
| Rest timer | Live in the Dynamic Island on iPhone | [T] |
| Scheduling | Schedule sessions (e.g. "Push day · 6:30 PM") with reminders | [T] |
| Personal records | Tracked over time. **Not stated:** how a PR is detected (heaviest weight, estimated 1RM or reps) | [I][F] |
| Sharing | Workout post and share screen; social notifications (Aug 2026) | [T] |

## 8. Cardio (walk and run): v1.4.9, Oct 2026 [I]

1. Start a walk or run from **Daily Cardio**.
2. GPS draws the route live on a map, with distance, time, pace and kcal.
3. Tracking continues with the screen locked, with progress on the Lock Screen and Dynamic Island.
4. Save with a name and notes. The session counts toward daily activity.
5. Make a share card: add a photo, pick one of 3 layouts, then post to Community or share elsewhere.
6. Cardio history shows walks, runs and steps by day and month.

## 9. Fasting [T]

- One-tap start with a goal (e.g. 16:8) and elapsed time.
- Live progress on the Lock Screen.
- End the fast, then share a card (Aug 2026).
- **Not stated:** preset list and fasting history.

## 10. Progress

- Weight against goal (e.g. 70 → 63 kg), milestones and visual check-ins. [T][I]
- Progress charts and a weekly insights summary card. [T]
- Streaks (e.g. "12 day streak") that reward consistency. [T]

## 11. AI coach ("Bitalyze Buddy" on [T], "Bitalyze Coach" elsewhere)

- **Inputs:** your chat message plus a short summary of your nutrition context (logs and goals).
- **Model:** sent to Anthropic Claude to generate the reply. [P §4]
- **Personas:** Serious, Supportive, Chef-like, Fun. [T]
- **Use:** questions about your day's nutrition, meal ideas, macro tips and food suggestions. [P §3][I]
- **Paywall:** listed as a PRO feature. [S §8]
- There is no human coaching in the app. The co-owner is a fitness creator, but nothing says he coaches users in the app.

## 12. Community and social

- **Recipe feed:** post recipes, follow cooks, like and comment. Recipe detail shows ingredients, steps, kcal and macros. [T][I]
- **Share cards:** for meals, fasts and runs, in 3 layouts, with your own photo. [T]
- **Events and competition:** events, leaderboards and raffles (Jul 2026), plus "Train Together" events near you. [T]
- **Direct messages:** stored on the server. Reported messages go to moderators. While a moderation notice is active in a conversation, admins may read it. [P §1a]

## 13. Platform features

- **iPhone only:** Apple Watch app; Live Activities (rest timer and fasting in the Dynamic Island and on the Lock Screen). [T]
- **Widgets:** home-screen widgets show today's progress (Jul 2026). [T]
- **Themes:** light and dark mode (Jul 2026). [T]
- **Health data:** Apple HealthKit and Android Health Connect, read-only, used for energy balance. The app does not write to them without your action. [P §2]
- **Wearables:** "20+ smartwatches & rings." **Not stated:** the device list. Google Fit is not mentioned. [T]

## 14. Pricing and paywall

| Plan | Price |
|---|---|
| Monthly | ₱249 / month |
| Annual | ₱2,490 / year (about ₱207.50/month; "2 months free", or about 17% off) |
| Trial | 7 days free; cancel at least 24 h before the trial ends or it converts to paid |

Prices outside the Philippines follow Apple and Google regional price tiers. [S §1]

| Feature | Free | Premium |
|---|---|---|
| Meal logging | Limited | Unlimited |
| Filipino recipes with macros | Limited | Unlimited |
| Workout and run tracking | Limited | Unlimited |
| Progress charts and streaks | Limited | Unlimited |
| Smartwatch and ring sync | Limited | Unlimited |

- "Limited" means the feature works with usage caps. **The caps are not stated.** [T]
- PRO "may include": unlimited scans, Smart Compare, the Coach, label OCR, the recipe cookbook and advanced insights. [S §8]

Billing rules [S]:
- **Renewal:** auto-renews; charged within 24 h before the period ends; billed through Apple ID or Google Play.
- **Payment data:** Bitalyze never handles card details.
- **Cancel on iPhone:** Settings → your name → Subscriptions.
- **Cancel on Android:** Play → Payments & subscriptions.
- **After cancelling:** access continues until the period ends. Deleting the app does not cancel the subscription.
- **Refunds:** handled through Apple or Google; otherwise non-refundable except where the law requires.
- **Price changes:** announced in advance.

## 15. Tech stack (as disclosed in the privacy policy)

| Function | Service |
|---|---|
| Food AI (photo, label, barcode, text) | Google Gemini |
| AI coach | Anthropic Claude |
| Cloud sync and auth backend | Supabase |
| Subscriptions and entitlements | RevenueCat |
| Analytics | Firebase Analytics |
| Crash reporting | Sentry |
| Health data | Apple HealthKit, Android Health Connect |

## 16. Privacy

- **Law:** Philippine Data Privacy Act (RA 10173).
- **Data use:** no selling of data, no ads, no health data used for advertising.
- **Storage:** local-first; cloud only after you sign in.
- **Deletion:** delete in-app anytime; uninstalling removes local data.
- **Your rights:** access, correct, delete, withdraw consent, or complain to the National Privacy Commission.
- **Collected automatically:** device model, OS, app version, language, time zone, crashes and usage events.
- **Permissions:** camera for scans; photo library for the profile photo and imports.
- **Age:** not for children under 13; under-18s need parent consent.
- **Medical:** not medical advice.

[P]

## 17. Release timeline

| When | What |
|---|---|
| Jul 2026 | Voice logging, Apple Watch app, widgets, events, leaderboards and raffles, Apple Health calorie budget, light/dark mode [T] |
| Aug 2026 | Live Activities, coach exercise explainers, custom exercises, workout social notifications, fasting share cards [T] |
| Oct 2026 | 1.4.7: clearer pricing, 7-day trial for all · 1.4.8: fixes · 1.4.9: walk and run tracking, share cards, Daily Cardio history [I] |
| Oct–Dec 2026 | 1.5.0–1.5.7: bug fixes and performance (latest 1.5.7, around 4–5 Dec) [I] |

## 18. Conflicts between sources

- **Google Play:** linked by the official sites, but the third-party tracker says the app isn't found on Google Play.
- **Feature names:** Premium vs PRO; Buddy vs Coach.
- **Support email:** support@ vs team@.
- **Owner:** individual operator vs "Bitalyze LLC".
- **Photo retention:** the site says a flat 30 days; the privacy policy adds exceptions.

## 19. Unknown (not public)

- The calorie formula and its multipliers.
- Free-tier caps.
- How PRs are detected.
- Wearable device list.
- Food database size and data source.
- Meal and water reminders.
- Whether community, AI scans and sync are free or paid.
- Internal algorithms, scoring and moderation rules.
