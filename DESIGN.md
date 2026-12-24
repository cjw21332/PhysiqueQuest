---
name: PhysiqueQuest Design System
description: "Daylight: warm off-white canvas, charcoal text, deep emerald actions, sparing lime progress. Calm, native-feeling, one clear next step per screen."
colors:
  canvas: "#faf7f1"
  surface-raised: "#ffffff"
  surface-sunken: "#f1ede4"
  surface-press: "#e6e0d4"
  hairline: "#ddd6c8"
  control-border: "#8b9189"
  charcoal: "#1f2421"
  charcoal-muted: "#5f665f"
  emerald: "#0b5d42"
  emerald-tint: "#e3eee5"
  lime: "#c4e84b"
  coral: "#b3372b"
  coral-tint: "#fbe9e5"
  data-teal: "#0f766e"
  data-amber: "#8a5a00"
  data-violet: "#6d4bc3"
  data-sky: "#1f6f9f"
typography:
  family: "Inter variable (bundled), system fallback"
  hero-figure: "--t-hero, clamp(2.5rem, 12vw, 3.5rem), 700, tabular"
  page-title: "--t-title, clamp(1.75rem, 7.6vw, 2.125rem), 700"
  section: "--t-section, 1.25rem, 650"
  body: "--t-body, 1rem"
  supporting: "--t-sub, .875rem"
  caption: "--t-cap, .8125rem; 12px is the floor"
rounded:
  small: "--r-sm, 8px"
  control: "--r, 14px"
  panel: "--r-lg, 22px"
  sheet: "--r-sheet, 28px"
spacing:
  gutter: "--gutter, 20px; 16px at 340px and below; 32px from 700px"
  scale: "4, 8, 12, 16, 24, 32, 48"
---

# PhysiqueQuest Design System

Direction: **Daylight**. It replaced the dark "Training log" system.

Status, December 24, 2026: every member screen uses it, including loading, error, offline and crash states. The native camera in `mobile/` still uses older dark surfaces; the alarm screens keep a dark surface in Daylight colours.

Runtime tokens live in `frontend/app/theme.css`. Data truth, safety, persistence and accessibility rules also live in [.agents/rules/DESIGN.md](.agents/rules/DESIGN.md). Where that guide describes a dark palette, older panels or older geometry, this file wins.

## Reading the product

A training log and coach for Gen Z lifters, used one-handed between sets, often with tired hands and bright gym light. It should feel like a well-made phone app: quiet chrome, plain words, and one obvious thing to do next.

- Posture: one brand look on iOS and Android, with platform behaviour (safe areas, back, text scaling, reduced motion) left alone.
- Expression 5, motion 3, density 4. The active workout runs at density 6.

## Navigation

| Tab | Title | Below it |
|:--|:--|:--|
| Home | Today | Notifications, Goals, Progress (Overview, Exercises, Muscles, Records) |
| Coach | Coach | Today, Programs, Library, then a workout and its report |
| Scan | Nutrition | Add food, Dietary plan, Supplement guide, Food history |
| Quests | Quests | Leaderboard (Quests, Strength), Badges, Personal quests |
| Profile | Profile | Personal data, Goals, Training, Health, Emergency contact, My exercises, Feedback |

A back button names the tab or page it returns to, in the same words as that page's title. An action lives in one place: a list row opens the item, and the item's page holds Start, Edit and Delete. Progress tabs open on what was trained last instead of an empty picker.

## Principles

1. **One next step.** Each screen has a single filled primary action. Everything else is a row, a quiet button or a text action.
2. **Hierarchy follows the job.** Home leads with today's action, the workout leads with the set in front of you, Scan leads with ways to log. Do not reuse one layout everywhere.
3. **Group with space first.** Use space and a hairline before a container. A panel marks one distinct object, never every section. No nested panels.
4. **Numbers say what they are.** Real metrics are large, tabular and carry a unit. Estimated and suggested values are named as such.
5. **State is never colour alone.** Pair colour with a word, icon or shape.

## Colour

