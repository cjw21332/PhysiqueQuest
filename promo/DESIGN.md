---
name: PhysiqueQuest Promo Site
description: Design system for the static early-access site at https://physiquequest.vercel.app (this folder).
colors:
  progress-green: "#22c55e"
  progress-hover: "#4ade80"
  mint-text: "#86efac"
  accent-teal: "#2dd4bf"
  accent-violet: "#a78bfa"
  night: "#0b0f15"
  night-raised: "#212b3b"
  steel: "#94a3b8"
  steel-muted: "#64748b"
  lede: "#b6c2d2"
  text: "#f8fafc"
typography:
  display: "Bricolage Grotesque (next/font, variable), weights 650–800"
  body: "Inter (next/font, variable), 17px / 1.6; 16px under 480px"
---

# PhysiqueQuest Promo Site

The promo site collects early-access sign-ups for the Android app in one scroll: hero → app tour → features → how early access works → FAQ → final call to action. It shares the app's palette (root [DESIGN.md](../DESIGN.md)) but is a marketing surface, so it has its own type, motion, and layout rules. The app's "no extra fonts" rule does not apply here, and nothing here applies to `frontend/` or `mobile/`.

Source: `app/page.tsx` (content), `app/site.css` (all styling), `app/Nav.tsx`, `app/Tour.tsx`, `app/Reveal.tsx`. Tokens live in `app/globals.css`.

## Design read

- **Audience:** Android users deciding whether to sideload a fitness app. They need trust (real screens, checksum, plain FAQ) as much as excitement.
- **Visual language:** dark "liquid glass" over drifting green/teal orbs, real app screenshots in a phone frame, one green action colour.
- **Dials:** visual variance 6 · motion 6 · density 4 · asset dependence 8 (real screenshots only) · brand fidelity 8.

## Colour

- Progress Green is the only action colour (early-access buttons, active tour tab, step numbers, FAQ toggles).
- The hero accent words use a green → teal → green sheen that slowly loops. This is the only gradient text.
- The orbs use green, teal and violet (`#a78bfa`, the app's violet accent) at low opacity. There is no off-palette purple.
- Body copy is Steel (`#94a3b8`). Ledes use the lighter `#b6c2d2` so they read ahead of supporting text.

## Typography

| Role | Font | Size | Weight / tracking |
|---|---|---|---|
| Hero h1 | Display | `clamp(2.75rem, 1.1rem + 4.6vw, 5.25rem)`, line-height .98 | 750, −0.045em |
| Section h2 | Display | `clamp(2.1rem, 1.3rem + 3vw, 3.6rem)`, line-height 1.02 | 750, −0.04em |
| Card / step h3 | Display | 1.25–1.3rem | 700, −0.02em |
| FAQ question, tour title | Display | 1.12rem | 650 |
| Lede | Inter | `clamp(1.08rem, 1rem + .45vw, 1.3rem)` | 400 |
| Body | Inter | 17px (16px ≤480px) | 400, line-height 1.6 |
| Eyebrow (early-access dialog only) | Inter | .78rem uppercase | 700, +0.16em, flanked by short rules |

- Headings use `text-wrap: balance`; paragraphs use `text-wrap: pretty`.
- Numbers in facts and macro chips use tabular figures.
- Sentence case for headings, except the product name.

## Layout

- Content width is 1180px. Gutters are `clamp(18px, 4vw, 48px)`. Section top padding is `clamp(88px, 11vw, 144px)`.
- Hero: two columns (copy 1.08fr, phones .92fr). It stacks and centres at 900px and below.
- Bento rows are `minmax(19rem, auto)`, so card content is never clipped.
- Breakpoints:
  - 900px: hero, tour and steps stack.
  - 760px: nav links collapse into a menu button.
  - 480px: the nav Early access pill hides (the hero CTA sits right below it, and the menu carries a Get early access item), and the CTA goes full width.
- Device frame: the screen image starts **34px** below the frame top (status-bar strip), so app content clears the rounded corners. Keep this in step with the app frame.

## Shape and depth

- Radii:
  - nav and pills: 999px
  - glass panels: 26–28px
  - final CTA: 36px
  - device: 46px
  - primary CTA: 18px
- `.pq-glass` is the single surface treatment: translucent fill, 18px backdrop blur, lit top edge. Without `backdrop-filter`, it falls back to a solid fill.
- Hover depth is a green border plus a soft green glow, never a lift. A lift would fight the reveal transforms.

## Navigation

- **Brand link:** `href="/"`. On click it scrolls to the top and calls `history.replaceState` to strip any `#section` hash. The URL is always the bare origin; never link it to `#top`.
- Section links (`#tour`, `#features`, `#install`, `#faq`) keep their hashes, so sections stay shareable.

## Early access

- Every CTA (hero, final, nav pill, menu item) opens one native `<dialog>` (`app/EarlyAccess.tsx`) via the `pq:early-access` window event; `/#early-access` opens it on load, for social links.
- The form posts first name, last name and email to `POST {NEXT_PUBLIC_API_URL}/early-access` (default: the Render API). Opening the dialog pings `/health` to wake the free-tier API.
- The dialog is fixed to the viewport centre (`inset: 0; margin: auto`, which the Tailwind reset would otherwise zero) and scrolls inside itself on short screens.
- The site has no APK link. Each invite email carries a personal link (`GET /api/early-access/download?t=…`) that the API checks against the invite before redirecting to the latest GitHub Release APK. Uninvited people also cannot create an account (backend gate, `EARLY_ACCESS_GATE`).
- The nav tightens and darkens after 12px of scroll.
- The mobile menu is a disclosure button (`aria-expanded`, Escape closes) with an opaque panel.

## Motion

Easing tokens:
- `--ease-out` = `cubic-bezier(.22, 1, .36, 1)`
- `--ease-spring` = `cubic-bezier(.34, 1.56, .64, 1)`

| Moment | Treatment |
|---|---|
| Text blocks | transitions.dev "Texts reveal": 14px rise + 4px blur, 70ms stagger (`.t-stagger-line`) |
| Cards, steps, FAQ panel | `.pq-rise`: 28px rise + scale .985 + 6px blur, 90ms stagger by position. Animates opacity/transform/filter only |
| Hero phones | Entry rise (1.1s), then a slow idle bob. The two stat chips pop in with a spring, then bob |
| Bento stories | Chat bubbles arrive in turn, podium bars grow, macro chips pop, the rep count springs in, all once the grid is revealed |
| Tour | Screen cross-fade with rise + blur; description fades up when its tab activates |
| CTA | Hover lift + light sweep; press scales to .97 |
| FAQ | Smooth height via `::details-content` + `interpolate-size` where supported; instant elsewhere |
| Page | Scroll progress bar (scroll-driven animation; hidden where unsupported); ambient orbs drift |

Rules:
- Reveals run once (an IntersectionObserver adds `.is-shown`).
- `prefers-reduced-motion` turns every animation and reveal transition off. Content still shows immediately.
- `scripting: none` shows all revealed content.
- Never put `.t-stagger-line` on a flex or grid container: it forces `display: block`. Wrap the container instead.

## Content rules

- Screens are real captures (`frontend/scripts/capture-landing-shots.mjs`). Never mock them up in CSS.
- No invented stats, testimonials or logo walls.
- `VERSION`, `SIZE` and `SHA256` in `page.tsx` are bumped on each APK release.
