import { EJSON } from 'bson';
import type { Env } from './env';

export type Doc = Record<string, unknown>;
export type UpdateResult = { matchedCount: number; modifiedCount: number };
export interface Collection {
  findOne(filter: Doc, options?: Doc): Promise<Doc | null>;
  insertOne(doc: Doc): Promise<{ insertedId: unknown }>;
  updateOne(filter: Doc, update: Doc, options?: Doc): Promise<UpdateResult>;
  findOneAndUpdate(filter: Doc, update: Doc | Doc[], options?: { upsert?: boolean; returnDocument?: 'before' | 'after' }): Promise<Doc | null>;
  find(filter: Doc, options?: FindOptions): Promise<Doc[]>;
  aggregate(pipeline: Doc[]): Promise<Doc[]>;
  countDocuments(filter: Doc): Promise<number>;
}
export type FindOptions = { sort?: Record<string, 1 | -1>; skip?: number; limit?: number; projection?: Doc };

/** One step of a fenced transaction. `require: true` aborts the whole transaction when the step matches nothing. */
export type FencedOp =
  | { op: 'findOne'; coll: string; filter: Doc; require?: true }
  | { op: 'insertOne'; coll: string; doc: Doc }
  | { op: 'deleteOne'; coll: string; filter: Doc }
  | { op: 'findOneAndDelete'; coll: string; filter: Doc }
  | { op: 'updateOne'; coll: string; filter: Doc; update: Doc; require?: true }
  | { op: 'findOneAndUpdate'; coll: string; filter: Doc; update: Doc | Doc[]; returnDocument?: 'before' | 'after'; upsert?: true; require?: true };
/** Sign-in and rate-limit records: nothing the app shows comes from them. */
const UNSEEN = new Set(['auth_sessions', 'sign_in_events', 'auth_rate_limits']);
/** What the fence adds to account_lifecycle. `unseenWrites` lets GET /home ignore writes that changed nothing the app shows. */
export const fenceInc = (ops: FencedOp[]) => ({ writeVersion: 1, ...(ops.length && ops.every(o => o.op === 'findOne' || UNSEEN.has(o.coll)) ? { unseenWrites: 1 } : {}) });
export type FencedResult = { ok: true; results: unknown[] } | { ok: false; reason: 'fence' | 'required'; index?: number };

export interface Db {
  collection(name: string): Collection;
  /**
   * Same contract as backend AccountLifecycleFence.withActiveWrite: in one transaction, bump
   * account_lifecycle.writeVersion for an active account (and the expected generation, when given),
   * then run `ops` in order. Fails with 'fence' if the account isn't active, 'required' if a required step matched nothing.
   */
  fenced(userId: string, generation: number | undefined, ops: FencedOp[]): Promise<FencedResult>;
}

/** What the Worker calls on the holder: collection, operation, EJSON-encoded arguments → EJSON-encoded result. */
export interface HolderRpc {
  op(collection: string, method: Method, args: string): Promise<string>;
  fenced(userId: string, generation: number | null, ops: string): Promise<string>;
  leaderboard?(userId: string, period: string, capture: boolean): Promise<string>;
  rankerPass?(): Promise<void>;
  activityState?(userId: string, timezone: string | null, generation: number): Promise<string>;
  home?(userId: string, timezone: string | null, generation: number, version: string | null): Promise<string>;
}
export const METHODS = ['findOne', 'insertOne', 'updateOne', 'findOneAndUpdate', 'find', 'aggregate', 'countDocuments'] as const;
export type Method = (typeof METHODS)[number];

// relaxed parse: ObjectId and Date are revived, numbers come back as plain JS numbers (not Int32 wrappers).
const encode = (value: unknown) => EJSON.stringify(value, { relaxed: false });
const decode = (text: string) => EJSON.parse(text, { relaxed: true });

/** Worker-side database: every call goes to the Durable Object that keeps the one Atlas connection open. */
export function remoteDb(holder: HolderRpc): Db {
  const call = async (name: string, method: Method, args: unknown[]) => decode(await holder.op(name, method, encode(args)));
  const trim = (args: unknown[]): unknown[] => (args.length && args.at(-1) === undefined ? trim(args.slice(0, -1)) : args);
  return {
    collection: name => ({
      findOne: (filter, options) => call(name, 'findOne', trim([filter, options])) as Promise<Doc | null>,
      insertOne: doc => call(name, 'insertOne', [doc]) as Promise<{ insertedId: unknown }>,
      updateOne: (filter, update, options) => call(name, 'updateOne', trim([filter, update, options])) as Promise<UpdateResult>,
      findOneAndUpdate: (filter, update, options) => call(name, 'findOneAndUpdate', trim([filter, update, options])) as Promise<Doc | null>,
      find: (filter, options) => call(name, 'find', trim([filter, options])) as Promise<Doc[]>,
      aggregate: pipeline => call(name, 'aggregate', [pipeline]) as Promise<Doc[]>,
      countDocuments: filter => call(name, 'countDocuments', [filter]) as Promise<number>,
    }),
    fenced: async (userId, generation, ops) => decode(await holder.fenced(userId, generation ?? null, encode(ops))) as FencedResult,
  };
}

/**
 * Which holder serves this request. One Durable Object tops out near 48 requests/s (load test 2026-12-15),
 * so requests are spread over MONGO_SHARDS holders (1–16, default 4). Shard 0 keeps the original name 'main'.
 */
export function holderName(env: Env, random: () => number = Math.random): string {
  const n = Number(env.MONGO_SHARDS);
  const shards = Number.isInteger(n) && n >= 1 && n <= 16 ? n : 4;
  const i = Math.floor(random() * shards);
  return i === 0 ? 'main' : `main-${i}`;
}

export const getDb = (env: Env): Db => remoteDb(env.MONGO_HOLDER.get(env.MONGO_HOLDER.idFromName(holderName(env))) as unknown as HolderRpc);

/** Connections the holder keeps open (MONGO_POOL_SIZE, 1–20, default 5): one per in-flight query. */
export function poolSize(env: Env): number {
  const n = Number(env.MONGO_POOL_SIZE);
  return Number.isInteger(n) && n >= 1 && n <= 20 ? n : 5;
}

/** Driver errors raised before anything is sent to the server: retrying cannot repeat a write. */
const STALE_CONNECTION = new Set(['MongoServerSelectionError', 'MongoNotConnectedError', 'MongoTopologyClosedError']);

/**
 * A holder's cached client can go stale while the Durable Object sits idle (sockets dropped), after which every
 * call fails server selection (seen in production 2026-12-15). Reset the client and retry once in that case only.
 */
export async function retryOnStaleConnection<T>(run: () => Promise<T>, reset: () => Promise<void>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (!(error instanceof Error) || !STALE_CONNECTION.has(error.name)) throw error;
    await reset();
    return run();
  }
}
