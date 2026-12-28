import { ObjectId } from 'bson';
import { EJSON } from 'bson';
import type { Collection, Db, Doc, FencedOp, FencedResult } from '../src/db';
import { fenceInc } from '../src/db';

// EJSON keeps ObjectId and Date types, which structuredClone would strip.
const clone = <T>(v: T): T => EJSON.parse(EJSON.stringify(v, { relaxed: false }), { relaxed: true }) as T;
const isOps = (v: unknown): v is Doc => typeof v === 'object' && v !== null && !(v instanceof Date) && Object.keys(v).some(k => k.startsWith('$'));
const comparable = (v: unknown) => (v instanceof Date ? v.getTime() : v);

function matchValue(actual: unknown, expected: unknown): boolean {
  if (isOps(expected)) {
    return Object.entries(expected).every(([op, v]) => {
      if (op === '$gt') return actual != null && (comparable(actual) as number) > (comparable(v) as number);
      if (op === '$gte') return actual != null && (comparable(actual) as number) >= (comparable(v) as number);
      if (op === '$lt') return actual != null && (comparable(actual) as number) < (comparable(v) as number);
      if (op === '$lte') return actual != null && (comparable(actual) as number) <= (comparable(v) as number);
      if (op === '$ne') return !matchValue(actual, v);
      if (op === '$exists') return (actual !== undefined) === v;
      if (op === '$type') return v === 'date' ? actual instanceof Date : v === 'string' ? typeof actual === 'string' : (() => { throw new Error('memoryDb: $type ' + String(v)); })();
      // Like MongoDB, $in and $regex match an array field when any element matches.
      if (op === '$in') return (v as unknown[]).some(x => Array.isArray(actual) ? actual.some(a => matchValue(a, x)) : matchValue(actual, x));
      if (op === '$nin') return !matchValue(actual, { $in: v });
      if (op === '$options') return true;
      if (op === '$regex') return (Array.isArray(actual) ? actual : [actual]).some(x => typeof x === 'string' && new RegExp(v as string, ((expected as Doc).$options as string) ?? '').test(x));
      throw new Error(`memoryDb: unsupported operator ${op}`);
    });
  }
  if (expected === null) return actual === null || actual === undefined; // Mongo: { f: null } matches missing fields
  return String(comparable(actual)) === String(comparable(expected));
}

const compare = (a: unknown, b: unknown) => { const x = comparable(a) as number, y = comparable(b) as number; return x < y ? -1 : x > y ? 1 : 0; };

/** Values at a dotted path, stepping into arrays like MongoDB ('meals.id' → every meal's id). */
function valuesAt(node: unknown, keys: string[]): unknown[] {
  if (!keys.length) return [node];
  if (Array.isArray(node)) return node.flatMap(item => valuesAt(item, keys));
  if (node === null || typeof node !== 'object') return [undefined];
  return valuesAt((node as Doc)[keys[0]], keys.slice(1));
}

function matches(doc: Doc, filter: Doc): boolean {
  return Object.entries(filter).every(([k, v]) => {
    if (k === '$or') return (v as Doc[]).some(f => matches(doc, f));
    // MongoDB: { arr: x } matches when the array contains x.
    if (!k.includes('.')) return Array.isArray(doc[k]) && !Array.isArray(v) && !isOps(v) ? (doc[k] as unknown[]).some(x => matchValue(x, v)) : matchValue(doc[k], v);
    const found = valuesAt(doc, k.split('.'));
    return isOps(v) && '$ne' in v ? found.every(x => !matchValue(x, (v as Doc).$ne)) : found.some(x => matchValue(x, v));
  });
}

