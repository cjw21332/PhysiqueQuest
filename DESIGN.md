---
name: PhysiqueQuest Design System
description: "Training log: dark, bold, quiet. Oversized numbers, hairline lists, green only for actions and progress."
colors:
  progress-green: "#22c55e"
  progress-hover: "#4ade80"
  progress-tint: "#143b26"
  night: "#0b0f15"
  night-panel: "#161d27"
  night-raised: "#212b3b"
  steel-border: "#273444"
  steel: "#94a3b8"
  steel-muted: "#64748b"
  text: "#f8fafc"
  warning-coral: "#f87171"
  warning-field: "#480909"
  focus-halo: "#4ade8065"
  accent-teal: "#2dd4bf"
  accent-teal-tint: "#0b302d"
  accent-amber: "#fbbf24"
  accent-amber-tint: "#3b2914"
  accent-violet: "#a78bfa"
  accent-violet-tint: "#2a2148"
  accent-sky: "#38bdf8"
  accent-sky-tint: "#0c2a3a"
typography:
  family: "Inter, sans-serif (bundled variable font)"
  hero-figure: "--t-hero, clamp(44px, 14vw, 56px), 800, -0.045em, tabular"
  page-title: "--t-title, clamp(28px, 8.6vw, 34px), 800, -0.035em"
  sheet-title: "26px, 800, -0.03em"
  section: "--t-section, 20px, 700, -0.02em"
  body: "--t-body, 16px"
  supporting: "--t-sub, 14px"
  caption: "--t-cap, 13px; 12px is the floor"
rounded:
  small: "--r-sm, 6px (checkboxes, day buttons, code digits)"
  control: "--r, 10px (buttons, fields, chips, images)"
  sheet: "--r-sheet, 20px (top corners of bottom sheets)"
  round: "50% (avatars, radios, status dots)"
spacing:
  gutter: "--gutter, 20px; 16px at 340px and below"
  section: "24px above, 28px below"
  row: "min 60px, 12-14px block padding"
---

# PhysiqueQuest Design System

Direction approved December 22, 2026: **Training log**. It replaces the card, tint and icon-chip language of v1.6-1.9. Runtime tokens live in `frontend/app/theme.css`; behaviour rules (data truth, safety, persistence, accessibility) remain in [.agents/rules/DESIGN.md](.agents/rules/DESIGN.md). Where that guide describes older panels, pills, tints, radii or type sizes, this file wins.

## The five rules

1. **Lines, not boxes.** Sections are separated by space and one 1px `--line` hairline. No cards, tinted panels, shadows, gradients or washes. A filled surface (`--soft`) is only for fields and sheets.
2. **One large number per screen.** The figure the user came for is set at `--t-hero`, tabular, with its unit beside it in muted `--t-section`. Everything else stays at body size or below.
3. **The hairline is the progress bar.** A row's bottom rule fills with green as it completes (2-3px, square ends). No thick tracks or pill bars. Rings are kept only where they already carry data (Scan calories, rest timer).
4. **Green means act or progress.** Primary button, text action, active marker, progress fill. It is never decoration. Coral is only for errors, safety and destructive actions.
5. **Icons are naked.** Shared `Icon` set, 20-24px, `--muted`, no tile or circle behind them. Drop the icon when the label already says it. No emoji.

## Data colours

Teal, amber, violet and sky mark data only: a 6-8px dot, a thin bar or a chart mark for protein, carbohydrates, fats and water. Never as a panel, chip, button, icon tile or heading colour, and never without a text label. Badge artwork and rank medals keep their own colours inside the artwork.

## Components

- **Tab header** (`components/TabHeader.tsx`): quiet line above, `--t-title` title, text action on the right. Not sticky.
- **Sub-page header**: 60px, 44px back arrow, 17px title, hairline below, sticky.
- **Row**: label left (16px/500-600), caption under it (13px muted), value or chevron right, hairline below. Whole row is the target.
- **Stat strip**: two or three figures (24px/700) over 13px muted labels, no boxes.
- **Primary button**: 52px, `--r`, green fill, `--surface` text, 16px/700, one per view. **Secondary**: same size, hairline border, no fill. **Text action**: green 14px/600, 44px tall. **Destructive**: coral text; coral fill only inside its confirmation sheet.
- **Segmented control**: underlined tabs; the active one has ink text and a 2px green rule.
- **Chip** (filter or choice): 44px, `--r`, hairline border, muted text. Selected: green border plus 1px inset ring and ink text. Never a filled pill.
- **Checkbox / radio**: 24px at the right end of the row.
- **Field**: label above (14px/600), 52px, `--soft`, hairline, `--r`, 16px text (prevents iOS zoom), green border on focus. Error text below in coral.
- **Sheet**: every dialog rises from the bottom edge, 20px top corners, `--bg-secondary`, 26px title, left-aligned text, stacked 52px actions. No icon badge.
- **Notice**: plain muted text. A warning gets a 2px coral or amber top rule, not a filled box.
- **Empty state**: left-aligned 20px title, one line of help, the action that fills it. **Loading**: lines that match the final layout. **Error**: coral sentence plus a green Retry text action.
- **Tab bar**: flat, hairline on top, 2px green marker over the active tab, labels always visible. Tabs and order never change.
- **Phiq**: 48px flat green launcher; its sheet follows the sheet and row rules.
- **Label text** is sentence case. No uppercase eyebrows, no tracked capitals.

