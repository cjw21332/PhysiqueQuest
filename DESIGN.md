---
name: PhysiqueQuest Design System
description: "Warm off-white canvas, charcoal text, emerald for training and actions, and one colour per meaning. Familiar phone-app patterns, big type, room to breathe, one clear next step per screen."
colors:
  canvas: "#faf7f1"
  raised: "#ffffff"
  sunken: "#f1ede4"
  pressed: "#e6e0d4"
  line: "#ddd6c8"
  ink: "#1f2421"
  muted: "#5f665f"
  emerald: "#0b5d42"
  emerald-tint: "#e3eee5"
  lime: "#c4e84b"
  amber: "#8a5a00"
  amber-tint: "#f8ecd2"
  sky: "#1f6f9f"
  sky-tint: "#dfedf5"
  violet: "#6d4bc3"
  violet-tint: "#ebe5f8"
  red: "#b3372b"
  red-tint: "#fbe9e5"
  chart-carbs: "#a9bf6a"
  chart-fat: "#d98a1c"
typography:
  family: "Inter variable (bundled), system fallback"
  hero-figure: "--t-hero, clamp(2.75rem, 15vw, 3.625rem), 750, tabular"
  page-question: "--t-big, up to 2rem, 750"
  tab-title: "--t-title, 1.875rem, 750"
  section: "--t-section, 1.25rem, 650"
  body: "--t-body, 1rem"
  supporting: "--t-sub, .9375rem"
  caption: "--t-cap, .8125rem"
rounded:
  small: "--r-sm, 8px"
  control: "--r, 16px"
  card: "--r-card, 20px"
  emerald-card: "--r-lg, 26px"
  sheet: "--r-sheet, 28px"
spacing:
  gutter: "--gutter, 22px; 16px at 340px and below; 32px from 700px"
---

# PhysiqueQuest Design System

The member app is one light design. Tokens are in `frontend/app/theme.css`, shared page parts in `frontend/app/kit.css`, fields in `forms.css`, sheets and buttons in `frontend/components/sheet.css`. Each section keeps its own small stylesheet for what is unique to it.

Data truth, safety, persistence and accessibility rules also live in [.agents/rules/DESIGN.md](.agents/rules/DESIGN.md). Where that guide describes a dark palette or older layouts, this file wins.

## Principles

A training log and coach used one-handed between sets, in bright gym light.

1. **One next step.** One filled main button per screen. It is docked at the bottom when the page scrolls.
2. **Patterns people know.** Tabs at the bottom, a back arrow at the top left, lists that open a page, answers as cards.
3. **Space and size separate things.** No outlined boxes, no line between every row, no panel inside a panel, no small label above a title.
4. **Colour has a meaning.** It is never decoration and never the only sign of a state: add a word, icon or shape.
5. **Numbers say what they are.** Large, tabular, with a unit. Estimates and suggestions are named as such.
6. **Prefer the page.** A sheet or dialog is for a short choice or a real interruption.

## Navigation

| Tab | Title | Below it |
|:--|:--|:--|
| Home | Today | Notifications and their settings, Goals, Progress (Body, Lifts, Muscles, Records) |
| Coach | Coach | Today, Programs, Library, then a workout and its report |
| Scan | Food | Add food, Dietary plan, Supplement guide, Food history |
| Quests | Quests | Leaderboard (Points, Strength), Badges, Personal quests |
| Profile | Profile | Edit profile, My goal, Training, Health, Emergency contact, My exercises, Settings |

A back button says in its accessible name where it goes. An action lives in one place: a row opens the item, and the item's page holds Start, Edit and Delete.

## Colour

| Tone (`data-tone`) | Means | Text and icon | Ground |
|:--|:--|:--|:--|
| `green` | Training, main actions, selected | `--green` | `--green-light` |
| `amber` | Food, streak, goals | `--amber` | `--amber-tint` |
| `sky` | Water, emergency contact | `--sky` | `--sky-tint` |
| `violet` | Rank, badges, level | `--violet` | `--violet-tint` |
| `red` | Health, warnings, errors, destructive | `--red-text` | `--red-light` |