| Role | Token | Use |
|:--|:--|:--|
| Canvas | `--bg`, `--surface` | Page background |
| Raised | `--raised` | Panels, sheets, tab bar |
| Sunken | `--soft` | Fields, segmented controls, quiet buttons |
| Text | `--ink`, `--muted` | Primary and supporting text |
| Action | `--green` with `--on-green` | Primary buttons, links, selected state, progress on canvas |
| Tint | `--green-light` | Selected row, logged set |
| Progress accent | `--lime` | See the lime rule |
| Danger | `--red-text`, `--red-light` | Errors, safety, destructive |
| Macros | `--green`, `--chart-carbs`, `--chart-fat` | Protein, carbohydrate, fat, on every screen |
| Chart remainder | `--chart-rest` | Everything else in a stacked bar |
| Water | `--sky` | Water only |

**The lime rule.** Lime has 1.3:1 contrast on the canvas and 5.6:1 on emerald. It may only appear on an emerald or charcoal surface, always beside a text value. Progress on the canvas is emerald on a sunken track. Lime is never text on a light surface, a button or a decoration.

Data colours mark a dot, bar or chart series and always have a label. Badge art and rank medals keep their own colours inside the artwork.

There is one theme. It does not follow the operating system's dark setting. Native camera viewfinders and the alarm keep dark surfaces, because that is what the task needs.

## Type

Inter, already bundled. Sizes are in `rem` so OS text scaling works. Weights: 700 for titles and figures, 650 for section heads and buttons, 500 for labels, 400 for body. Sentence case everywhere. No tracked capitals and no eyebrow labels above titles. Figures use `font-variant-numeric: tabular-nums`. Never truncate a name the user needs to choose correctly; let it wrap.

## Layout and devices

- Fill the width. Content uses `--gutter` insets, with a 720px reading measure from 760px up. Forms use 560px. No phone-shaped frame on large screens.
- From 760px wide, Home and other dashboards become two columns: the next action and the week on the left, details on the right.
- Landscape phones keep the header and primary action reachable; content scrolls beneath.
- Pad with `--sat`, `--sar`, `--sab` and `--sal`. Never hard-code a status bar height.
- At `data-large-text` (1.5 and above), rows stack and buttons wrap. Nothing becomes a fixed height. A word is never split: headers send their action to a second line, segments wrap, and tab columns follow their label. Only the seven-day strips and initials stop growing early.
- Touch targets are 48px. 44px is the floor for compact, repeated controls.

## Components

- **Tab bar**: Home, Coach, Scan, Quests, Profile. Icon and label always visible. The active tab has the filled icon in emerald on a tint capsule and a bold label.
- **Tab header**: title at `--t-title`, then up to two text actions on the right, one of them Ask Phiq. There is no floating chat button.
- **Sub-page header**: 56px, back arrow, title, sticky.
- **Primary button**: 54px, `--r`, emerald with cream text. One per view. **Secondary**: same size, sunken fill, charcoal text. **Text action**: emerald, 48px tall. **Destructive**: coral text; coral fill only inside its confirmation.
- **Next-action panel**: emerald, `--r-lg`, cream text, lime progress and a cream button. One per app area, on Home. It is the only coloured panel.
- **Week strip**: seven columns, each with a day letter and a mark: filled with a check for trained, ring for planned, dot for rest. Today is underlined. A text summary states the count.
- **Row**: label, caption, value or chevron; at least 56px; hairline between rows, none after the last.
- **Metric**: figure, unit, label, then a bar if there is a target.
- **Segmented control**: sunken track with a raised selected segment. For views of one screen, never page anchors.
- **Filter chip**: 44px, border; selected is emerald tint, emerald border and a check.
- **Field**: visible label, 52px, sunken fill, 16px text. Error sits under its field with an icon and says how to fix it.
- **Sheet**: rises from the bottom, `--r-sheet` top corners, visible title and Close, scrolls inside, stays above the keyboard. From 760px it centres.
- **Set row** (active workout): set number, weight, reps, Done. *Suggested* values are muted with a dashed underline. *Edited* values are charcoal. *Logged* rows have an emerald tint and a filled check. Warm-up sets sit in their own group labelled Warm-up.
- **Rest bar**: docked at the bottom of the workout, never a blocking dialog. Shows time left, +1 min and End rest.
- **Notice** (`.k-notice`): a sentence, with its one action at the end of the line. `is-danger` is coral tint with coral text.
- **Empty** (`.k-empty`): title, one line, the action that fills it. **Loading** (`.k-outline`, `.k-skel`): shapes that match the final layout.
- **Failed screen** (`.k-message`, `ProfileLoadState`): what failed, what was kept, Try again. The tab bar stays. A failed load never shows a zero, "not ranked" or "add your first": hide the figure instead.

