# Rep counter v3 (December 2026)

Commands: `ml/scripts/80_extract_raw.py` (landmarks) and `ml/scripts/81_benchmark.py` (score).
"Within 1" is the share of sets whose count is at most one rep off.

## Independent clips: RepCount-A validation, 113 clips, 7 exercises

Local evaluation only. No threshold was tuned to these scores, but their failures were used to diagnose
landmark jumps, so they are no longer fully blind. The RepCount test split has not been opened.

| Engine | Landmarks | Within 1 | Mean error (reps) |
|---|---|---:|---:|
| 1.9.8 engine | lite | 35% | 8.41 |
| v3 | lite | 53% | 3.37 |
| v3 | **full** | 52% | **2.81** |
| v3 | heavy | 50% | 4.37 |

The gate of 70% within 1 is **not met**. Counts must be confirmed by the user before a set is saved.

## Development clips: PushUpBench, 52 mapped clips (CC-BY-4.0)

73% within 1, mean error 1.77. Settings were chosen here.

## Framing

| Crop | Whole body | Cropped |
|---|---:|---:|
| Upper body only (38 clips) | 45% | 53% |
| Legs only (30 clips) | 80% | 17% |

The pose model finds people by head and shoulders, so leg work needs the whole body in view.

## Rejected: learned rep-phase network

`82_train_rep_phase.py`, 8,689 parameters, tested on people outside the training fold:
54% within 1 against 71% for the hand-built counter. Not shipped.

## Tilted-bar warning

At 30 degrees it fired on 2 of 13 normal bench clips (2.2 of 421 seconds). There are no clips of a
genuinely uneven bar, so its ability to catch one is unmeasured.

## Not known

- Rows, pulldowns, machine work, curls and triceps have almost no labelled clips.
- Families added in v3 (leg curl, flies, back extension, pullover and others) have no clips at all.
- Form cues have no labelled data. They are prompts, not injury protection.

## Update 2026-12-24: whole-body counting and personal range

Reported from a real phone session: good reps were called partial, and only full reps reached the log.

- Full or partial is judged against the person's own reps in the set (`fullShare` in `shared/repCycle.ts`), not a fixed joint angle.
- The total (full + partial) is what gets logged.
- For two-sided exercises every visible joint and body part votes on the total (`shared/bodyCount.ts`).
- Tracking aims for 15 fps and never drops below 10. At 5 fps the mean miss on the development clips was 3.90, against 1.42 at 15.

Share of clips within 1 rep, and mean miss. "Logged" is what the app would have saved: full reps before, the total now.

| Clips | Logged before | Logged now |
|---|---|---|
| Development, PushUpBench (52) | 63%, 3.40 | 77%, 1.42 |
| Independent, RepCount validation, lite model (113) | 52%, 3.24 | 61%, 3.07 |
| Working joint hidden: development (33 two-sided) | not counted | 79%, 1.79 |
| Working joint hidden: independent (79 two-sided) | not counted | 63%, 3.14 |

With the full model the independent score is 58%, 2.63. The 70% gate is still **not met**, so the user confirms the count before saving. Full/partial labels have no independent ground truth. Someone who does every rep equally short is counted as full.