- Canvas `--bg`, white surfaces `--raised`, quiet controls `--soft`, text `--ink` and `--muted`. Text on any ground is at least 4.5:1.
- **Lime** only on emerald, charcoal or a photo's dark area, or as the ground of the person's own avatar. Never as text on a light ground.
- Macros are the same on every screen, ring, bar and on the lock screen: protein `--green`, carbs `--chart-carbs`, fat `--chart-fat`. Always with their names.
- Badge art and medals keep their own colours.
- There is no dark theme. The camera viewfinder and the native "Are you okay?" check are dark and the rest timer is emerald, because the task needs it.

## Type

Inter, sizes in `rem`, sentence case, tabular figures. 13px is the floor for reading text; only tab bar labels are 12px. Let a name wrap; never cut one that the person must choose by.

## Layout and devices

- Shell: `.k-screen` holds one `.k-scroll`, which holds `.k-page`, then `BottomNav`. One scroller per screen.
- Content is at most 760px wide, sign-in and setup 560px. No phone frame on large screens. Home has two columns from 760px.
- Pad with `--sat`, `--sar`, `--sab`, `--sal`. Never hard-code a status bar height.
- `useDarkTop` asks the phone for light clock icons over an emerald band, a photo or the camera, and gives them back on leaving.
- Must work at 320, 390, 430 and 768px, in landscape and with large text. At `data-large-text` (1.5 and above) rows stack and buttons wrap; a word is never split.
- Touch targets are 48px, 44px at least for chips and segments. Rows are at least 62px.

## Components

| Part | Use |
|:--|:--|
| `TabHeader` | Large title on the five tabs, up to two icon buttons, the last one Ask Phiq. It stays and shrinks while the page scrolls (not in landscape or large text). `band` puts it on emerald (Quests, Profile). Never together with `PageBar`. |
| `PageBar` | Every sub-page: back, centred title, one action. `progress` shows a bar instead of the title (setup). |
| `BottomNav` | Icon and label always. The active tab is emerald, bolder, with a light fill. |
| `.pq-button` | Fully round, like the tab bar. Main (`is-primary`), secondary (sunken), `is-light` on emerald, `is-danger` only inside a confirmation. |
| `.k-pill`, `.k-text` | A smaller action beside content; a plain text action. |
| `.k-dock` | The main button at the bottom of a page; the page fades out under it. |
| `.k-group` with `.k-row` | A white card per list, hairlines between rows that start where the words start: tone tile (`IconTile`, 36px), name, one supporting line, value or chevron. Inside a card or a sheet it stays plain. `is-pad` is a white card for one object. |
| `.k-options` with `.k-option` | One white card per answer. |
| `StatCard` | A tinted card with one fact, which opens its page. |
| `.k-tabs` | Underlined views of one page. |
| `.k-seg` | Units and periods only. |
| `.k-chip` | Filters and small choices. |
| `Ring` | Progress, in one or several parts. The caller gives the label. |
| `RulerPicker` | Age, height and weight, with a field for typing the number. |
| `Sheet` | From the bottom; `is-page` fills the phone. Title, Close, own scroller, main button in the foot. |
| `AppNotice` | One row for news or an offer. It opens on a tap, never by itself. |
| `WorkoutRoute` | Coach, Today: the workout as a path from warm-up to finish, one stop per exercise. Only the stop to do next is emerald. |
| `BodyFigure`, `BodyMap` | The flat body: today's muscles on Home, and the stand-in for the 3D body. |
| `MuscleBody` | The 3D body, on Progress, Muscles only. |

**States.** Loading (`.k-outline`, `.k-skel`) has the shape of the page. Empty (`.k-empty`) is one line and the action that fills it. A failed part (`.k-notice is-danger`) or page (`.k-message`) says what failed and offers Try again; it never shows a zero. Offline shows what the phone has and says what needs a connection.

## Charts and the body