## Charts

- `components/chartMarks.tsx` is the only file that imports `react-gifted-charts`. Screens use `components/Charts.tsx`: `TrendLine`, `Bars`, `MultiLine`, `Spark`, `Donut`, `Radar`.
- Each chart has one headline figure, the change from the previous period and the `7D 30D 90D 1Y` switch.
- One emerald series and at most muted tones beside it. Dashed horizontal guides, no box, no vertical grid. Axis numbers are short (`12.4k`) and tabular.
- Press or hover shows the exact value. The chart's accessible label states every value.
- Gaps stay gaps: a day without a lift has no strength point. Volume and set counts are zero on rest days.
- Lines are drawn with `lineSegments`. Without it the library animates every new line from a built-in demo path, which shows a trend that is not in the data.
- `components/BodyMap.tsx` draws the `react-native-body-highlighter` artwork, light to dark in emerald. It shows sets logged and never claims recovery or fatigue.

## Video review

- The footage carries only what must sit on it: the path in lime with a charcoal edge, the torso in white, a dashed straight line, and two small charcoal labels (rep, then speed or result). Everything to read is on the canvas below.
- Order: footage, controls, exercise with three figures, one thing to fix, then one rep at a time. The table of all reps is folded.
- The scrubber marks every rep, emerald or coral. The chosen rep follows the video, and Watch plays that rep and stops.
- A failed rep has an icon and a word ("Cut short"), never colour alone. A joint the camera cannot see reads "Hidden". An exercise without form checks says "Form not checked".
- While a video is read it plays small beside its progress, and the exercise question is already on screen.

## App tour

- It runs on the real screens: the page is dimmed, one part is lit, and a card explains it. The page underneath cannot be tapped. Steps are in `frontend/lib/tour.ts`; change them there when a screen changes.
- It opens by itself for accounts younger than 14 days, on Home, never in the same launch as What's New and never over a workout. Badge and notification pop-ups wait for it. Everyone can open it in Profile, App tour.
- Next and Previous on every step, Skip tour from the second step on. "Don't show this again" or finishing ends it for good on that phone; skipping without it brings it back the next time the app opens.
- The card sits below the lit part, above it when that covers less, or beside it on a wide screen. If a page does not load, the card still explains the step.
- Seven steps at most, for the main features only. One idea each, two short sentences, no lists. Android Back goes to the previous step.

## Safety controls

- "I'm okay" and "Hold to stop alarm" are always on screen: sticky above the safe area, at least 64px tall, in portrait, landscape, large text and with a keyboard open.
- When a safety check starts it replaces the workout, and every sheet or dialog above it closes. Nothing may cover it or make it inert.
- "Hold to stop alarm" is solid red with a dark fill that shows the hold. "I'm okay" is solid emerald.
- Safety text is never dimmed, animated in or shortened.
- "Are you okay?" is also spoken every 10 seconds, because someone lying still is not looking at the screen. It never vibrates: the motion sensor could take that for the person moving and cancel a real alert.
- The alarm screen is written for two readers: the lifter, and whoever hears it. It says whether the contact was reached, and what to do for the person, in that order.

## Badges

Each badge is a small enamel medal: raised metal lines around flat colour, like a real pin. The outline says which family it belongs to, the metal says how rare it is, and every picture is its own.

