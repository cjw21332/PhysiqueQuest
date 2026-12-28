import { DurableObject } from 'cloudflare:workers';
import { EJSON, ObjectId } from 'bson';
import { MongoClient, type ClientSession } from 'mongodb';
import type { Env } from './env';
import { METHODS, fenceInc, poolSize, remoteDb, retryOnStaleConnection, type FencedOp, type FencedResult, type HolderRpc, type Method } from './db';
import { boardMemory, leaderboardService, movesBoard, PERIODS, type LeaderboardPeriod } from './leaderboard/service';
import { activityState } from './activity/service';
import { homeAnswer } from './home/service';
import { idleCloser } from './idle';

const encode = (value: unknown) => EJSON.stringify(value ?? null, { relaxed: false });
const decode = (text: string) => EJSON.parse(text, { relaxed: true });
const COLLECTION = /^[a-z_]+$/;
/** The server's default first batch is 101 documents; every further one is another operation (a reply still stops at 16 MB). */
const ONE_REPLY = { batchSize: 10_000 };

class Abort { constructor(readonly result: FencedResult) {} }

/**
 * Holds one MongoDB connection open across requests. A plain Worker reconnects on every request
 * (~370 ms, see docs/superpowers/specs/2026-12-workers-db-decision.md); this object keeps queries at ~36 ms.
 */
export class MongoHolder extends DurableObject<Env> implements HolderRpc {
  private client: Promise<MongoClient> | null = null;
  private idleState?: ReturnType<typeof idleCloser>;
  /** Closes the client after MONGO_IDLE_MS (default 30 s) with nothing running, so this object can hibernate. */
  private get idle() {
    const ms = Number(this.env.MONGO_IDLE_MS);
    return this.idleState ??= idleCloser(Number.isInteger(ms) && ms >= 1000 ? ms : 30_000, () => { void this.reset(); });
  }

  private readonly boards = boardMemory();
  /** Only a lone holder sees every save, so with more of them (MONGO_SHARDS) each request computes its own board. */
  private leaderboards() { return leaderboardService(remoteDb(this), this.env.MONGO_SHARDS === '1' ? this.boards : undefined); }

  private mongo() {
    this.client ??= new MongoClient(this.env.MONGODB_URI!, { maxPoolSize: poolSize(this.env), serverSelectionTimeoutMS: 5000 } as ConstructorParameters<typeof MongoClient>[1])
      .connect().catch(error => { this.client = null; throw error; });
    return this.client;
  }

/** Drops the cached client so the next call connects afresh. */
  private async reset() {
    const stale = this.client;
    this.client = null;
    await stale?.then(c => c.close(true)).catch(() => {});
  }

  async op(collection: string, method: Method, args: string): Promise<string> {
    if (!METHODS.includes(method) || !COLLECTION.test(collection)) throw new Error('Operation not allowed');
    return this.idle.run(() => retryOnStaleConnection(() => this.runOp(collection, method, args), () => this.reset()));
  }

  private async runOp(collection: string, method: Method, args: string): Promise<string> {
    const coll = (await this.mongo()).db().collection(collection) as unknown as Record<Method, (...a: unknown[]) => Promise<unknown>>;
    const a = decode(args) as unknown[];
    if (method === 'aggregate') return encode(await (coll as unknown as { aggregate(p: unknown, o: unknown): { toArray(): Promise<unknown[]> } }).aggregate(a[0], ONE_REPLY).toArray());
    if (method === 'find') {
      // find returns a cursor: apply sort/skip/limit/projection, then read it fully.
      type Cursor = { sort(s: unknown): Cursor; skip(n: number): Cursor; limit(n: number): Cursor; toArray(): Promise<unknown[]> };
      const [filter, o = {}] = a as [unknown, { sort?: unknown; skip?: number; limit?: number; projection?: unknown }];
      let cursor = (coll as unknown as { find(f: unknown, p?: unknown): Cursor }).find(filter, { ...ONE_REPLY, ...(o.projection ? { projection: o.projection } : {}) });
      if (o.sort) cursor = cursor.sort(o.sort);
      if (o.skip) cursor = cursor.skip(o.skip);
      if (o.limit) cursor = cursor.limit(o.limit);
      return encode(await cursor.toArray());
    }
    return encode(await coll[method](...a));
  }

