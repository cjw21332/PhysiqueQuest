import { EJSON } from 'bson';
import type { Env } from './env';

export type Doc = Record<string, unknown>;
export interface Collection {
  findOne(filter: Doc, options?: Doc): Promise<Doc | null>;
  insertOne(doc: Doc): Promise<{ insertedId: unknown }>;
  updateOne(filter: Doc, update: Doc, options?: Doc): Promise<{ matchedCount: number; modifiedCount: number }>;
}
export interface Db { collection(name: string): Collection }

/** What the Worker calls on the holder: collection, operation, EJSON-encoded arguments → EJSON-encoded result. */
export interface HolderRpc { op(collection: string, method: Method, args: string): Promise<string> }
export const METHODS = ['findOne', 'insertOne', 'updateOne'] as const;
export type Method = (typeof METHODS)[number];

/** Worker-side database: every call goes to the Durable Object that keeps the one Atlas connection open. */
export function remoteDb(holder: HolderRpc): Db {
  const call = async (name: string, method: Method, args: unknown[]) =>
    // relaxed parse: ObjectId and Date are revived, numbers come back as plain JS numbers (not Int32 wrappers).
    EJSON.parse(await holder.op(name, method, EJSON.stringify(args, { relaxed: false })), { relaxed: true });
  return {
    collection: name => ({
      findOne: (filter, options) => call(name, 'findOne', options ? [filter, options] : [filter]) as Promise<Doc | null>,
      insertOne: doc => call(name, 'insertOne', [doc]) as Promise<{ insertedId: unknown }>,
      updateOne: (filter, update, options) => call(name, 'updateOne', options ? [filter, update, options] : [filter, update]) as Promise<{ matchedCount: number; modifiedCount: number }>,
    }),
  };
}

export const getDb = (env: Env): Db => remoteDb(env.MONGO_HOLDER.get(env.MONGO_HOLDER.idFromName('main')) as unknown as HolderRpc);
