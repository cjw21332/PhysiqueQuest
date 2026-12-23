# Phone notifications

There are two kinds, and only the second needs a server.

## Kept by the phone

`mobile/phoneNotices.ts` uses local notifications, so these work offline and while the server sleeps. The words live in `mobile/notices.mjs`; the page only sends numbers and times.

- **Daily check-in.** The phone repeats it every day at the time saved on the Notifications page. `USE_EXACT_ALARM` in the Android manifest keeps it on time; without it Android may be up to an hour late. Google Play asks for a reason for that permission, so review it before a Play release. The server still lists it in the in-app inbox but does not push it, because the phone would then show it twice.
- **Nutrition on the lock screen.** One quiet, ongoing card with today's calories, protein, carbs and fats.
  - `frontend/components/PhoneNotices.tsx` offers it once, on Home or Scan, and says who can see it. Only "Show it" opens the phone's own permission prompt. The switch is on the Notifications page.
  - It updates when food changes, with no sound or pop-up. If nutrition has not loaded, nothing is sent: an unknown amount never shows as zero. When a food has no value the card says "At least".
  - On Android our app draws it: `NoticesReceiver.kt` replaces the notification library's receiver and `NutritionCard.kt` dresses this one card. Every other notice stays the library's. Expo Go and iPhone show the same numbers as plain text.
  - Android 15 and older get a drawn card (`res/layout/nutrition_closed.xml`, `nutrition_open.xml`). The closed form holds all four numbers, because phones show cards closed on the lock screen. Android keeps its own arrow there.
  - Android 16 and newer get a live update, which the system keeps open, first in the list, with today's calories beside the clock. People can switch live updates off per app, some phones ship with them off, and Samsung shows them as ordinary cards; those phones get the drawn card.
  - It has a group of its own. Bundled with our other alerts, a phone shrinks it to a dot.
  - At midnight the same card shows the new day's targets, so yesterday's numbers never stay up and an unknown total never reads as zero. The numbers, their day and the targets travel with the nightly request, so the card also comes back after a restart or an app update.
  - Signing out removes the card and the reminder.
- **Limits.** The card updates only while the app is open, so food logged on another device appears the next time the app opens. After a restart it returns once the phone has been unlocked. Swiping it away hides it until the app is opened, food changes or midnight passes. Some Android phones have their own lock screen or battery setting per app that can hide it or delay the reminder.

## Sent by the server

"Workout completed" and safety notices go through Expo Push. This needs all of:

1. An Expo EAS project ID in `mobile/app.json`, and `google-services.json` in the build. A phone that returns a token proves only this part.
2. The Android **FCM V1 service account key** in the Expo project's credentials (expo.dev), and an APNs key for iOS. Keep the key there only; never commit it.
3. `PUSH_PROVIDER=expo` on the server that runs `backend/` (Render `physiquequest-api`). The default, `dry-run`, registers phones and sends nothing. Turning it on starts real alerts for every member who tapped Enable alerts, not only for you.

If a push is refused, the server logs `push_rejected` with Expo's code. `InvalidCredentials` means step 2 is missing. The page says "Alerts are on" either way and adds that other alerts stay in the list while step 3 is off.

The edge Worker queues "Workout completed", but only Render sends it, so it can arrive late if Render was asleep. Expo Go cannot receive server pushes; the phone's own notifications work there.

Do not treat any of this as an emergency channel.
