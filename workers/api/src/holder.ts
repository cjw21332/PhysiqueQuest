import { DurableObject } from 'cloudflare:workers';
import { EJSON } from 'bson';
import { MongoClient } from 'mongodb';
import type { Env } from './env';
import { METHODS, type HolderRpc, type Method } from './db';

/**
 * Holds one MongoDB connection open across requests. A plain Worker reconnects on every request
 * (~370 ms, see docs/superpowers/specs/2026-12-workers-db-decision.md); this object keeps queries at ~36 ms.
 */
export class MongoHolder extends DurableObject<Env> implements HolderRpc {
  private client: Promise<MongoClient> | null = null;

  private mongo() {
    this.client ??= new MongoClient(this.env.MONGODB_URI!, { maxPoolSize: 1, serverSelectionTimeoutMS: 5000 } as ConstructorParameters<typeof MongoClient>[1]).connect().catch(error => { this.client = null; throw error; });
    return this.client;
  }

  async op(collection: string, method: Method, args: string): Promise<string> {
    if (!METHODS.includes(method) || !/^[a-z_]+$/.test(collection)) throw new Error('Operation not allowed');
    const parsed = EJSON.parse(args, { relaxed: true }) as unknown[];
    const coll = (await this.mongo()).db().collection(collection) as unknown as Record<Method, (...a: unknown[]) => Promise<unknown>>;
    const result = await coll[method](...parsed);
    return EJSON.stringify(result ?? null, { relaxed: false });
  }
}
