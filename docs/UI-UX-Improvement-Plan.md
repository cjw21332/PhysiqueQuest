# UI/UX Improvement Plan: Coach, Scan, Setup and Quests (target release 1.9.0)

Status: **approved 2026-12-08 and built for 1.9.0.**

Decisions:
- **Scope:** all items, no centre "+" in the bottom nav.
- **Leaderboard:** admin accounts are left out of rankings.
- **Weights:** a device "Show weights in: As logged / kg / lbs" toggle on Coach Today.
- **"How serious are you?":** removed (existing answers stay saved).

Built differently from the plan:
- **C5:** exercise rows show target-muscle and equipment tags instead of photo thumbnails, because the exercise catalog's picture field is empty for most exercises and the demos are animated GIFs.
- **Q6:** the week strip got a legend; no separate "today" outline was added.

Sources:
- **Bitalyze.** Its public site and the real app screens it publishes: Today, Quick Add, Log a meal, Progress, Journey, Feed and Workout post. See `docs/Bitalyze-Feature-Spec.md`. We borrow interaction patterns only, never its look, names or wording.
- **PhysiqueQuest.** 1.8.2 on a real phone (360 dp wide) with a real account, and the code. Every claim about what a setting does was checked in the code.

Tags:
- **Bug:** broken behaviour, fixed regardless.
- **Clarity:** copy or labelling on an existing screen; small.
- **Redesign:** changes layout or flow; needs your decision.

Rules every item follows:
- **Design system:** existing DESIGN.md tokens only, no new colours or fonts.
- **Touch targets:** at least 44 pt on iOS and 48 dp on Android.
- **Nothing implied:** no screen suggests a capability or result that doesn't exist (PRODUCT.md).
- **One release:** everything ships together as 1.9.0: one push, one APK, one phone pass.

---

## What Bitalyze does well (patterns worth borrowing)