- `components/Charts.tsx` draws every chart as plain SVG, with `lib/chartGeometry.ts` for the shapes. No chart library: a chart must cost nothing while the page scrolls. Do not add one.
- One idea ties them together: a trend is a **path**, and the latest reading is a stop on it, like the stops on the Coach page.
- Each chart answers one question, and the answer is written above it in words ("4 of 7 days near your target", "1.8 kg in 30 days"). Then the `7D 30D 90D 1Y` switch.
- A white card, hairline guides, at most four numbers, on the right. One emerald measure; quieter bars are `--chart-soft`, and only the bar that matters is full emerald with its number on it.
- `TrendLine`: points sit where their dates fall, and the curve never passes above or below what was logged. A goal close enough to share the scale is a dotted amber line.
- `Bars`: food within a tenth of the target is emerald, below it soft, above it amber; the key names them and the dotted target line. A day without data is a small dot, never a zero bar.
- `ShareBars` and `PartsBar` compare shares. No radar and no pie: bars are easier to compare.
- `Ring` has round ends and gaps. Water is eight parts, one per glass.
- A press shows the exact value and the chart's label states every value.
- The 3D body can be turned by swipe, Front and Back, or arrow keys, and a tap names a muscle. Stronger colour means more sets. It shows sets logged, never recovery.
- `three` and the model load only when the Muscles tab opens. A phone with 2 GB of memory or less, or without 3D, gets the flat drawing.

## Video review

- The footage carries only what must sit on it: the path in lime with a charcoal edge, the torso in white, a dashed straight line, and two small charcoal labels (rep, then speed or result). Everything to read is on the canvas below.
- Order: footage, controls, exercise with three figures, one thing to fix, then one rep at a time. The table of all reps is folded.
- The scrubber marks every rep, emerald or coral. The chosen rep follows the video, and Watch plays that rep and stops.
- A failed rep has an icon and a word ("Cut short"), never colour alone. A joint the camera cannot see reads "Hidden". An exercise without form checks says "Form not checked".
- While a video is read it plays small beside its progress, and the exercise question is already on screen.

## App tour

- It runs on the real screens: the page is dimmed, one part is lit, and a card explains it. The page underneath cannot be tapped. Steps are in `frontend/lib/tour.ts`; change them there when a screen changes.
- It opens by itself for accounts younger than 14 days, on Home, never in the same launch as What's New and never over a workout. Badge and notification pop-ups wait for it. Everyone can open it in Settings, App tour.
- Next and Previous on every step, Skip tour from the second step on. "Don't show this again" or finishing ends it for good on that phone; skipping without it brings it back the next time the app opens.
- The card sits below the lit part, above it when that covers less, or beside it on a wide screen. If a page does not load, the card still explains the step.
- Seven steps at most, for the main features only. One idea each, two short sentences, no lists. Android Back goes to the previous step.

## Safety controls

- "I'm okay" and "Hold 3 seconds to stop alarm" are always on screen: sticky above the safe area, at least 64px tall, in portrait, landscape, large text and with a keyboard open.
- When a safety check starts it replaces the workout, and every sheet or dialog above it closes. Nothing may cover it or make it inert.
- The stop button is solid red with a dark fill that shows the hold, and reads "Keep holding…" meanwhile. "I'm okay" is solid emerald.
- Safety text is never dimmed, animated in or shortened.
- "Are you okay?" is also spoken every 10 seconds, because someone lying still is not looking at the screen. It never vibrates: the motion sensor could take that for the person moving and cancel a real alert.
- The alarm has a pale red ground, on the web (`emergency-alarm.css`) and in the native screen (`PoseAlarmScreen.tsx`). In order: a red bell, "Emergency detected", one white card that says whether the contact was told (sending, delivered, not delivered with the reason, not sent), when it was recorded, and the stop button docked at the bottom.
- It has two readers: the lifter, and whoever hears it. The native screen also says what to do for someone who finds the phone.
- On short screens and with very large text the bell and the card's icon go first, never the words or the button. Every state is readable at 4.5:1 or more; `tests/safety-alerts.test.mjs` checks it.

## Badges

One emblem family, drawn as inline SVG by `sections/Quests Section/BadgeCrest.tsx` from `badgeCatalog.ts`. The frame's shape and metal show how hard it was, the colour and symbol what it was for, the number is the milestone.

| Rarity | Frame |
|:--|:--|
| Common | Bronze circle |
| Rare | Silver hexagon |
| Epic | Gold shield |
| Legendary | Gold star with a lime ring |

| Family | Colour | About |
|:--|:--|:--|
| Rhythm | Orange | Streaks |
| The Forge | Green | Workouts, calories, training times |
| Iron | Graphite | Lifts and records |
| Fuel | Blue | Water and food |
| Questline | Teal | Daily missions and weekly challenges |
| Ascension | Violet | Levels and rankings |
| Yours alone | Red | Plans, personal quests, goal weight |

Symbols are lucide icons. A locked badge is the same shape, flat and pale, never a padlock.