| Family | Outline | Colour | About |
|:--|:--|:--|:--|
| Rhythm | Circle | Ember red | Streaks. One flame that grows from a match to the sun |
| The Forge | Shield | Forest | Workouts finished |
| Iron | Hexagon | Night blue | Lifts and records |
| Fuel | Drop | Deep teal | Food and water |
| Questline | Rosette | Brown leather | Finished quests, told as a journey |
| Ascension | Arch | Navy | Levels and rankings |
| Yours alone | Diamond | Plum | Personal quests |

Metal: copper is common, silver is rare, gold is epic, gold with mother-of-pearl is legendary. A locked badge is a blank pressing of the same medal, never a padlock.

- Art lives in `frontend/scripts/badges/art.mjs`, the lighting in `enamel.py`. From `frontend/`: `node --no-warnings scripts/badges/raster.mjs ../output/redesign/br all 1536`, then `python scripts/badges/enamel.py ../output/redesign/br public/badges 1024`.
- Every id needs three files: `<id>.webp` (1024), `<id>-s.webp` (288) and `<id>-locked.webp` (400). `tests/badge-collection.test.ts` checks that they exist.
- Names say what was done ("50 workouts", "100 kg Dominator"). `badgeMeta(id).feat` is the one line under it, in the past tense.
- The vault shows the medal and its name; a locked one also shows its progress. Rarity, description and Share are on its sheet.
- Earning one fills the screen with the family colour, rings in the badge's own outline, and the medal. Share, Done, or Next badge.

**Share images** (`lib/shareCard.ts`, `components/ShareSheet.tsx`) are made on the device in two sizes: Story, 1080 by 1920 with the top 240px left clear, and Post, 1080 by 1350. Family colour, the outline as rings, the medal, the name, what was done, the logo. No slogans, dates, stats the person did not choose, or links. Workouts use the same layout with their sets.

## Icons and imagery

One component, `Icon` in `frontend/sections/Home/icons.tsx`, and four approved sources. Never draw an icon and never add a fifth pack.

| Where | Source | Style |
|---|---|---|
| Tab bar, star rating, play and pause | Phosphor (MIT) | Regular when off, Fill when on; always the same icon |
| Lists, forms, cards, settings, headers, admin, native screens | Lucide (ISC) | 2px stroke, 24px grid |
| Food, body and body-weight icons | Health Icons (CC0) | Outline, paths copied unchanged into `healthIcons.ts` |
| Gaps in the above | Tabler (MIT) | 2px stroke |

- Default size 24px; 16 to 20px beside small text. Icons take the text colour.
- Check that a name exists in the installed package before using it. `tests/icons.test.mjs` fails on an unknown name.
- Import Phosphor and native Lucide icons one by one, never from the whole package.
- `unsourced` in `icons.tsx` lists equipment that no approved library has. Those drawings stay only until the owner supplies or approves art. Do not add to the list or swap in an unrelated icon.
- Licence notices live in `frontend/public/third-party-icons.txt`.
- No tinted tile behind row icons. No emoji. Equipment always has a text label, and a barbell, EZ bar, trap bar, cable and Smith machine must be told apart without colour.
- Exercise media comes from the catalogue; when it fails, show the name, the target muscle and Try again. The PhysiqueQuest logo is used as supplied, on white.

## Motion

Press 100ms, tabs and sheets 200 to 260ms, progress 400ms, all ease-out. Only transform, opacity and a progress width. Motion never delays logging a set. Reduced motion removes slides and celebrations and keeps the result.

## Focus

A field shows one indicator: its own emerald border, or its wrapper's. No halo on top. Focus outlines appear for keyboard use only: `InputModality` sets `html[data-keyboard]` on Tab or arrow keys and clears it on tap.

## Behaviour that stays

