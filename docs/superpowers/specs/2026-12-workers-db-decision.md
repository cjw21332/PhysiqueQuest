# Workers database decision (Phase 0 spike)

**Date:** 2026-12-15
**Plan:** `docs/superpowers/plans/2026-12-15-cloudflare-workers-migration.md`, Task 1
**Decision:** `DB=mongo-driver`, accessed only through one Durable Object that holds the connection. Keep MongoDB Atlas; no data migration.

## Setup

- Throwaway Worker `pq-spike-db` (`workers/spike-db`, not committed), with `nodejs_compat` and the official `mongodb` driver 7.x.
- Atlas cluster: **AWS AP_EAST_1 (Hong Kong)**, read from the node's `hello.tags`.
- Requests were served by Cloudflare's **MNL (Manila)** edge. They came from the developer's machine in the Philippines.
- Query: `profiles.findOne({}, { projection: { _id: 1 } })`, using a read-only Atlas user stored as a wrangler secret.
- 50 sequential requests per variant. CPU time comes from `wrangler tail`.

## Results

| Variant | Errors | Server p50 | Server p95 | CPU p50 / p95 / max | Pass? |
|---|---|---|---|---|---|
| A. Plain Worker, client kept in module scope | 0/50 | 381 ms | 521 ms | 12 / 92 / 115 ms | **No** (p95 > 400 ms, CPU > 50 ms) |
| B. Durable Object holds the client | 0/50 | 71 ms | 76 ms | Worker 0 / 2 ms, DO 1 / 10 ms | **Yes** |

Thresholds from the plan: p95 < 400 ms, CPU < 50 ms, 0 connection errors.

**Why A fails:** a Worker can't reuse a socket opened by an earlier request. The client object survives in a warm isolate, but the driver reconnects (TCP + TLS + SCRAM auth) on every request. Measured within one request, the first query takes ~370 ms and a second query 20–35 ms. So it's the cost of connecting, not distance to the database.

**Why B passes:** a Durable Object is a single long-lived instance, and its socket stays open between calls. After the first connect (~580 ms, once per DO start), every query is ~36 ms. Worker → DO → Atlas → back totals ~75 ms.

## Consequences for the plan

- **Task 3 `getDb(env)`** returns a thin client that forwards each operation to the `MongoHolder` Durable Object over RPC (`findOne`, `find`, `insertOne`, `updateOne`, `deleteOne`, `aggregate`, `withTransaction`). Arguments and results are EJSON, so ObjectIds and Dates survive the trip.
- **Throughput:** one DO handles one request at a time, which at ~36 ms per query is roughly 25 queries per second. That's enough for current traffic. If it isn't, shard by user id across N holders (`idFromName('main-' + (hash(userId) % N))`), each with its own connection. Atlas allows hundreds of connections.
- **Placement:** a DO starts near whoever first calls it, and here that resolved close to Hong Kong. Once created it stays put, so the first production call should come from Asia (the default here).
- **Transactions:** run inside the DO with the one held client, so the existing `withTransaction` code in privacy, storage, push and auth ports over unchanged.
- **Cost:** the CPU is tiny (≤10 ms). bcrypt during log-in is still the only reason for Workers Paid (see the plan's Global Constraints).
- **No data migration**, so Phase 2's plan stays as written. The ~40 collections and the second `EXERCISE_CATALOG_MONGODB_URI` database stay in Atlas, the second through its own holder.

## Per-collection data plan

Keep every collection in Atlas as it is. None move or are dropped in this migration.

## Clean-up after approval

- Delete the `pq-spike-db` Worker and its Durable Object: `cd workers/spike-db && npx wrangler delete`.
- Delete the spike's read-only Atlas user. If `0.0.0.0/0` was added to Atlas Network Access for the spike, keep it only if the production Worker will need it (it will: Workers have no fixed outgoing IPs). Protect it with a strong, rotated user password and least-privilege roles.
- Remove `workers/spike-db/`.
