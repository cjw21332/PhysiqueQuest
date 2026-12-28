# PhysiqueQuest survey runbook

## Checklist (do these in order)

- [ ] School approval: ask your adviser whether an ethics or research approval is needed. Get it before inviting anyone.
- [ ] Every participant has read the consent text below and agreed. Keep the list of who agreed.
- [ ] Rehearsal passes for your number of participants (see "How many people").
- [ ] Backup made and restored once on this PC.
- [ ] Version frozen (commit, APK version and server settings written down).
- [ ] Your own emergency contact is set to the right person. Project notes of 25 December say it was still a test number. Tell participants that the camera tracker can send a real text to their contact.
- [ ] You know how to undo an update and where to watch the dashboards.

Commands in this file are for **Git Bash**, not PowerShell, and are run from the project folder unless stated.

## Consent (participants must agree before using the app for the study)

> I agree that the data I enter in PhysiqueQuest (profile, meals, workouts, measurements and app use) may be used for this study. Results are reported without my name or email. Taking part is voluntary, I can stop at any time and ask for my data to be deleted. I know that food photos and questions may be processed by an outside AI service, and that safety features can send a text to the emergency contact I choose.

Your school may require its own form, its own wording, or a parent's signature for anyone under 18.

## Before the survey

### How many people

The rehearsal runs on this PC with made-up data. It does not touch the live system.

```
docker compose -f deploy/rehearsal/compose.yaml up -d --wait
node deploy/rehearsal/run.mjs --people 25 --window 60
docker compose -f deploy/rehearsal/compose.yaml down
```

`--window` is the number of seconds over which people open the app. PASS means at most 1% of requests failed and 95% of app opens finished within 3 seconds. A pass here is not proof that the live servers will cope (see "Limits of the rehearsal").

Latest result, measured on this PC with the current working version. No request failed in any run:

| People | Everyone opens within | App open |
|---|---|---|
| 25 | 10 seconds | about 0.6 s |
| 25 | 60 seconds | about 0.9 s |
| 50 | 60 seconds | 2 to 3.3 s (the limit for a pass is 3 s) |

So **25 people at the same moment is fine; for 50, ask people to start a few minutes apart.** These are local numbers, not a promise for the live servers.

**Check what is really live.** The numbers only hold for the version that was measured. The last version labelled as a deploy (`ad45e0f`) failed even with 10 people within a minute (17 s). Deploy the measured version, then rehearse again before inviting more than 10 people.

People on the same Wi-Fi share one address. The new version allows 150 sign-in and sign-up requests a minute from one address (the version before it: 30) and 10 for one email. A new person needs about 4. Still ask people to install and sign up a day or two before the session.

### AI limit

The server allows 500 AI requests a day for everyone together, and 30 an hour for one person. The day restarts at 8:00 AM Philippine time.

This counter is used by food photo scans, equipment photo checks, and AI plan and analysis requests. Opening a coach plan that is already saved does not use it. When it runs out, those features answer "AI request limit reached" until the next day. Chat has its own separate limit.

| Participants | AI requests each, per day |
|---|---|
| 10 | 50 |
| 25 | 20 |
| 50 | 10 |
| 100 | 5 |

### Backup

Run from the `backend` folder. It needs:

- MongoDB Database Tools (`mongodump`, `mongorestore`). They are **not** installed on this PC yet.
- In the backend's private settings file or environment: the database address including the database name (`MONGODB_URI`), and a backup key (`BACKUP_ENCRYPTION_KEY`, 32 random bytes in base64). Optional: a folder (`BACKUP_LOCAL_DIR`, default `.data/backups`) or an S3 bucket (`BACKUP_S3_BUCKET` and the `S3_` settings).
- Keep the backup key and the health data key (`HEALTH_DATA_ENCRYPTION_KEY`) somewhere safe and apart from the backup. Without the first the backup cannot be opened; without the second, injuries and contacts cannot be read.

```
node scripts/backup.mjs create
```

It prints the backup name (`backups/....dump.enc`). Note that it also deletes backups older than 35 days.

### Restore check (into this PC only)

1. Start the local database (the first rehearsal command above).
2. Make up 16 characters from 0-9 and a-f, for example `0123456789abcdef`.
3. Set these for this terminal only, then restore:

