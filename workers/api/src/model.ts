import { ObjectId } from 'bson';

type Doc = Record<string, unknown>;
type Defaults = Record<string, () => unknown>;

/** Mongoose keeps undefined inside Mixed / [Object] values (the driver stores it as null) and strips it elsewhere. */
export function nullifyUndefined(value: unknown): unknown {
  if (value === undefined) return null;
  if (Array.isArray(value)) return value.map(nullifyUndefined);
  if (value && typeof value === 'object' && value.constructor === Object) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, nullifyUndefined(v)]));
  }
  return value;
}
const stripUndefined = (doc: Doc) => Object.fromEntries(Object.entries(doc).filter(([, v]) => v !== undefined));

/** JSON as Express sends it: ObjectIds as hex, Dates as ISO; Document#toJSON also drops empty objects (minimize). */
function serialize(value: unknown, minimize: boolean): unknown {
  if (value instanceof ObjectId) return value.toHexString();
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(v => serialize(v, minimize));
  if (value && typeof value === 'object') {
    const out: Doc = {};
    for (const [k, v] of Object.entries(value)) {
      const s = serialize(v, minimize);
      if (s === undefined) continue;
      if (minimize && s && typeof s === 'object' && !Array.isArray(s) && Object.keys(s).length === 0) continue;
      out[k] = s;
    }
    return out;
  }
  return value;
}

/**
 * What Mongoose adds to raw documents and updates for one schema (spec §0): timestamps, __v on create and on
 * findOneAndUpdate upserts, setDefaultsOnInsert, typed-subdoc defaults, and the toJSON shape.
 */
export function defineModel(schema: { defaults: Defaults; subdocDefaults?: Doc; subdocPath?: string; mixed?: string[] }) {
  const defaultsExcept = (taken: (path: string) => boolean) =>
    Object.fromEntries(Object.entries(schema.defaults).filter(([path]) => !taken(path)).map(([path, make]) => [path, make()]));
  const touches = (update: Doc) => (path: string) =>
    Object.values(update).some(op => op && typeof op === 'object' && Object.keys(op).some(k => k === path || k.startsWith(`${path}.`)));

  return {
    /** Model.create(): defaults, timestamps, __v 0, a new _id. */
    newDoc(fields: Doc, now = new Date()): Doc {
      const mixed = Object.fromEntries((schema.mixed ?? []).filter(p => p in fields).map(p => [p, nullifyUndefined(fields[p])]));
      return { _id: new ObjectId(), ...defaultsExcept(p => fields[p] !== undefined), ...stripUndefined(fields), ...mixed, createdAt: now, updatedAt: now, __v: 0 };
    },
    /** An update that may insert: updatedAt always; createdAt, defaults (and __v for findOneAndUpdate) on insert. */
    upsert(update: Doc, via: 'findOneAndUpdate' | 'updateOne', now = new Date()): Doc {
      const set = { ...(update.$set as Doc | undefined), updatedAt: now };
      const onInsert = { ...(via === 'findOneAndUpdate' ? { __v: 0 } : {}), ...(update.$setOnInsert as Doc | undefined), createdAt: now, ...defaultsExcept(touches(update)) };
      return { ...update, $set: set, $setOnInsert: onInsert };
    },
    /** An update that never inserts: only updatedAt. */
    update(update: Doc, now = new Date()): Doc {
      return { ...update, $set: { ...(update.$set as Doc | undefined), updatedAt: now } };
    },
    /** A pipeline update: Mongoose appends a single updatedAt stage (no createdAt, no __v). */
    pipeline(stages: Doc[], now = new Date()): Doc[] {
      return [...stages, { $set: { updatedAt: now } }];
    },
    /** A typed subdocument as $push writes it: defaults applied, undefined stripped. */
    subdoc(value: Doc): Doc {
      return { ...stripUndefined(value), ...Object.fromEntries(Object.entries(schema.subdocDefaults ?? {}).filter(([k]) => value[k] === undefined)) };
    },
    /** The JSON a controller returns: a hydrated document gains missing defaults (its subdocs too) and is minimized; a .lean() result is sent as stored. */
    toJSON(doc: Doc, { hydrated }: { hydrated: boolean }): Doc {
      if (!hydrated) return serialize(doc, false) as Doc;
      const full: Doc = { ...defaultsExcept(p => p in doc), ...doc };
      const path = schema.subdocPath;
      if (path && Array.isArray(full[path])) {
        full[path] = (full[path] as Doc[]).map(item => ({ ...Object.fromEntries(Object.entries(schema.subdocDefaults ?? {}).filter(([k]) => !(k in item))), ...item }));
      }
      return serialize(full, true) as Doc;
    },
  };
}