- **Connection.** The toast sits below the header, so Back always works. One toast at a time: connected, back online, sign in to sync, offline (Try again, Continue offline), slow connection, reconnecting. "Slow connection" appears after 6 seconds for any request except chat and photo scans and says nothing entered is lost. A 401 reads "Your session expired. Sign in again." and a 403 "You don't have permission to do that."; specific server messages are shown as written.
- **Inactivity monitoring.** It is not active in manual workouts, and the app says so wherever the setting or the emergency contact appears.
- **The lock screen card.** All four numbers are readable while the card is closed; opening it only adds the macro targets. A 48dp dial shows calories: green is eaten, the engraved ticks are what is left. The figure beside it is the largest thing on the card. Protein, carbs and fats follow in that order, each with its name, its app colour and a small gauge that fills from the bottom. If space is short the gauges go first, then the dial, never a number. Unknown values say "At least" and "66+"; after midnight the card shows the day's targets, because a zero would be a guess. Over target is a full dial, never red. Text uses the phone's own notification colours; only the marks have ours, one set for light and one for dark. Android 16 and newer use the system's live update instead, which stays open by itself: calories in the title, three large macros below, today's calories beside the clock.
- **On the phone.** The card makes no sound and never pops up. It is offered once, in plain words that say who can see it, before the phone's own prompt. The Notifications page shows the real state: on, off, or blocked with a way to the phone's settings. See `docs/PUSH_NOTIFICATIONS.md`.
- **Permissions.** Ask only at the feature that needs it. Denied camera never blocks manual logging. Denied notifications explain how to enable them. Denied location still sends an emergency alert without a location.
- **Workout.** Loads are stored in kilograms; the chosen unit is display only. Keep draft recovery, save feedback and conflict handling. The manual view does not show the camera.
- **Nutrition.** An empty account starts at zero. "View sample nutrition" is explicit and "Start my log" leaves it. A failed request never shows sample data. Show every day in long periods while thinning date labels.
- **Dietary plan.** Estimates and logged totals are labelled. AI recommendations are reviewed before saving and say which profile data is sent.
- **Leaderboard.** Quests and Strength stay separate. Only people with points or a lift get a place; the podium needs three of them, and the rest are counted in one line. A movement arrow appears only when the place changed. Strength uses self-reported sets with an estimated one-rep maximum, never presented as verified.
- **Quests.** Missions, records, badges and streaks come from account records. Personal quests keep their order (record, routine, volume); a finished quest is replaced in the same place.
- **Auth.** Forms submit with Enter and keep values after failure. Recovery and outcomes use native modal dialogs, support Escape and restore focus. Policy links open in new tabs.
- **Phiq.** Saved-data access is off by default and explicit.

## App icon

The round logo on white, never on black. Android adaptive icons place the logo circle across the 72-unit visible area of the 108-unit canvas on white. iOS uses the same logo on an opaque white square.

## Admin console

`frontend/app/admin`, used by one person on a computer or a phone. Same colours and type as the app, at desk density. All styles are in `admin.css` under `.adm-root`; shared parts are in `ui.tsx`.

- **People come first.** Overview opens with what needs the admin, safety alerts before anything else, then the figures. When nothing does, it says so.
- **Early access is a way in:** waiting, invited, in the app, turned off. One bar shows how many people are at each step, and the steps are the filter. The server works out the step (`EarlyAccessService.list`), longest wait first.
- **Emails are deliberate.** One invite is one press. Several ask first, list every name, go out one at a time and can be stopped. An email that was not sent is always named, with a way to send it again.
- **Ask before taking access away,** in a question that says what happens to the person. Never `window.confirm`.
- **Colour:** emerald side menu, lime only on emerald or ink, and as the ground of the sign-in page. State is a dot with a word.
- **A failed load never shows a zero.**
- Tests use `tests/browser/admin-fixture.mjs`: made-up people, no server, no email.

## Launch film

Opening the app loads the bar. The app icon is a medal; it is tossed like a coin, three plates drop onto a steel post, and the medal threads back on and locks upright. Its ring lights, then daylight opens into the app's own background. 3.2 seconds, with its own sound.