- There are no picture files. A new id needs a tier and line in `badgeMeta` and a symbol in `badgeArt`; `tests/badge-collection.test.ts` checks both.
- Names say what was done ("50 workouts", "100 kg Dominator"). `badgeMeta(id).feat` is the one line under it, in the past tense.
- The vault shows the badge and its name; a locked one also shows its progress. Rarity, description and Share are on its sheet.
- Earning one fills the screen with the family colour and the badge: name, one sentence, Share, Done or Next badge, and the next milestone of the same series.

**Share images** (`lib/shareCard.ts`, `components/ShareSheet.tsx`) are made on the device in two sizes: Story, 1080 by 1920 with the top 240px left clear, and Post, 1080 by 1350. Family colour, the frame as rings, the badge, the name, what was done, the logo. No slogans, dates, stats the person did not choose, or links. Workouts use the same layout with their sets.

## Icons and imagery

One component, `Icon` in `frontend/sections/Home/icons.tsx`, and four approved sources. Never draw an icon and never add a fifth pack.

| Where | Source | Style |
|---|---|---|
| Star rating, play and pause | Phosphor (MIT) | Regular when off, Fill when on; always the same icon |
| Tab bar, lists, forms, cards, settings, headers, admin, native screens | Lucide (ISC) | 2px stroke, 24px grid |
| Body and body-weight icons | Health Icons (CC0) | Outline, paths copied unchanged into `healthIcons.ts` |
| Gaps in the above | Tabler (MIT) | 2px stroke |

- Default size 24px; 16 to 20px beside small text. Icons take the text colour.
- Check that a name exists in the installed package before using it. `tests/icons.test.mjs` fails on an unknown name.
- Import Phosphor and native Lucide icons one by one, never from the whole package.
- `unsourced` in `icons.tsx` lists equipment that no approved library has. Those drawings stay only until the owner supplies or approves art. Do not add to the list or swap in an unrelated icon.
- Licence notices live in `frontend/public/third-party-icons.txt`.
- One line weight on a page. An icon that starts a row sits in a tone tile. No emoji, and no text character as an icon. Equipment always has a text label, and a barbell, EZ bar, trap bar, cable and Smith machine must be told apart without colour.
- Exercise media comes from the catalogue; when it fails, show the name, the target muscle and Try again. The PhysiqueQuest logo is used as supplied, on white.

## Motion

Press 100ms, tabs and sheets 200 to 260ms, progress 400ms, all ease-out. Only transform, opacity and a progress width. Motion never delays logging a set. Reduced motion removes slides and celebrations and keeps the result.

## Focus

A field shows one indicator: its own emerald border, or its wrapper's. No halo on top. Focus outlines appear for keyboard use only: `InputModality` sets `html[data-keyboard]` on Tab or arrow keys and clears it on tap.

## Behaviour that stays

- **Connection.** The toast has its own row above the page, so it covers nothing. One toast at a time: back online, sign in to sync, offline (Try again, Continue offline), slow connection, connecting. "Slow connection" appears after 6 seconds for any request except chat and photo scans and says nothing entered is lost. A 401 reads "Your session expired. Sign in again." and a 403 "You don't have permission to do that."; specific server messages are shown as written.
- **Inactivity monitoring.** It is not active in manual workouts, and the app says so wherever the setting or the emergency contact appears.
- **The lock screen card.** All four numbers are readable while the card is closed; opening it only adds the macro targets. A 48dp dial shows calories: green is eaten, the engraved ticks are what is left. The figure beside it is the largest thing on the card. Protein, carbs and fats follow in that order, each with its name, its app colour and a small gauge that fills from the bottom. If space is short the gauges go first, then the dial, never a number. Unknown values say "At least" and "66+"; after midnight the card shows the day's targets, because a zero would be a guess. Over target is a full dial, never red. Text uses the phone's own notification colours; only the marks have ours. Android 16 and newer use the system's live update instead, which stays open by itself: calories in the title, three large macros below, today's calories beside the clock.
- **On the phone.** The card makes no sound and never pops up. It is offered in one row, and its sheet says who can see it before the phone's own prompt. Notification settings show the real state: on, off, or blocked with a way to the phone's settings. See `docs/PUSH_NOTIFICATIONS.md`.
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
- Use the shared parts first. Rebuild a screen with its own class names and delete the rules it replaces; never add an override layer to `globals.css`.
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