```
export RESTORE_MONGODB_URI="mongodb://127.0.0.1:27218/pq_restore_test_0123456789abcdef?directConnection=true"
export BACKUP_SOURCE_DATABASE="<name of the live database>"
node scripts/backup.mjs restore backups/<name>.dump.enc
docker exec pq-rehearsal-db-1 mongosh --quiet pq_restore_test_0123456789abcdef --eval "db.getCollectionNames().forEach(c => print(c, db[c].countDocuments()))"
```

4. Compare the counts for `users`, `nutrition` and `workout_sessions` with Atlas. The local copy is held in memory and disappears with `down`, so it holds real personal data only while running.

`backend/scripts/verify-backup.mjs` only tests that the backup tool works. It creates and deletes made-up databases on whatever `MONGODB_URI` points to and does **not** check your real backup. Point it at the local database, not at Atlas.

### Version freeze

- Write down: the git commit, the APK version and its checksum, the Cloudflare Worker version (`npx wrangler deployments list` in `workers/api`), and the last Render deploy.
- From then until the end of the survey: no `git push` (a push redeploys Render), no `wrangler deploy`, no changes to keys, limits or settings, no app updates.
- Make the backup after the freeze and again every evening.

## During the survey

### What to watch (morning and evening, and during group sessions)

| Where | What | Worry when |
|---|---|---|
| Cloudflare, Workers, your API worker | errors, requests, "exceeded resources" | errors rise; near 100,000 requests a day |
| Cloudflare, Durable Objects | duration used today | near 13,000 GB-s |
| MongoDB Atlas, cluster metrics | operations per second, storage | stays near 100; storage near 512 MB |
| Render, service logs | crashes, long waits | service asleep or restarting |

### If something breaks

1. Write down the time, what the person did, and take a screenshot.
2. Slow or failing for everyone: ask people to stop for a few minutes and come back a few at a time.
3. Started right after a change: undo the change (below).
4. Data looks wrong or lost: stop using the app, make a new backup of the current state first, then restore the last good one **locally** and compare. Never restore over the live database in a hurry.

### Undo a Worker update

```
cd workers/api
npx wrangler deployments list
npx wrangler rollback <version-id>
```

Add `--env staging` if the app points at the staging worker. Then open `<API address>/ready` and sign in once on a phone. A rollback cannot cross a Durable Object migration.

### Undo a Render update

Render dashboard, the service, Events (or Deploys), pick the last good deploy, Rollback. Render switches automatic deploys off after a rollback; switch them on again after the survey.

## After the survey

1. Make a final backup.
2. Restore it locally (as above).
3. Export only the people who agreed, without names, emails, account ids, photos, contacts, injuries, locations or anything they typed:

```
MSYS_NO_PATHCONV=1 docker exec -i -e CONSENTED="a@example.com,b@example.com" pq-rehearsal-db-1 mongosh --quiet pq_restore_test_0123456789abcdef --file /dev/stdin < deploy/rehearsal/export-study.js > study.json
```

It contains age, gender, goal, activity level, meal numbers and workout sets under codes P001, P002. Keep it private: in a small group, age and gender can still identify someone. Delete the local database when done (`docker compose -f deploy/rehearsal/compose.yaml down`). Delete data of anyone who withdrew.

## Phone requirements

| Item | Minimum | Recommended |
|---|---|---|
| Android version | to be measured | to be measured |
| Memory (RAM) | to be measured | to be measured |
| Free storage | to be measured | to be measured |
| Processor | to be measured | to be measured |
| Camera (form tracking) | to be measured | to be measured |
| Internet speed | to be measured | to be measured |

Only one phone has been used for testing so far (HONOR X8c, Android 15).

## Limits of the rehearsal

- The database limit is imitated as 100 operations a second shared by all connections, plus 36 ms per operation. Real Atlas also adds a one-second pause on a connection that goes over.
- Cloudflare's Free plan limits (10 ms CPU per request, daily requests, Durable Object duration) do not apply on this PC.
- One Durable Object handled about 48 requests a second in a test on 15 December. The live system uses one.
- Phone networks, Render waking from sleep and the AI services are not included.
