// Port of backend sync/sync.controller.ts + sync.service.ts (port map §2.8). Raw driver reads, sent as stored.
import { ObjectId } from 'bson';
import { dataRoutes, ok } from '../http/edge';
import { defineModel } from '../model';
import { httpError } from '../auth/http';
import { hmacBytes } from '../auth/tokens';
import { transformProfile } from '../health-crypto';
import { getDb, type Db, type Doc } from '../db';
import type { Env } from '../env';

const RESOURCES = {
  workouts: { collection: 'workout_sessions', fields: ['exerciseIds', 'startedAt', 'endedAt', 'pausedAt', 'pausedSeconds', 'status', 'durationSeconds', 'exerciseResults', 'exercises', 'sets', 'revision', 'origin', 'programVersion', 'dayIndex', 'scheduledDate', 'timezone', 'activityDate'] },
  progress: { collection: 'progress_entries', fields: ['metric', 'value', 'unit', 'measuredAt'] },
} as const;
type Resource = keyof typeof RESOURCES;
type Cursor = { owner: string; resource: Resource; since: string | null; at: string; last: string; upper: string };
const SINGLETONS = {
  profiles: ['name', 'age', 'height', 'heightInches', 'heightUnit', 'weight', 'weightUnit', 'gender', 'chest', 'waist', 'arms', 'chestUnit', 'waistUnit', 'armsUnit', 'measurementUnit', 'activity', 'goal', 'targetWeight', 'targetDate', 'seriousness', 'equipment', 'days', 'duration', 'conditions', 'healthNotes', 'contactName', 'contactPhone', 'contactRelationship'],
  settings: ['values'], activity: ['state'], nutrition: ['meals', 'water'], notifications: ['items'],
} as const;
const ZERO = '000000000000000000000000';
const raw = defineModel({ defaults: {} });
const json = (value: unknown) => raw.toJSON({ value }, { hydrated: false }).value;
const projection = (fields: readonly string[]) => Object.fromEntries(['_id', 'userId', 'createdAt', 'updatedAt', ...fields].map(key => [key, 1]));
const validDate = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value) && Number.isFinite(Date.parse(value));

const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64url = (text: string) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (text.length % 4)) % 4)), ch => ch.charCodeAt(0));
const signature = (env: Env, body: string) => hmacBytes(env.JWT_SECRET, `sync:v1:${body}`);
async function encode(env: Env, cursor: Cursor) {
  const body = b64url(new TextEncoder().encode(JSON.stringify(cursor)));
  return `${body}.${b64url(await signature(env, body))}`;
}
async function decode(env: Env, value: string): Promise<Cursor> {
  try {
    if (value.length > 2000) throw new Error();
    const [body, signed, extra] = value.split('.');
    const given = fromB64url(signed), expected = await signature(env, body);
    let diff = given.length ^ expected.length; // constant-time compare, like timingSafeEqual
    for (let i = 0; i < expected.length; i++) diff |= (given[i] ?? 0) ^ expected[i];
    if (extra || diff) throw new Error();
    const cursor = JSON.parse(new TextDecoder().decode(fromB64url(body))) as Cursor;
    if (!validDate(cursor.at) || Date.now() - Date.parse(cursor.at) > 3600000 || Date.parse(cursor.at) > Date.now() + 60000 ||
      !/^[a-f0-9]{24}$/.test(cursor.last) || !/^[a-f0-9]{24}$/.test(cursor.upper) || (cursor.since !== null && !validDate(cursor.since))) throw new Error();
    return cursor;
  } catch { throw httpError(400, 'Invalid or expired sync cursor; restart synchronization'); }
}