## Content and behaviour that stays

**Network, session and permission states.** One toast at a time from the app shell, in priority order: connected, back online, sign in to sync (session expired), offline (with Try again and Continue offline), slow connection, then reconnecting. "Slow connection" appears when any API request (except chat and photo scans, which show their own progress) runs past 6 seconds, says nothing entered is lost, and clears itself when requests finish. Framework 401/403 responses read "Your session expired. Sign in again." and "You don't have permission to do that."; specific server messages are shown as written. Denied camera access never blocks manual logging; denied notifications explain how to enable them; denied location still sends emergency alerts without a location.

**One highlight per control.** A field shows exactly one focus indicator: its own green border, or, for composite fields (`.input-wrap`, search bars), the wrapper's green border while inner controls keep their normal border. Do not add focus halos (`box-shadow` rings) on top of a green border. Focus outlines appear only during keyboard navigation: `InputModality` sets `html[data-keyboard]` on Tab or arrow keys and clears it on any tap or click, and `:root:not([data-keyboard]) :focus-visible` removes the ring after taps. These are requirements, not a claim that every existing small control already passes an accessibility audit.

Manual workout logging uses numbered expandable exercise cards with compact set rows, a weight-unit selector, and adjustable rest durations. Saved loads remain in kilograms on the server; the displayed unit and unsaved entries follow the selected unit. Keep existing workout recovery, save feedback, and safety controls available; the manual view does not display the camera preview.

Food History uses the reference's unboxed vertical layout: period pills, a prominent daily average, a compact daily bar chart with a target line, macro tracks, and expandable dated records. Use muted green bars, mint for the latest day, and Amber for days above target. Show every day in longer periods while reducing date labels to fit. Adapt the chart and tracks to the dark palette, retain readable labels and 44px filter targets, and keep the shared bottom navigation and back control.

My Dietary Plan uses the Scan shell and bottom navigation. Its segmented views show the active targets, editable goals and macro split, and a four-meal allocation. Use Night surfaces, green selection and actions, and Steel metadata. Display estimates and recorded meal totals as such; do not invent audit scores, progress, or phase end dates. AI recommendations are reviewed before saving and explain which profile data is sent to the provider.

An empty nutrition account starts with its own zero-state data and normal API-backed logging. **View sample nutrition** explicitly enters a labeled sample experience; **Start my log** returns to real logging. Sample actions remain local. Real photo selection exits sample mode. Neither an empty response nor a failed request silently selects demonstration data.

Leaderboard uses a tabbed Quests/Strength selector, period or lift filters, a three-place podium, compact ranking rows and a highlighted personal rank. Strength rankings use self-reported completed sets, clearly label estimated one-rep maximum and bodyweight-relative scores, and never present them as verified lifts or sample standings.

Quests opens with the level and streak figures, compact divided mission rows, and a four-column badge grid in the shared dark theme. Display missions, personal records, badges and streak information derived from account records; do not invent freeze or penalty data from a mockup. Personal quests are labelled by slot, not by difficulty: Quest 1 (record), Quest 2 (routine), Quest 3 (volume); a finished quest is replaced in the same slot and keeps its label, with difficulty shown as "Level N". The journal's Violet "View all" link opens Personal quests (`/quests/personal`): Violet summary tiles (finished, in progress, XP), the current quests, and finished quests newest first (latest 100 kept).

Auth forms submit with Enter, expose required fields and pending state, and retain entered values after failure. Recovery and auth outcomes use native modal dialogs, keeping background controls inert. Recovery supports Escape and restores its opener; the account-created outcome retains its explicit calibration action. Registration policy links open clearly marked, empty draft pages in new tabs pending team review.

## Motion

Press feedback 120ms, sheets and tabs 200-280ms, progress fills 500ms. Transform and opacity only, plus the width of a progress fill. Honour reduced motion.

## App icon

The launcher icon is the round logo on white (the logo's own ring colour), never on black. Android adaptive icons put the logo circle across the 72-unit visible area of the 108-unit canvas on a white background, so circle-shaped launchers show just the round logo; launchers that force their own shape (for example ColorOS rounded squares) show the logo on white. iOS requires an opaque square that the system masks, so it uses the same round logo on white.

## Do's and Don'ts

- **Do** keep 44px targets, visible focus, safe-area padding, labels and every loading, empty, offline and error state.
- **Do** reuse the tokens; a new colour needs a token here, in `theme.css` and in `tests/browser/theme-layout-helpers.mjs`.
- **Don't** add a UI kit, icon package, font or a parallel override stylesheet. Replace the old rule.
- **Don't** hide Back, Close, edit or completion controls for looks.
- **Don't** invent data, results or penalties.
- The download site keeps its own rules in [promo/DESIGN.md](promo/DESIGN.md).