  /** Port of AccountLifecycleFence.withActiveWrite: fence write + ops in one majority-acknowledged transaction. */
  async fenced(userId: string, generation: number | null, opsText: string): Promise<string> {
    const ops = decode(opsText) as FencedOp[];
    if (!ObjectId.isValid(userId) || ops.some(o => !COLLECTION.test(o.coll))) throw new Error('Operation not allowed');
    try {
      return await this.idle.run(() => retryOnStaleConnection(() => this.runFenced(userId, generation, ops), () => this.reset()));
    } finally {
      // Before the save is answered (a failed one may still have committed): the next board read has it.
      if (movesBoard(ops)) this.boards.drop();
    }
  }

  private async runFenced(userId: string, generation: number | null, ops: FencedOp[]): Promise<string> {
    const client = await this.mongo();
    const db = client.db();
    const session: ClientSession = client.startSession();
    try {
      let results: unknown[] = [];
      await session.withTransaction(async () => {
        results = [];
        const generationFilter = generation === null ? {} : generation === 0 ? { $or: [{ generation: 0 }, { generation: { $exists: false } }] } : { generation };
        const fence = await db.collection('account_lifecycle').updateOne({ _id: new ObjectId(userId), status: 'active', ...generationFilter } as never, { $inc: fenceInc(ops) }, { session });
        if (!fence.matchedCount) throw new Abort({ ok: false, reason: 'fence' });
        for (const [index, o] of ops.entries()) {
          const coll = db.collection(o.coll);
          let r: unknown;
          if (o.op === 'findOne') r = await coll.findOne(o.filter as never, { session });
          else if (o.op === 'insertOne') r = await coll.insertOne(o.doc as never, { session });
          else if (o.op === 'updateOne') r = await coll.updateOne(o.filter as never, o.update as never, { session });
          else if (o.op === 'deleteOne') r = await coll.deleteOne(o.filter as never, { session });
          else if (o.op === 'findOneAndDelete') r = await coll.findOneAndDelete(o.filter as never, { session });
          else r = await coll.findOneAndUpdate(o.filter as never, o.update as never, { session, returnDocument: o.returnDocument ?? 'after', upsert: o.upsert === true });
          const missed = r === null || (typeof r === 'object' && r !== null && 'matchedCount' in r && (r as { matchedCount: number }).matchedCount === 0);
          if ('require' in o && o.require && missed) throw new Abort({ ok: false, reason: 'required', index });
          results.push(r);
        }
      }, { writeConcern: { w: 'majority' } });
      return encode({ ok: true, results } satisfies FencedResult);
    } catch (error) {
      if (error instanceof Abort) return encode(error.result);
      throw error;
    } finally {
      await session.endSession();
    }
  }

  /**
   * GET /leaderboard's work, run here: the holder has its own CPU budget (Stage 2c probe: 132 ms ok), while a
   * Free-plan Worker request gets 10 ms. With `capture` it also runs the weekly ranker pass first and starts the
   * snapshot writes, which finish after this call returns, as Render's fire-and-forget capture does.
   */
  async leaderboard(userId: string, period: string, capture: boolean): Promise<string> {
    if (!ObjectId.isValid(userId) || !PERIODS.includes(period as LeaderboardPeriod)) throw new Error('Operation not allowed');
    const service = this.leaderboards();
    const board = await this.idle.run(() => service.get(userId, period as LeaderboardPeriod, capture));
    this.idle.track(service.lastCapture);
    return encode(board);
  }

  /** GET /activity/state's work (ActivityService.get), run here for the same CPU reason as the leaderboard. */
  async activityState(userId: string, timezone: string | null, generation: number): Promise<string> {
    if (!ObjectId.isValid(userId) || !Number.isSafeInteger(generation)) throw new Error('Operation not allowed');
    const leaderboard = this.leaderboards();
    const state = await this.idle.run(() => activityState(remoteDb(this), userId, timezone ?? undefined, generation, { leaderboard }));
    this.idle.track(leaderboard.lastCapture);
    return encode(state);
  }

  /** GET /home's answer as the JSON text, so the Worker spends none of its 10 ms parsing it. */
  async home(userId: string, timezone: string | null, generation: number, version: string | null): Promise<string> {
    if (!ObjectId.isValid(userId) || !Number.isSafeInteger(generation)) throw new Error('Operation not allowed');
    return this.idle.run(() => homeAnswer(remoteDb(this), this.env, userId, timezone, generation, version, this.leaderboards()));
  }

  /** The weekly ranker pass alone, for the Monday Cron Trigger. */
  async rankerPass(): Promise<void> {
    await this.idle.run(() => this.leaderboards().ensureRankerWeek());
  }
}
