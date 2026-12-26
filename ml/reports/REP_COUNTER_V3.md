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

## Update 2026-12-24 (evening): a real phone set of rows

Reported: 20 dumbbell bent-over rows counted as 19 total, 14 full. The camera flickered, the number moved up and down, and counting
seemed to need the whole body.

| Cause | Fix |
|---|---|
| The app asked the pose model for 3 people. On ten clips that was 1.8x slower, about twice as shaky, and mistook the person for someone else more often. | One person. The benchmark already used one, so earlier scores did not describe the phone. |
| A notice under the camera resized it, and Android restarts the camera on every resize | Notice sits on top of the camera |
| Every rep re-judged the set, so the total went down in 26 of 52 and 62 of 113 clips | Shown and saved numbers only go up, one at a time: 0 of 165 clips go down |
| A lost hand or a shifted reading restarted the 3 second countdown | Short gaps keep the countdown; a running set resumes without one |
| Rows hide the hands, so the elbow angle is unreadable | Elbow travel counts too; arm exercises need one shoulder and elbow in view |
| One poorly seen joint decided full or partial | Most of the steady signals have to agree that a rep was short |

| Clips | Before | After |
|---|---|---|
| Development (52) | 77%, 1.42 | 77%, 1.35 |
| Independent, lite (113) | 61%, 3.07 | 60%, 2.87 |
| Row demo loops, whole body (5) | 40%, 2.60 | 60%, 1.20 |
| Row demo loops, cut at the waist (5) | 40%, 3.60 | 100%, 0.80 |

The row loops are animated demos repeated 12 times, not people training. They were used while choosing the fix, so they show direction, not accuracy.
On loops with three deliberately half-height rows, the counter missed most of the half reps or called them full: telling partial rows apart is still weak.
Following one person means a passer-by can take over the tracking if the user leaves the picture. The 70% gate is still **not met**.

### Checked on the phone (HONOR X8c, Snapdragon 685), with a recorded 10-rep pull-up clip played into the live tracker

- The phone was hot (fast cores capped from 2.8 to 1.3 to 1.8 GHz) with another app using one or more cores. The light model took 125 to 415 ms a frame, so 2 to 6 frames a second.
- Raising the tracker's thread priority or using the graphics chip did not make it faster. The library is unchanged.
- At 4 to 5 frames a second strength exercises score the same as at 15 (independent clips: 60 to 61% within 1). Fast moves do not: development clips drop from 77% to 60 to 67%.
- The tracker now uses only the light model. Trying the full one first cost a camera restart and the first reps of the set.
- Result on that clip: 6 of 10 before this, 10 of 10 after, all full. One clip, not a measure of accuracy.

### Stillness check ("Are you okay?") and reps while still

Found on the emulator: a frozen picture kept adding reps, and the check did not appear. Hidden joints are guesses that wander even in a still picture.
The old check also needed a hip in view, so a set filmed from the waist up looked motionless.
`shared/bodyMotion.ts` now judges movement from clearly seen joints only. A rep needs real movement, and for the check a counted rep stands in for movement for at most three times the stillness window.

Simulated with the real timers. Still people: one frame of a real clip held with camera noise (21). Training: 225 sets, 93 of them cut at the waist or row demos.

| | Before | After |
|---|---|---|
| Still people for whom the alarm goes off | 13 of 21 | 17 of 21 |
| Training sets wrongly interrupted, 30 s setting | 41 of 225 | 0 of 225 |
| Training sets wrongly interrupted, 20 s setting | 53 of 225 | 1 of 225 |
| Still people who collect three or more reps in 40 s (rows) | 10 of 21 | 5 of 21 |

At 4 frames a second the 20 s setting wrongly interrupts 4 of 225. The settings were chosen on these clips. The phone's own motion sensor also counts as movement and is not part of this test.
**The check still misses some still people. It is a backup, not protection to rely on.**

## Update 2026-12-27: false and missed reps, upper-body framing, a tracker for every exercise

Reported by experienced lifters: reps missed or invented, and upper-body exercises asking for the whole body.

| Cause | Fix |
|---|---|
| Two-arm curls, raises, triceps work and pullovers were counted per side, so arms slightly out of step gave two reps | 279 exercises now count both sides as one; single-arm and alternating ones still count per side |
| Sitting down or turning left the detector waiting for a return that never came | It starts again from the new position |
| One big setup movement raised the bar so far that the next reps were ignored | A person's range is trusted only after three cycles |
| Raises and pullovers needed the hips in view | Straight down from the shoulder stands in for a hidden hip |
| One unreadable frame ended a timed hold | Gaps up to a second are allowed |

Settings were chosen on the development clips. "Setup" puts five seconds of another person's squat or hinge in front of the set.
The per-side fault was found on the exercise demos and was also visible in the independent clips, so those are not blind evidence for it.

| Share within 1 rep, mean miss | Before | After |
|---|---|---|
| Development (52) | 77%, 1.37 | 79%, 1.23 |
| Development after a squat / hinge setup | 31%, 2.81 / 50%, 2.48 | 42%, 2.19 / 58%, 1.87 |
| Independent, lite (113) | 62%, 2.95 | 65%, 2.52 |
| Independent, 5 pictures a second | 60%, 2.39 | 66%, 2.19 |
| Independent, upper body only (33) | 52%, 3.88 | 64%, 2.42 |

The 70% gate is still **not met**.

All 1500 exercises have a tracker: joint counting, whole-body rhythm, or a timer for stretches, holds and cardio. This says a tracker exists, not that it is accurate.
1324 demos have a skeleton. Looped ten times, 1107 of the 1223 counted ones (91%) give a steady count of one to four per loop (1072 before the per-side fix). Demos are not people training.
Weakest: calf raises, wrist curls, shrugs, and whole-body moves such as twists, where 28 stay almost silent.

Skeleton, compared with the heavy model on the independent clips: the full model's joints are 20 to 30% closer than the light one's and shake 25% less. A phone gets it for the next set only after proving fast enough (`mobile/poseModel.ts`). The speed limits are estimates, not yet checked on a phone.

`83_train_counter.py` trains on slow-phone, hidden-joint and setup conditions, plus clips in `ml/data/own_clips`. On people it never saw (52 sets) it reached 56% within 1 at 15 pictures a second against the app's 81%, and 50% against 71% at 5. Not shipped.
