# AI coach plan (locked 2026-12-27)

Goal: an AI coach that guides, corrects and protects the user. Already in the app, so not repeated here: suggested weights and overload, warm-ups, exercise swaps, missed-day catch-up, video review, number-only weekly summary.

Condition: try the tracker (app 1.9.11 or later) at the gym first. If it still miscounts, fix that before any feature below.

Order: 1, 2, 4, 3, 5, 6, 7, 8. Numbers 5, 6 and 8 need the saved form data from 4.

| # | Feature | What the user gets | Done when |
|---|---|---|---|
| 1 | Rep-by-rep form report | "8 of 10 clean. Rep 4: knees in. Rep 9: cut short." | Every camera set ends with it |
| 2 | Accuracy tracker | Nothing visible. A corrected count saves the camera's number beside the real one | Accuracy can be read per exercise |
| 3 | Personal range setup | "Do 2 slow, full reps first." | Half reps are marked short even when the whole set is half reps |
| 4 | Form history | "Knees in: 5 reps last week, 2 this week." | Each exercise shows its form trend |
| 5 | Form-based weight increases | "You hit all your reps, but 4 were short. Stay at 40 kg." | Poor form stops an increase and the app says why |
| 6 | Phiq knows your training | "How was my squat today?" answered from saved sets and form | Answers match the workout; says so when there is no data |
| 7 | "This hurts" button | Stops the exercise and offers one that avoids the sore area | It is not suggested again until the user says they are fine |
| 8 | Weekly coach check-in | Workouts, form and food in brief, plus one change for next week | Every suggestion shows its reason |

Notes from the code, 2026-12-27:
- The tracker totals form issues per set (`POSE_ISSUES`, `NativePoseSummary`); nothing ties an issue to a rep.
- `TrackedResult` (`frontend/lib/trackedSet.ts`) stays on the device. No form field exists in the workout schema, on Render or the Worker.
- `progressedWorkingSet` (`frontend/lib/trainingProgress.ts`) raises the load from reps alone.

Limits: form cues have no labelled accuracy data, so word them as prompts, not diagnoses. Number 7 is not medical advice; severe or repeated pain points to a professional. Form data is personal: it belongs to the account, its export and its deletion.

Left out on purpose: social feed, shop, smartwatch support.

## Progress

- 2026-12-27: numbers 1 to 5 are in code and tested, not released and not tried on a phone. Release the Worker before the app: an older server refuses form reports, so the app resends the set without one.
- 1: `createRepReport` in `shared/poseSessionSummary.ts`. "Clean" means the camera saw no problem.
- 2: `detectedReps` and `algorithmVersion` (`TRACKER_VERSION`) are saved with each camera set. A set saved without a correction counts as right, so this shows what users accepted, not a measured accuracy.
- 3: two setup reps before the first set of an exercise, not counted, skippable, kept for 3 hours (`mobile/rangeMemory.ts`). Holds and whole-body movements skip it. A set where every rep is short makes the app measure again.
- 4: `form` on each saved set; trend and accuracy are in the exercise's History tab. Reports are ignored when the count was corrected by more than one.
- 5: the weight waits when more than 20% of reps, and at least 2, were flagged. The 20% is a judgement, not a tested limit.
- 2026-12-27: live on Worker 1abdc168 (the one before was 995c35a0). App 1.9.14 is on the owner's phone.
- 2026-12-27: number 6 is in code and tested, not released. `backend/src/chat/chat-training-answers.ts` answers from saved workouts of the last 30 days without the AI model, asks which exercise when several match, and says when nothing was saved. It needs "Use my saved fitness data" to be on. The weight advice uses the same 20% limit as number 5; keep the two in step.
- Phiq runs only on Render, so releasing number 6 means a Render update, which also publishes everything else committed since the last one.
- 2026-12-27: number 7 is in code and tested, not released. "This hurts" on the workout screen notes one of 8 areas, then swaps or skips; saved sets stay. `frontend/lib/soreAreas.ts` decides by exercise name and muscle, wide on purpose. The exercise picker hides those exercises until "is fine now" is tapped. Reports stay on the phone, per account. The weekly plan can still list such an exercise; the workout screen then warns and offers a swap. The camera screen has no button of its own: stop the set first.
- Number 7 needs a new app version only, no server change.
- 2026-12-27: number 8 is in code and tested, not released. The Coach page shows a folded "Weekly check-in": last Monday to Sunday, workouts, form and food, and one change with its reason. `frontend/lib/weekCheckIn.ts` picks it by fixed rules, in this order: pain, no training, form, missed days, protein. No AI, no notification, and it changes nothing in the plan by itself. Missed days are counted against the current plan, not the plan of that week.
- Number 8 needs a new app version only, no server change.
- All 8 features are in code. Next: gym test, then release 6 (Render) and 7 and 8 (app).
