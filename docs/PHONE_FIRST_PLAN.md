# Phone-first plan (proposed 2026-12-27, waiting for approval)

Owner's idea: a person's own data lives on their phone; the server keeps only what people share. Goal: ready for a survey in January or February 2027 on a tight budget.

## Facts
- One app open: 20 requests, about 140 database calls. Atlas Free allows 100 calls a second for everyone.
- One person's year (4 workouts a week, 4 meals a day) is about 1.8 MB. Size is not the problem; the number of calls is.
- Already on the phone: camera tracking, the food library, offline workouts, and a copy of the last loaded data.
- Every write already raises one number per account, `account_lifecycle.writeVersion`. One look at it tells whether anything changed.
- The leaderboard adds up everyone's workouts, meals and water on the server, so it needs the meals today.

## Who keeps what
| Data | Phone | Server |
|---|---|---|
| Workouts, meals, water, measurements | Main copy, shown at once | Small backup, sent when something changes |
| Daily and personal quests | Worked out on the phone | Finished quests and points only |
| Weekly ranker quest, leaderboard, level | Copy to show | Decides |
| Profile | Copy | Yes |
| Photos | Yes | Only the small profile photo others see |
| AI keys, food scans, Phiq, web search | Never | Yes |

The server keeps a backup because a lost, reset or replaced phone would otherwise lose everything, and the survey needs the data. Points are checked on the server, or anyone could claim a 500 kg bench.

## Steps
1. Before the survey: the app opens from the phone's copy and asks one question, "has anything changed?". Unchanged: under 10 database calls. Changed: one combined answer instead of 20.
2. Before the survey: store points per day when they are earned; the leaderboard reads those rows instead of everyone's meals.
3. Before the survey: rehearse with the expected number of people at 100 calls a second.
4. Freeze the version and back up; run the survey.
5. After the survey: daily and personal quests on the phone; an option to keep details on the phone only, with an encrypted backup.

## Paying, only if the rehearsal asks for it
| Order | What | Price a month | Fixes |
|---|---|---|---|
| 1 | Render, smallest paid API | $7 | Phiq and the admin page waiting a minute |
| 2 | MongoDB Atlas Flex | $8 to $30, capped | More than 100 calls a second; $8 alone gives the same 100 |
| 3 | Cloudflare Workers Paid | $5 | The daily allowance |

Cloudflare alone would not make the app faster: the limit reached first is the database.
