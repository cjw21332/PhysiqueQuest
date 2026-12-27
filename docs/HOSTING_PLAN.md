# Free, open-source hosting plan (proposed 2026-12-27, waiting for approval)

Goal: replace the Cloudflare Worker and Render with free, open-source software. Guide: the seven levels in the owner's reference video, whose own rule is "start with one server and climb only when something breaks".

No host is both free and "open source": somebody owns the computer. What can be open source is everything that runs on it.

## What is breaking now
- Render Free sleeps after 15 minutes, then takes about a minute to wake; 0.1 CPU and 512 MB; Render says not to use it for production.
- Cloudflare Free allows 13,000 GB-s of Durable Objects a day. It ran out once in December.

## Where the system stands
| Level | Now | Next |
|---|---|---|
| 1 One server | Several small free services | One always-on server |
| 2 Database apart | Done: MongoDB Atlas | Keep |
| 3 Load balancer | One copy of each service | Caddy with two API copies |
| 4 Cache | On the phone only | Valkey, first for leaderboard and food search |
| 5 Queue | A simple one in MongoDB (`analysis_jobs`) | BullMQ when photo work makes people wait |
| 6 CDN | App screens are inside the APK | Only when the website or photos get slow |
| 7 Replicas, shards | Atlas already keeps copies | Shards: not needed at this size |

## Proposal
One Oracle Cloud Always Free Arm server (2 CPUs, 12 GB RAM, 200 GB disk, 10 TB out a month) running Docker Compose: Caddy, two API copies, website, coach service, Valkey. All of that software is open source. The backend already holds nearly all routes the Worker has; the three new food routes must be added to it.

The Worker stays at first as a thin forwarder, because its address is built into every installed app. Pointing it at the new server moves everyone without an app update, and pointing it back is the undo.

Risks: a card is needed to sign up; Arm servers are often sold out; Oracle halved the offer in 2026 and may take back idle servers (under 20% CPU, network and memory for 7 days); updates, security and backups become our job; one server is one point of failure.

Fallback: Northflank's free plan, two always-on services, card also needed. The owner's own PC with a tunnel is for demos only: power or internet loss takes the app down.

## Steps
1. Make it run on this PC with Docker Compose, with the three missing food routes, and pass the test suites.
2. Load test one copy against two, and stop one copy while in use.
3. Owner creates the Oracle account and server; harden it, add backups and an uptime alarm.
4. Staging: run the new server beside the live one and compare answers.
5. Move 100% through the Worker forwarder; watch for a week with Render kept as the undo.
6. Turn on Valkey, then BullMQ, only where the measurements ask for it.
7. Later app version talks to the new server directly; then retire Render.

Move only if: nothing sleeps, typical answers are under 300 ms, one copy can stop without failed requests, and the undo takes under 5 minutes.