/** The pipeline expressions Render's updates use ($set stages with $ifNull, $cond, $filter, ...). */
function evaluate(expr: unknown, row: Doc, vars: Doc): unknown {
  if (typeof expr === 'string' && expr.startsWith('$$')) {
    const [name, ...rest] = expr.slice(2).split('.');
    return name === 'NOW' ? vars.NOW : rest.reduce<unknown>((n, k) => (n as Doc | undefined)?.[k], vars[name]);
  }
  if (typeof expr === 'string' && expr.startsWith('$')) return getPath(row, expr.slice(1));
  if (Array.isArray(expr)) return expr.map(e => evaluate(e, row, vars));
  if (!isOps(expr)) {
    if (expr && typeof expr === 'object' && !(expr instanceof Date) && !(expr instanceof ObjectId)) return Object.fromEntries(Object.entries(expr).map(([k, v]) => [k, evaluate(v, row, vars)]));
    return expr;
  }
  const [[op, arg]] = Object.entries(expr);
  const a = (i: number) => evaluate((arg as unknown[])[i], row, vars);
  switch (op) {
    case '$literal': return arg;
    case '$ifNull': { const x = a(0); return x === null || x === undefined ? a(1) : x; }
    case '$cond': return a(0) ? a(1) : a(2);
    case '$and': return (arg as unknown[]).every((_, i) => a(i));
    case '$ne': return String(comparable(a(0))) !== String(comparable(a(1)));
    case '$isNumber': return typeof evaluate(arg, row, vars) === 'number';
    case '$concatArrays': return (arg as unknown[]).flatMap((_, i) => a(i) as unknown[]);
    case '$filter': {
      const { input, as, cond } = arg as { input: unknown; as: string; cond: unknown };
      return (evaluate(input, row, vars) as unknown[]).filter(item => evaluate(cond, row, { ...vars, [as]: item }));
    }
    default: throw new Error(`memoryDb: unsupported expression ${op}`);
  }
}
function applyPipeline(row: Doc, stages: Doc[]) {
  for (const stage of stages) {
    const set = stage.$set as Doc | undefined;
    if (!set) throw new Error('memoryDb: only $set stages are supported');
    const values = Object.entries(set).map(([k, v]) => [k, evaluate(v, row, { NOW: new Date() })] as const);
    for (const [k, v] of values) setPath(row, k, v);
  }
}

/** MongoDB dotted paths: 'values.threshold' sets row.values.threshold, creating objects on the way. */
function setPath(row: Doc, path: string, value: unknown) {
  const keys = path.split('.');
  let node = row as Record<string, unknown>;
  for (const key of keys.slice(0, -1)) node = (node[key] ??= {}) as Record<string, unknown>;
  node[keys.at(-1)!] = value;
}
const getPath = (row: Doc, path: string) => path.split('.').reduce<unknown>((n, k) => (n as Record<string, unknown> | undefined)?.[k], row);

function apply(row: Doc, update: Doc | Doc[], inserting: boolean, filter: Doc = {}) {
  if (Array.isArray(update)) return applyPipeline(row, update);
  // Positional 'arr.$.field': the first element the filter's 'arr.x' condition matched.
  const positional = (key: string) => {
    if (!key.includes('.$.')) return key;
    const [arr] = key.split('.$.');
    const cond = Object.entries(filter).find(([f]) => f.startsWith(`${arr}.`));
    const i = (getPath(row, arr) as Doc[]).findIndex(el => !cond || matches(el, { [cond[0].slice(arr.length + 1)]: cond[1] }));
    return key.replace('.$.', `.${i}.`);
  };
  for (const [k, v] of Object.entries((update.$set ?? {}) as Doc)) {
    const [list, field] = k.split('.$[].');
    if (field) for (const item of (getPath(row, list) as Doc[] | undefined) ?? []) setPath(item, field, v);
    else setPath(row, positional(k), v);
  }
  for (const [k, cond] of Object.entries((update.$pull ?? {}) as Doc)) {
    const list = (getPath(row, k) as unknown[] | undefined) ?? [];
    setPath(row, k, list.filter(el => !(isOps(cond) || typeof cond !== 'object' || cond === null ? matchValue(el, cond) : matches(el as Doc, cond as Doc))));
  }
  if (inserting) for (const [k, v] of Object.entries((update.$setOnInsert ?? {}) as Doc)) setPath(row, k, v);
  for (const [k, n] of Object.entries((update.$inc ?? {}) as Record<string, number>)) setPath(row, k, ((getPath(row, k) as number) ?? 0) + n);
  const each = (v: unknown) => (isOps(v) && '$each' in v ? v.$each as unknown[] : [v]);
  for (const [k, v] of Object.entries((update.$push ?? {}) as Doc)) setPath(row, k, [...((getPath(row, k) as unknown[]) ?? []), ...each(v)]);
  for (const [k, v] of Object.entries((update.$addToSet ?? {}) as Doc)) setPath(row, k, [...new Set([...((getPath(row, k) as unknown[]) ?? []), ...each(v)])]);
}