export function syncRoutes(deps: { db?: (env: Env) => Db } = {}) {
  const dbOf = (env: Env) => (deps.db ?? getDb)(env);
  return dataRoutes('sync', r => {
    r.get('/sync', async c => {
      const query = Object.fromEntries(new URL(c.req.url).searchParams);
      const resource = query.resource as Resource;
      if (!Object.hasOwn(RESOURCES, resource)) throw httpError(400, 'Invalid sync resource');
      const limit = query.limit === undefined ? 50 : Number(query.limit);
      if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw httpError(400, 'Sync limit must be 1–100');
      const since = query.since === undefined ? null : query.since;
      if (since !== null && (!validDate(since) || Date.parse(since) > Date.now())) throw httpError(400, 'Invalid sync timestamp');
      const owner = c.var.user.userId, userId = new ObjectId(owner);
      const collection = dbOf(c.env).collection(RESOURCES[resource].collection);
      let cursor: Cursor;
      if (query.cursor) {
        cursor = await decode(c.env, query.cursor);
        if (cursor.owner !== owner || cursor.resource !== resource || cursor.since !== since) throw httpError(400, 'Sync cursor does not match request');
      } else {
        const upper = await collection.findOne({ userId }, { sort: { _id: -1 }, projection: { _id: 1 } });
        cursor = { owner, resource, since, at: new Date().toISOString(), last: ZERO, upper: upper ? String(upper._id) : ZERO };
      }
      const inventory = await collection.find({ userId, _id: { $gt: new ObjectId(cursor.last), $lte: new ObjectId(cursor.upper) } }, { projection: { _id: 1, updatedAt: 1 }, sort: { _id: 1 }, limit: limit + 1 });
      const complete = inventory.length <= limit;
      const page = inventory.slice(0, limit);
      const changed = page.filter(row => !since || !row.updatedAt || new Date(row.updatedAt as Date).getTime() >= Date.parse(since));
      const upserts = changed.length ? await collection.find({ userId, _id: { $in: changed.map(row => row._id) } }, { projection: projection(RESOURCES[resource].fields), sort: { _id: 1 } }) : [];
      return ok(c, {
        resource, inventoryIds: page.map(row => String(row._id)), upserts: json(upserts), complete,
        watermark: new Date(Date.parse(cursor.at) - 1).toISOString(),
        nextCursor: complete ? null : await encode(c.env, { ...cursor, last: String(page.at(-1)!._id) }),
        reconciliation: 'Stage inventory across all pages; only on complete remove cached IDs absent from inventory.',
      });
    });

    r.get('/sync/snapshots', async c => {
      const userId = new ObjectId(c.var.user.userId);
      const entries = await Promise.all(Object.entries(SINGLETONS).map(async ([name, fields]) => {
        const selected: Doc = projection(fields);
        if (name === 'nutrition') { selected.meals = { $slice: -100 }; selected.water = { $slice: -100 }; }
        if (name === 'notifications') selected.items = { $slice: -100 };
        const row = await dbOf(c.env).collection(name).findOne({ userId }, { projection: selected });
        return [name, json(name === 'profiles' && row ? await transformProfile(row, false, c.env) : row)] as const;
      }));
      return ok(c, { snapshots: Object.fromEntries(entries), replace: true, embeddedArrayWindow: 100, at: new Date().toISOString() });
    });

    r.get('/sync/dashboard', async c => {
      const db = dbOf(c.env), userId = new ObjectId(c.var.user.userId);
      const [profile, workouts, progress, notifications] = await Promise.all([
        db.collection('profiles').findOne({ userId }, { projection: { name: 1, goal: 1, activity: 1 } }),
        db.collection('workout_sessions').find({ userId }, { projection: { status: 1, startedAt: 1, endedAt: 1, durationSeconds: 1 }, sort: { startedAt: -1, _id: -1 }, limit: 10 }),
        db.collection('progress_entries').find({ userId }, { projection: { metric: 1, value: 1, unit: 1, measuredAt: 1 }, sort: { measuredAt: -1, _id: -1 }, limit: 10 }),
        db.collection('notifications').findOne({ userId }, { projection: { items: { $slice: -10 } } }),
      ]);
      return ok(c, json({ profile, workouts, progress, notifications: notifications?.items ?? [] }));
    });
  }, deps);
}
