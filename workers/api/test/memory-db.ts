import { EJSON } from 'bson';
import type { Collection, Db, Doc } from '../src/db';

/** In-memory stand-in for the Durable Object database, for tests only. Top-level equality filters; ids compare by string. */
export function memoryDb(seed: Record<string, Doc[]> = {}): Db & { data: Record<string, Doc[]> } {
  // EJSON keeps ObjectId and Date types, which structuredClone would strip.
  const clone = <T>(v: T): T => EJSON.parse(EJSON.stringify(v, { relaxed: false }), { relaxed: true }) as T;
  const data: Record<string, Doc[]> = clone(seed);
  const same = (a: unknown, b: unknown) => String(a) === String(b);
  const matches = (doc: Doc, filter: Doc) => Object.entries(filter).every(([k, v]) => same(doc[k], v));
  const coll = (name: string): Collection => {
    const rows = (data[name] ??= []);
    return {
      async findOne(filter) { return rows.find(r => matches(r, filter)) ?? null; },
      async insertOne(doc) { rows.push(clone(doc)); return { insertedId: doc._id }; },
      async updateOne(filter, update) {
        const row = rows.find(r => matches(r, filter));
        if (!row) return { matchedCount: 0, modifiedCount: 0 };
        Object.assign(row, update.$set ?? {});
        for (const [k, n] of Object.entries((update.$inc ?? {}) as Record<string, number>)) row[k] = ((row[k] as number) ?? 0) + n;
        return { matchedCount: 1, modifiedCount: 1 };
      },
    };
  };
  return { data, collection: coll };
}