| # | Pattern seen in Bitalyze | Where it applies here |
|---|---|---|
| P1 | **One "Add" entry point.** A Quick Add sheet lists every logging method (Saved, Log a meal, Manual, Scan label, Scan food, Browse, Pantry, Recipes, Barcode) in one grid. | Scan has two separate entry points (Manual entry at the top; Scan your meal below the fold) |
| P2 | **Primary action always reachable.** The "+" never scrolls away, and the workout card says "Log today's session" | Coach Today: Start session scrolls off-screen on a 7-exercise day |
| P3 | **Choices explain themselves.** Each goal tile says what it does ("A gentle calorie deficit with high protein…"), and every value shows its unit (157 cm, 5'2"). | Equipment, duration and "How serious are you?" |
| P4 | **Context next to the input.** Weight shows Starting / Current / Goal / Remaining. | Goals: only target weight and date, no current or remaining |
| P5 | **Rank card with a clear next step.** Tier, stars, "10/30 to next star", current streak, and a link to leaderboards | Quests level card; leaderboard "0 pts to pass…" |
| P6 | **Week grid with one state per day** (✓ / ✗ / today), plus a metric filter | Quests "This week" strip has no legend |
| P7 | **Short, honest empty states** with one CTA ("Nothing logged yet today. Log your first meal") | Leaderboard podium when everyone has 0 points |
| P8 | **Exercise visual cue.** Each exercise shows a demo figure with the target muscles highlighted. | Coach Today rows are text only. We already have library images (see C5). |

---

## Findings and proposed changes

### Cross-cutting

**X1 · Bug · Tabs and pages open at the old scroll position.**
- **Seen:** Coach › Programs and Quests › Leaderboard opened scrolled to the bottom.
- **Change:** scroll to the top on forward navigation (the pattern `ScanSection` already uses). Back keeps the saved position (covered by `hardware-back.spec`).
- **Files:** CoachSection.tsx, QuestSection.tsx.
- **Size:** S.
- **Check:** new browser test and on the phone.

**X2 · Bug · The floating coach button covers content.**
- **Seen:** it covers the "+40" water reward, the badges "View all" link and the end of the leaderboard rows.
- **Change:** add bottom padding to scroll areas equal to the button's height, so the last row can scroll clear of it.
- **Files:** globals.css (shared scroll containers).
- **Size:** S.
- **Check:** check every tab's last row on 320/360/390 widths.

### Scan

**S1 · Redesign · One "Add food" sheet (P1).**
- **Seen:** "Manual entry" sits top right, while "Scan your meal" is below the today ring and the large carbon-footprint card, so it needs a scroll.
- **Change:**
  - One **Add food** button directly under the today summary.
  - It opens a sheet with: Take photo · Upload photo · Scan nutrition label · Search food · Recent foods (from 1.8.1).
  - The meal-row "+ Add" buttons still go straight to search for that meal.
- **Files:** ScanSection.tsx, NutritionDashboard.tsx, scanExperience.css.
- **Size:** M.
- **Check:** update scan-photo-source and journey Scan tests; phone pass.
- **Not included:** a centre "+" in the bottom nav, which changes navigation on every screen. That's a separate decision (Q3).

**S2 · Clarity · Move the carbon-footprint card below Today's meals.** It's secondary information sitting above the main action. Size S.

### Coach

**C1 · Redesign · Start session always within reach (P2).**
- **Change:** when the Today hero card scrolls away, a slim sticky bar appears above the bottom nav: "Pull · 7 exercises · Start". Hidden on rest days and once the session has started. **Removed after the phone review (2026-12-09): the user asked to drop the floating bar; Start stays in the hero card.**
- **Files:** CoachPlan.tsx, coach-hub.css.
- **Size:** M.

**C2 · Clarity · Rest line says the same thing twice.**
- **Seen:** "Rest 0:30 · 0:30 before next".
- **Change:** "Rest 0:30 between sets", and add "· 1:30 before next exercise" only when the two differ.
- **Size:** S.

**C3 · Clarity · Say which plan drives Today.**
- **Seen:** Programs lists "Your weekly plan" and "My programs" with no hint of which one Today follows. (In code: Today always follows the weekly plan, and applying a saved program copies it in.)
- **Change:**
  - Label the weekly-plan card "Drives your Today tab".
  - Saved programs get "Use for my week" (the existing apply flow).
- **Size:** S.

**C4 · Clarity · Change equipment from Programs.**
- **Seen:** the Training splits note sends you to Me › Training preferences.
- **Change:** turn it into a "Change" button that opens that screen and returns to Programs on save.
- **Size:** S.

**C5 · Redesign · Exercise thumbnails on Today rows (P8).**
- **Change:** show the exercise's existing library image (the same one the library and picker use) as a 48 px thumbnail. Rows with no image keep the number badge.
- **Files:** CoachPlan.tsx.
- **Size:** M.
- **Check:** layout at 320 px.

### Setup: equipment, split, days, duration, goals

These choices appear in two places: onboarding (`CalibrationFlow`) and Me › Training preference / Goals. The split list is already shared (`SplitPicker`); equipment, duration and goal are **duplicated**. **Step 0:** extract shared `EquipmentPicker`, `DurationPicker` and `GoalPicker` components so every change lands once.

**D1 · Clarity · Equipment says what it includes (P3).**
- **In code:**
  - "Full gym" includes every exercise.
  - Each other option adds exercises for that equipment.
  - Bodyweight exercises are always included.
  - You can tick more than one.
- **Change:**
  - Icons on each tile, plus one line each:
    - **Full gym:** "Machines, cables, barbells, dumbbells: everything."
    - **Dumbbells:** "Dumbbell exercises plus bodyweight."
    - **Resistance bands:** "Band exercises plus bodyweight."
    - **Bodyweight only:** "No equipment needed."
  - A hint "Pick all that you have."
  - Selecting Full gym greys out the others ("included").
- **Size:** M (includes Step 0).

**D2 · Clarity · Session duration shows units and what you get.**
- **In code:** 20 min → 3 exercises, 30 → 4, 45 → 6, 60 → 8 per workout.
- **Change:** chips read "20 min" … "60 min", with a line under the selected one: "About 6 exercises per workout."
- **Size:** S.

**D3 · Redesign · Split cards preview the week.**
- **Seen:** split cards list the day themes but not which weekday gets which, and don't show the day count.
- **Change:**
  - Each card shows your chosen training days mapped to its rotation, e.g. "Mon Push · Tue Pull · Wed Legs · Thu Upper · Fri Lower".
  - Plus a "Fits your 5 days" tag.
  - "Let PhysiqueQuest decide" stays first and recommended.
- **Files:** SplitPicker.tsx.
- **Size:** M.

**D4 · Clarity · Training-day chips.** The screen reader names are already correct; on screen, use two letters (Mo Tu We Th Fr Sa Su) so the two Ts and two Ss can be told apart. Size S.

**D5 · Redesign · Goals show where you are (P4).**
- **Seen:** target weight and date with no context.
- **Change:**
  - Show "Current → Target · N kg to go", using the profile's latest weight.
  - Show the weekly pace the date implies, "≈ X kg per week".
  - Add a gentle note when the pace is over 1% of body weight per week: "That's faster than usually recommended; consider a later date".
  - Show the goal's effect on the daily calorie estimate, using the same formula as the dietary plan.
- **Size:** M.

**D6 · Bug · "How serious are you?" does nothing.**
- **In code:** `seriousness` is saved, but no plan, target or mission reads it.
- **Options:** (a) remove the question from Goals and onboarding, keeping saved data, or (b) make it set weekly-challenge difficulty. (See question 4.) Size S for (a).

### Quests, leaderboard and badges

**Q1 · Redesign · Jump chips on Quests.**
- **Seen:** the page is long (level → missions → personal quests → weekly → badges).
- **Change:** a chip row (Today · Personal · Weekly · Badges) that scrolls to each section. No new routes. (Not sticky: on the phone the floating row overlapped content, so it sits in place.)
- **Size:** M.

**Q2 · Clarity · Name the two currencies.**
- **In code:** missions award **points**, which count toward the leaderboard. Personal quests award **XP**, which counts toward your level. The screen shows "+100" next to "+150 XP".
- **Change:** "+100 pts" vs "+150 XP", and one line under the level card: "Points rank you on the leaderboard; XP raises your level."
- **Size:** S.

**Q3 · Redesign · Missions take you to the action.**
- **Seen:** mission rows aren't tappable.
- **Change:** each unfinished row becomes a button:
  - **Train:** goes to Coach Today.
  - **Meals:** goes to Scan › Add food.
  - **Water:** goes to the Scan water tracker.
  - **Beat a best:** goes to Coach.
- **Size:** S.

**Q4 · Clarity · Personal quest cards are shorter and have one action.** Keep the title and progress, move the long explanation behind "How it works", and add "Start workout". Size S.

**Q5 · Clarity · Locked badges show how close you are.** Progress already exists in `badgeProgress` (current/target), so show "2 / 3 days" under locked badges in the Quests preview. Size S.

**Q6 · Clarity · Week strip legend (P6).** Day tiles get ✓ (activity saved), an outline for today, and a dim tile for future days, plus a tiny legend. Size S.

**Q7 · Bug · Leaderboard ties and empty weeks (P7).**
- **Seen:** at the start of the week everyone has 0 pts, yet the podium shows #1/#2/#3, "0 pts to pass [player]" and a "↓1" chip with no label.
- **Change (display only; ranker-quest ranking is untouched):**
  - Tied players show "Tied".
  - When nobody has points: "New week. Earn your first points to take the lead."
  - "N pts to pass" appears only when N > 0.
  - The movement chip is announced as "Down 1 since last week".
- **Size:** S–M.

**Q8 · Bug (tests) · chat-pages coverage for `/quests/personal`.** The backend test fails today because that page has no chat knowledge entry. Add the entry. Size S.

---

## Order of work

1. **Bugs:** X1, X2, Q7, Q8, D6 (per question 4).
2. **Clarity:** C2, C3, C4, D2, D4, Q2, Q5, Q6, Q4, S2, D1 (with Step 0).
3. **Redesign:** S1, C1, Q3, Q1, D3, D5, C5.
4. **Release:** bump to 1.9.0 with What's New, push (deploys), build the APK, install it on the phone and do a full phone pass.

**Estimate:**
- Bugs + Clarity: about 1–1.5 days.
- Redesigns: about 2–3 days.
- All: about 3–4 days of work.

**Testing:**
- Backend and frontend unit tests.
- One Playwright spec per area.
- A phone pass on every changed screen, with screenshots.

## Questions for you

1. **Leaderboard admin:** should the Administrator account appear on the leaderboard, or be left out?
2. **Weights:** Today currently shows each exercise in the unit you last used (kg or lbs), so a day can mix them. Keep that, or add a "Show weights in" setting (kg / lbs) that converts everything for display? Saved data stays in kg either way.
3. **Centre "+" button:** add a "+" to the bottom nav (P1, like Bitalyze)? It touches every screen; S1 already gives Scan a single Add button without it.
4. **"How serious are you?":** remove it (recommended) or make it control weekly-challenge difficulty?

## Follow-up review

The on-device Bitalyze review and what 1.9.0 adopts from it are in `Bitalyze-App-Review-1.9.md`.
