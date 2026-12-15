import { ObjectId } from 'bson';
import { EJSON } from 'bson';
import type { Collection, Db, Doc, FencedOp, FencedResult } from '../src/db';

// EJSON keeps ObjectId and Date types, which structuredClone would strip.
const clone = <T>(v: T): T => EJSON.parse(EJSON.stringify(v, { relaxed: false }), { relaxed: true }) as T;
const isOps = (v: unknown): v is Doc => typeof v === 'object' && v !== null && !(v instanceof Date) && Object.keys(v).some(k => k.startsWith('$'));
const comparable = (v: unknown) => (v instanceof Date ? v.getTime() : v);

function matchValue(actual: unknown, expected: unknown): boolean {
  if (isOps(expected)) {
    return Object.entries(expected).every(([op, v]) => {
      if (op === '$gt') return actual != null && (comparable(actual) as number) > (comparable(v) as number);
      if (op === '$exists') return (actual !== undefined) === v;
      if (op === '$in') return (v as unknown[]).some(x => matchValue(actual, x));
      throw new Error(`memoryDb: unsupported operator ${op}`);
    });
  }
  if (expected === null) return actual === null || actual === undefined; // Mongo: { f: null } matches missing fields
  return String(comparable(actual)) === String(comparable(expected));
}

function matches(doc: Doc, filter: Doc): boolean {
  return Object.entries(filter).every(([k, v]) => (k === '$or' ? (v as Doc[]).some(f => matches(doc, f)) : matchValue(doc[k], v)));
}

/** MongoDB dotted paths: 'values.threshold' sets row.values.threshold, creating objects on the way. */
function setPath(row: Doc, path: string, value: unknown) {
  const keys = path.split('.');
  let node = row as Record<string, unknown>;
  for (const key of keys.slice(0, -1)) node = (node[key] ??= {}) as Record<string, unknown>;
  node[keys.at(-1)!] = value;
}
const getPath = (row: Doc, path: string) => path.split('.').reduce<unknown>((n, k) => (n as Record<string, unknown> | undefined)?.[k], row);

function apply(row: Doc, update: Doc, inserting: boolean) {
  for (const [k, v] of Object.entries((update.$set ?? {}) as Doc)) setPath(row, k, v);
  if (inserting) for (const [k, v] of Object.entries((update.$setOnInsert ?? {}) as Doc)) setPath(row, k, v);
  for (const [k, n] of Object.entries((update.$inc ?? {}) as Record<string, number>)) setPath(row, k, ((getPath(row, k) as number) ?? 0) + n);
  for (const [k, v] of Object.entries((update.$push ?? {}) as Doc)) setPath(row, k, [...((getPath(row, k) as unknown[]) ?? []), v]);
}

/** In-memory stand-in for the Durable Object database, for tests only. Supports the filters and updates the Worker uses. */
export function memoryDb(seed: Record<string, Doc[]> = {}): Db & { data: Record<string, Doc[]> } {
  let data: Record<string, Doc[]> = clone(seed);
  const coll = (name: string): Collection => {
    const rows = () => (data[name] ??= []);
    return {
      async findOne(filter) { const r = rows().find(x => matches(x, filter)); return r ? clone(r) : null; },
      async find(filter, options = {}) {
        const cmp = (a: unknown, b: unknown) => { const x = comparable(a) as number, y = comparable(b) as number; return x < y ? -1 : x > y ? 1 : 0; };
        const sorted = rows().filter(x => matches(x, filter)).sort((a, b) => {
          for (const [k, dir] of Object.entries(options.sort ?? {})) { const c = cmp(getPath(a, k), getPath(b, k)) * dir; if (c) return c; }
          return 0;
        });
        const from = options.skip ?? 0;
        return clone(sorted.slice(from, options.limit ? from + options.limit : undefined));
      },
      async insertOne(doc) { rows().push(clone(doc)); return { insertedId: doc._id }; },
      async updateOne(filter, update) {
        const row = rows().find(r => matches(r, filter));
        if (!row) return { matchedCount: 0, modifiedCount: 0 };
        apply(row, update, false);
        return { matchedCount: 1, modifiedCount: 1 };
      },
      async findOneAndUpdate(filter, update, options = {}) {
        let row = rows().find(r => matches(r, filter));
        if (!row) {
          if (!options.upsert) return null;
          row = { _id: new ObjectId(), ...Object.fromEntries(Object.entries(filter).filter(([, v]) => !isOps(v))) }; // MongoDB adds _id on upsert
          rows().push(row);
          apply(row, update, true);
          return options.returnDocument === 'before' ? null : clone(row);
        }
        const before = clone(row);
        apply(row, update, false);
        return options.returnDocument === 'before' ? before : clone(row);
      },
    };
  };
  const deleteOne = (name: string, filter: Doc) => {
    const rows = (data[name] ??= []);
    const i = rows.findIndex(r => matches(r, filter));
    if (i >= 0) rows.splice(i, 1);
    return { deletedCount: i >= 0 ? 1 : 0 };
  };
  return {
    get data() { return data; },
    collection: coll,
    async fenced(userId: string, generation: number | undefined, ops: FencedOp[]): Promise<FencedResult> {
      const snapshot = clone(data);
      const genFilter = generation === undefined ? {} : generation === 0 ? { $or: [{ generation: 0 }, { generation: { $exists: false } }] } : { generation };
      const fence = await coll('account_lifecycle').updateOne({ _id: userId, status: 'active', ...genFilter }, { $inc: { writeVersion: 1 } });
      if (!fence.matchedCount) { data = snapshot; return { ok: false, reason: 'fence' }; }
      const results: unknown[] = [];
      for (const [index, o] of ops.entries()) {
        const c = coll(o.coll);
        const r = o.op === 'findOne' ? await c.findOne(o.filter)
          : o.op === 'insertOne' ? await c.insertOne(o.doc)
          : o.op === 'updateOne' ? await c.updateOne(o.filter, o.update)
          : o.op === 'deleteOne' ? deleteOne(o.coll, o.filter)
          : o.op === 'findOneAndDelete' ? await (async () => { const found = await c.findOne(o.filter); if (found) deleteOne(o.coll, o.filter); return found; })()
          : await c.findOneAndUpdate(o.filter, o.update, { returnDocument: o.returnDocument ?? 'after', upsert: o.upsert === true });
        const missed = r === null || (typeof r === 'object' && r !== null && 'matchedCount' in r && (r as { matchedCount: number }).matchedCount === 0);
        if ('require' in o && o.require && missed) { data = snapshot; return { ok: false, reason: 'required', index }; }
        results.push(r);
      }
      return { ok: true, results };
    },
  };
}