/** MongoDB projections: inclusion (_id kept unless 0) and $slice; a $slice-only projection keeps every field. */
function project(row: Doc, projection?: Doc): Doc {
  if (!projection || !Object.keys(projection).length) return row;
  const slices = Object.entries(projection).filter(([, v]) => isOps(v));
  const included = Object.entries(projection).filter(([, v]) => v === 1 || v === true).map(([k]) => k);
  const out: Doc = included.length ? {} : { ...row };
  // Inclusion paths may be dotted ('water.glasses'); through arrays MongoDB keeps the sub-field of every element.
  const pick = (src: unknown, parts: string[], dst: Doc) => {
    const [head, ...rest] = parts;
    if (!src || typeof src !== 'object' || !(head in (src as Doc))) return;
    const value = (src as Doc)[head];
    if (!rest.length) { dst[head] = value; return; }
    if (Array.isArray(value)) {
      const prev = Array.isArray(dst[head]) ? dst[head] as Doc[] : value.map(() => ({}));
      value.forEach((item, i) => { if (item && typeof item === 'object') pick(item, rest, prev[i] ??= {}); });
      dst[head] = prev.filter((item, i) => value[i] && typeof value[i] === 'object');
    } else if (value && typeof value === 'object' && !(value instanceof Date)) pick(value, rest, (dst[head] ??= {}) as Doc);
  };
  for (const k of [...(projection._id === 0 ? [] : ['_id']), ...included]) pick(row, k.split('.'), out);
  for (const [k, v] of slices) {
    const n = (v as { $slice: number }).$slice;
    if (Array.isArray(row[k])) out[k] = n < 0 ? (row[k] as unknown[]).slice(n) : (row[k] as unknown[]).slice(0, n);
  }
  return out;
}

/** In-memory stand-in for the Durable Object database, for tests only. Supports the filters and updates the Worker uses. */
export function memoryDb(seed: Record<string, Doc[]> = {}, aggregates: Record<string, (pipeline: Doc[]) => Doc[]> = {}): Db & { data: Record<string, Doc[]> } {
  let data: Record<string, Doc[]> = clone(seed);
  const coll = (name: string): Collection => {
    const rows = () => (data[name] ??= []);
    return {
      async findOne(filter, options = {}) { const [r] = await this.find(filter, { ...(options as Doc), limit: 1 }); return r ?? null; },
      async find(filter, options = {}) {
        const sorted = rows().filter(x => matches(x, filter)).sort((a, b) => {
          for (const [k, dir] of Object.entries(options.sort ?? {})) { const c = compare(getPath(a, k), getPath(b, k)) * dir; if (c) return c; }
          return 0;
        });
        const from = options.skip ?? 0;
        return clone(sorted.slice(from, options.limit ? from + options.limit : undefined).map(row => project(row, options.projection)));
      },
      async countDocuments(filter) { return rows().filter(x => matches(x, filter)).length; },
      async insertOne(doc) { if (doc._id !== undefined && rows().some(row => String(row._id) === String(doc._id))) throw new Error('E11000 duplicate key error'); rows().push(clone(doc)); return { insertedId: doc._id }; },
      // Aggregations run on Atlas; tests stub the result per collection via aggregates[name].
      async aggregate(pipeline) { const stub = aggregates[name]; return clone(stub ? stub(pipeline) : stages(rows(), pipeline)); },
      async updateOne(filter, update) {
        const row = rows().find(r => matches(r, filter));
        if (!row) return { matchedCount: 0, modifiedCount: 0 };
        apply(row, update, false, filter);
        return { matchedCount: 1, modifiedCount: 1 };
      },
      async findOneAndUpdate(filter, update, options = {}) {
        let row = rows().find(r => matches(r, filter));
        if (!row) {
          if (!options.upsert) return null;
          row = { _id: new ObjectId(), ...Object.fromEntries(Object.entries(filter).filter(([, v]) => !isOps(v))) }; // MongoDB adds _id on upsert
          rows().push(row);
          apply(row, update, true, filter);
          return options.returnDocument === 'before' ? null : clone(row);
        }
        const before = clone(row);
        apply(row, update, false, filter);
        return options.returnDocument === 'before' ? before : clone(row);
      },
    };
  };
  /** The stages the Worker's own joins use; anything heavier needs a stub. */
  const stages = (rows: Doc[], pipeline: Doc[]): Doc[] => pipeline.reduce<Doc[]>((current, stage) => {
    if (stage.$match) return current.filter(row => matches(row, stage.$match as Doc));
    if (stage.$project) return current.map(row => project(row, stage.$project as Doc));
    if (stage.$limit) return current.slice(0, stage.$limit as number);
    if (stage.$sort) return [...current].sort((a, b) => { for (const [k, dir] of Object.entries(stage.$sort as Record<string, number>)) { const c = compare(getPath(a, k), getPath(b, k)) * dir; if (c) return c; } return 0; });
    const join = stage.$lookup as { from: string; localField?: string; foreignField?: string; pipeline: Doc[]; as: string } | undefined;
    if (!join) throw new Error('memoryDb: no aggregate stub for this pipeline');
    return current.map(row => ({ ...row, [join.as]: stages((data[join.from] ?? []).filter(other => !join.localField || matchValue(getPath(other, join.foreignField!), getPath(row, join.localField))), join.pipeline) }));
  }, rows);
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
      const fence = await coll('account_lifecycle').updateOne({ _id: userId, status: 'active', ...genFilter }, { $inc: fenceInc(ops) });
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