- **It hides the wait.** On Android it plays natively from the first moment, over the loading app (`IntroOverlay.kt`), so on most phones it takes the place of a blank screen. A faster phone still gets the 3.2 seconds, unless the person skips. If the app is not ready the locked medal's ring breathes; as soon as the page the person will use is on screen, the film leaves. It always leaves: after 6 seconds of waiting, on an error, and when the person looks away.
- **It never stands in the way.** "Skip intro" is there from the start. It plays every time the app opens, also from an alert or a link and with animations off (owner's decision, December 23, 2026). "I'm okay" and the alarm belong to an open workout and are never reached through it.
- **No cut.** The phone's start screen shows the film's first picture at the same size.
- **Look.** Real materials only: brushed and polished steel, hard enamel, rubber, chalk. The logo is traced from `frontend/media/logo.jpg`, given height, and never redrawn. Green ring light is the one glow. Each landing is felt as a light vibration, if the phone allows touch feedback.
- **Sound.** A real gym and no music (owner's choice, December 24, 2026): a coin's ring, three iron plates that land heavier each time and rattle, thread ticks, a steel lock that rings on, and a breath of air into daylight. All made by `mobile/intro/sound.py`, which reads its moments from `intro.py`; no samples. `IntroSound.kt` starts it from the film's own position. Silent or vibrate means no sound, Do Not Disturb follows Android's own media rule, it never plays over music, and Skip fades it.
- **Making it.** `python mobile/intro/prepare.py`, then Blender with `mobile/intro/intro.py` (once with `--only ring`), then `mobile/intro/finish.py film` and `start`, then `mobile/intro/sound.py mobile/android/app/src/main/res/raw`. Everything is built by those scripts; nothing is downloaded. `mobile/intro.test.mjs` keeps the player and the film in step.
- iPhone and Expo Go show the earlier drawn intro (`BrandIntro.tsx`).

## Rules for changes

- Reuse tokens. A new colour needs an entry here, in `theme.css` and in `frontend/tests/browser/theme-layout-helpers.mjs`.
- Rebuild a screen with its own class names and delete the rules it replaces. Do not add another override layer to `globals.css`.
- Do not add a UI kit, another icon source or a font.
- Do not hide Back, Close, edit or completion controls for looks.
- Do not invent data, results or penalties.
- The admin console and the download site ([promo/DESIGN.md](promo/DESIGN.md)) keep their own styles.

## Welcome artwork

- Use real photos, not drawn people or food. First slide: `frontend/public/welcome/gym.webp`, a gym photo by Donovan Valdivia (https://unsplash.com/photos/man-in-black-t-shirt-carrying-barbell-ZW_TNzH1KiA).
- Second slide: `food.webp`, a photo by fariz albar (https://unsplash.com/photos/a-plate-of-food-with-rice-fried-egg-and-fried-chicken-c00mHdiHsgQ). Both are free under the Unsplash License, including commercial use; no Unsplash+ images.
- Every picture fills the whole frame. Words sit on a solid emerald panel over its bottom edge, never straight on the photo.
- Last three slides: real app screens in `frontend/public/welcome/`, captured on made-up data. Recapture them whenever the workout, Phiq or the badge vault changes.
- The tour moves on every 4 seconds, and on a tap, a swipe or mouse hover, then loops from 5 back to 1. With reduced motion it changes without sliding. Describe scan results as estimates.

## Words

Show only what a person needs for the next action on this screen.

- Say what the button does. Use the same word through a flow: "Try again", never also "Retry". Keep "Working set", "Suggested", "Logged", "Skipped", "Estimate".
- No filler, no exclamation marks, no guilt about streaks. Do not call an estimate a measurement.
- No dashes in place of a value: leave the line out. Ranges read "3 to 5 g". Dates read "Dec 23". Equal sets read "4 × 8 at 60 kg".

- One heading per section. No eyebrow or kicker above it, and no subtitle that repeats it.
- Remove intros, tips and descriptions of how the app works. If a control needs explaining, rename it.
- State a fact once per screen. Hide zero-value counts and rows that say nothing has happened, unless that is the screen's empty state.
- Helper text is one short sentence, and only where a mistake is likely.
- An empty state is one line and one action.
- Always keep: safety and alarm wording, consent and privacy, legal text, medical and estimate labels, units, field errors, failure messages with their retry, consequences in confirmations, licence credits, and accessible names.
