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

Direction: **Daylight**. It replaces the dark "Training log" system of 1.9.6.

Status, December 22, 2026: tokens and shared components are being introduced with Welcome, Home and the active workout. Other screens follow after the user approves the direction, so until then some of them only inherit the new colours.

Runtime tokens live in `frontend/app/theme.css`. Data truth, safety, persistence and accessibility rules also live in [.agents/rules/DESIGN.md](.agents/rules/DESIGN.md). Where that guide describes a dark palette, older panels or older geometry, this file wins.

## Reading the product

A training log and coach for Gen Z lifters, used one-handed between sets, often with tired hands and bright gym light. It should feel like a well-made phone app: quiet chrome, plain words, and one obvious thing to do next.

- Posture: one brand look on iOS and Android, with platform behaviour (safe areas, back, text scaling, reduced motion) left alone.
- Expression 5, motion 3, density 4. The active workout runs at density 6.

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
- At `data-large-text` (1.5 and above), rows stack and buttons wrap. Nothing becomes a fixed height.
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
- **Notice**: icon, sentence, action. **Empty**: title, one line, the action that fills it. **Loading**: shapes that match the final layout. **Error**: what failed, what was kept, Try again.

## Charts

- `components/chartMarks.tsx` is the only file that imports `react-gifted-charts`. Screens use `components/Charts.tsx`: `TrendLine`, `Bars`, `MultiLine`, `Spark`, `Donut`, `Radar`.
- Each chart has one headline figure, the change from the previous period and the `7D 30D 90D 1Y` switch.
- One emerald series and at most muted tones beside it. Dashed horizontal guides, no box, no vertical grid. Axis numbers are short (`12.4k`) and tabular.
- Press or hover shows the exact value. The chart's accessible label states every value.
- Gaps stay gaps: a day without a lift has no strength point. Volume and set counts are zero on rest days.
- `components/BodyMap.tsx` draws the `react-native-body-highlighter` artwork, light to dark in emerald. It shows sets logged and never claims recovery or fatigue.

## Safety controls

- "I'm okay" and "Hold to stop alarm" are always on screen: sticky above the safe area, at least 64px tall, in portrait, landscape, large text and with a keyboard open.
- When a safety check starts it replaces the workout, and every sheet or dialog above it closes. Nothing may cover it or make it inert.
- "Hold to stop alarm" is solid red with a dark fill that shows the hold. "I'm okay" is solid emerald.
- Safety text is never dimmed, animated in or shortened.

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

## Words

Say what the button does. Use the same word through a flow. Keep: "Working set", "Suggested", "Logged", "Skipped", "Estimate". No filler, no exclamation marks, no guilt about streaks. Do not call an estimate a measurement.

## Behaviour that stays

- **Connection.** One toast at a time: connected, back online, sign in to sync, offline (Try again, Continue offline), slow connection, reconnecting. "Slow connection" appears after 6 seconds for any request except chat and photo scans and says nothing entered is lost. A 401 reads "Your session expired. Sign in again." and a 403 "You don't have permission to do that."; specific server messages are shown as written.
- **Permissions.** Ask only at the feature that needs it. Denied camera never blocks manual logging. Denied notifications explain how to enable them. Denied location still sends an emergency alert without a location.
- **Workout.** Loads are stored in kilograms; the chosen unit is display only. Keep draft recovery, save feedback and conflict handling. The manual view does not show the camera.
- **Nutrition.** An empty account starts at zero. "View sample nutrition" is explicit and "Start my log" leaves it. A failed request never shows sample data. Show every day in long periods while thinning date labels.
- **Dietary plan.** Estimates and logged totals are labelled. AI recommendations are reviewed before saving and say which profile data is sent.
- **Leaderboard.** Quests and Strength stay separate. Strength uses self-reported sets with an estimated one-rep maximum, never presented as verified.
- **Quests.** Missions, records, badges and streaks come from account records. Personal quests are labelled by slot (record, routine, volume); a finished quest is replaced in the same slot and keeps its label.
- **Auth.** Forms submit with Enter and keep values after failure. Recovery and outcomes use native modal dialogs, support Escape and restore focus. Policy links open in new tabs.
- **Phiq.** Saved-data access is off by default and explicit.

## App icon

The round logo on white, never on black. Android adaptive icons place the logo circle across the 72-unit visible area of the 108-unit canvas on white. iOS uses the same logo on an opaque white square.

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

- One heading per section. No eyebrow or kicker above it, and no subtitle that repeats it.
- Remove intros, tips and descriptions of how the app works. If a control needs explaining, rename it.
- State a fact once per screen. Hide zero-value counts and rows that say nothing has happened, unless that is the screen's empty state.
- Helper text is one short sentence, and only where a mistake is likely.
- An empty state is one line and one action.
- Always keep: safety and alarm wording, consent and privacy, legal text, medical and estimate labels, units, field errors, failure messages with their retry, consequences in confirmations, licence credits, and accessible names.
