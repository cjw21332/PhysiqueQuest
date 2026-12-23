---
name: PhysiqueQuest Early Access Site
description: Design rules for the static site at https://physiquequest.vercel.app (this folder).
colors:
  canvas: "#faf7f1"
  paper: "#ffffff"
  ink: "#1f2421"
  quiet: "#565d57"
  emerald: "#0b5d42"
  lime: "#c4e84b"
typography:
  family: "Archivo (next/font, variable weight and width)"
  headings: "width 125, weight 780 to 850"
  body: "width 100, weight 400, 17px / 1.6"
---

# PhysiqueQuest Early Access Site

One job: a person with an Android phone understands the app and asks for an invitation.

## The idea

**It all adds up.** A bar is loaded while the page scrolls: training, food, the days you showed up, then the medal that locks them on. That bar is the one bold thing here. Everything around it stays quiet: no glows, glass, gradients, floating chips, or things that fade up as they enter.

Page order: the bar (`app/Stage.tsx`), training, food, badges (`app/Badges.tsx`), questions, sign-up (`app/EarlyAccess.tsx`). All styling is in `app/site.css`.

## Rules

- **Colour** follows the app's Daylight palette (root [DESIGN.md](../DESIGN.md)). Emerald is the action. Lime appears as a ground once, behind the sign-up, where the button is ink. One coloured section between two light ones.
- **Type** is one family. Wide and heavy it looks like lettering cast into a plate, so only headings and names use it. Sentence case, no labels above headings, no single word in another colour.
- **Pictures are real.** App screens are captures of the current app with made-up data (`scripts/capture.mjs`). Badges are the app's own (`scripts/badges.mjs`, which also writes `app/badges.json`). The 3D bar uses the models of the app's launch film. Never draw an app screen in CSS.
- **Words** say what the app does. No invented numbers, quotes or logos. Food values are called estimates. No download link and no promised date. Camera rep counting is not mentioned: members cannot open it yet.
- **The button** is "Request early access" everywhere and leads to `#early-access`, the form on this page.

## The moving bar

- `scripts/bar.py` renders 84 transparent frames for wide screens and 84 for upright ones: 21 for each plate, 21 for the medal. `scripts/bar-frames.py` packs them. The step in `Stage.tsx` (`COUNT`, 21) must match.
- The first step unloads the full bar, each later step adds a part and rests, so the words can be read. A plate only appears once it is clear of the words (the mask on the canvas).
- The full bar is an ordinary picture first, so the page is complete before any script runs. Frames arrive in the order that matters; the nearest one stands in for a missing one. Once every fourth one is here the bar plays by itself: it empties, then loads again. Any scroll takes over.
- It runs for everyone, whatever the device's motion or data settings say (owner's decision, December 23, 2026). Without scripts the steps are a plain list.

## Sign-up

The form posts first name, last name and email to `POST {NEXT_PUBLIC_API_URL}/early-access` (default: the Render API). When it scrolls into view the page pings `/health`, because the API sleeps. The invitation email carries a personal download link that the API checks.

## Refreshing after an app release

1. Demo server on port 3000, then `node promo/scripts/capture.mjs` and `node promo/scripts/badges.mjs`.
2. `public/app/lock-card.webp` is cropped by hand from a phone capture with made-up data.
3. `node promo/scripts/make-og.mjs` if the first screen changed.
