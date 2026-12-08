# Bitalyze app review: what PhysiqueQuest adopts (1.9.0)

Reviewed 2026-12-09 on the user's phone: Bitalyze 1.5.7, installed from Google Play (publisher Bitalyze LLC) and signed in by the user. Read-only: nothing was created, assigned, saved or bought in the Bitalyze account. Everything adopted follows `DESIGN.md` (dark palette, shared icon registry, Title Case for short labels, 44px hit areas). Bitalyze's own artwork and icons are not copied; matching items use our own line icons. Complements `Bitalyze-Feature-Spec.md`, which was built from public pages only.

## What Bitalyze shows

| Area | Bitalyze | PhysiqueQuest before 1.9.0 |
|---|---|---|
| Equipment list | Ten items, in this order: Barbell, Dumbbell, Bodyweight, Kettlebell, Cable, Machine, Smith Machine, Ez Bar, Pull Up Bar, Resistance Band. Shown as a text-only chip row in the exercise library. | Setup offered four (Full gym, Dumbbells, Resistance bands, Bodyweight only); the library filter offered seven. Smith machine was folded into Machine and EZ bar into Barbell. No pull-up bar. |
| Muscle groups | Chest, Back, Shoulders, Upper Arms, Lower Arms, Core, Upper Legs, Lower Legs, Full Body, as a chip row. | A "Body part" dropdown with raw catalog names (for example "waist"). |
| Library layout | Search, then an Equipment / Muscles / Custom switch, each opening a one-tap chip row; a Popular list below. | Search plus five dropdown filters. |
| Exercise detail | Equipment under the title; Target muscles as chips marked Primary / Secondary; How to / History tabs; Photos / Video; numbered steps; Tips; personal Notes (1,000 characters). | Title, a raw "muscles · equipment" text line, demo, numbered steps, form cues. No muscle roles, no history, no notes. |
| Workout week | Monday–Sunday rows, "Not set · Tap to assign". | Coach Today week strip and Programs (already covered). |
| Calendar | Week / Month / Year; legend Done, Missed, Rest, Today, New record; "N sessions · N kg" volume line. | Quests streak legend added in 1.9.0; Progress has its own calendar. |
| Dashboard | Streak status, this-week strip, "Muscles trained" body map from the last workout. | Home weekly card; no muscles-trained view. |

## Adopted in 1.9.0

1. **Equipment set (frontend + backend).** Setup, Me › Training preference and the library filter all use one list (`frontend/lib/equipment.ts`): Full Gym plus Bitalyze's ten, in Bitalyze's order, with our icons. Saved values from older versions keep working. Backend: Smith machine and EZ bar are their own catalog equipment (`EQUIPMENT` in `exercisedb.service.ts`), the library filter understands all ten, the planner validates them, and pull-ups, chin-ups and hanging moves need Pull-Up Bar (`PULL_UP_BAR_MOVES`). Checked against the live catalog: a Bodyweight-only Back day still has 17 bar-free movements.
2. **Library quick filters.** An Equipment / Muscles switch with one-tap chip rows above the existing dropdowns. Muscles use Bitalyze's names mapped to catalog body parts (Core = waist). Full Body is left out: the catalog has no matching body part.
3. **Exercise detail.** Primary and secondary muscle chips replace the raw text line; How to / History tabs; History lists your recent sessions of that exercise from workout history; personal notes saved on the device.

## Recorded for later

- **Notes sync (backend).** Notes are device-only in 1.9.0; give them an API like personal exercises so they follow the account.
- **Muscles trained view.** A body map of the last workout's muscles on Home or Progress.
- **Calendar views.** Week / Month / Year with a Done / Missed / Rest / Record legend and a weekly volume line on Progress.
- **Popular list.** Rank library exercises by how often members log them (needs a backend aggregate).
- **Equipment-aware swaps.** When a plan exercise needs equipment you removed, offer the nearest owned-equipment swap in place.

## Not adopted

- The centre "+" tab button (the user declined it in the 1.9.0 plan).
- Bitalyze's light theme: `DESIGN.md` and the dark-palette specs fix our palette.
- PRO gating and the paywall: PhysiqueQuest features stay free.
- The full-screen daily reminder modal: it interrupts navigation.
