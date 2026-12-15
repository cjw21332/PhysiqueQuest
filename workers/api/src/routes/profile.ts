// Port of backend profile/profile.controller.ts + profile.service.ts (port map §2.1). Collection `profiles`.
import { ObjectId } from 'bson';
import type { Context } from 'hono';
import { dataRoutes, ok, readBody, type DataEnv } from '../http/edge';
import { validate } from '../http/validate';
import { CreateProfile, UpdateProfile, ProfilePhoto } from '../schemas/stage2a';
import { defineModel } from '../model';
import { HEALTH_FIELDS, transformProfile } from '../health-crypto';
import { httpError } from '../auth/http';
import { getDb, type Db, type Doc, type FencedOp, type FencedResult } from '../db';
import type { Env } from '../env';

const COLL = 'profiles';
const Profile = defineModel({ defaults: { photo: () => '', conditions: () => [], injuries: () => [], healthRisks: () => [], healthNotes: () => '' } });
// Schema paths with `required: true`: `$set` of null fails runValidators → Render answers 500.
const REQUIRED = ['name', 'age', 'height', 'weight', 'gender', 'activity', 'goal', 'duration', 'contactName', 'contactPhone', 'heightUnit', 'weightUnit', 'equipment', 'days'];
const notFound = () => httpError(404, 'Profile not found');
const CONSENT = 'Consent is required to store injuries or health risks.';

type C = Context<DataEnv>;
const owner = (c: C) => new ObjectId(c.var.user.userId);

/** Mongoose casts ISO strings to Date for Date paths. */
const castDates = (fields: Doc) => (typeof fields.healthConsentAt === 'string' ? { ...fields, healthConsentAt: new Date(fields.healthConsentAt) } : fields);

/** Raw stored document → what the controller returns: health fields decrypted, hydrated defaults, toJSON. */
async function present(c: C, doc: Doc) {
  return Profile.toJSON(await transformProfile({ ...doc }, false, c.env), { hydrated: true });
}

async function fencedWrite(c: C, db: Db, op: FencedOp): Promise<unknown> {
  const result: FencedResult = await db.fenced(c.var.user.userId, c.var.user.generation, [op]);
  if (!result.ok) throw httpError(403, 'Account data is unavailable.');
  return result.results[0];
}

/** Encrypts the health fields a patch carries, bound to the owner (ProfileSchema pre findOneAndUpdate). */
async function encryptPatch(c: C, patch: Doc): Promise<Doc> {
  const health = Object.fromEntries(HEALTH_FIELDS.filter(f => patch[f] !== undefined).map(f => [f, patch[f]]));
  if (!Object.keys(health).length) return patch;
  const encrypted: Doc = await transformProfile({ ...health, userId: owner(c) }, true, c.env);
  return { ...patch, ...Object.fromEntries(Object.keys(health).map(f => [f, encrypted[f]])) };
}

/** profile.service.ts validateProfileMeasurements, message for message. */
export function validateProfileMeasurements(p: Doc): void {
  const bad = (message: string) => httpError(400, message);
  const age = Number(p.age);
  if (!Number.isInteger(age) || age < 13 || age > 100) throw bad('Age must be between 13 and 100.');
  const weight = Number(p.weight);
  const weightKg = p.weightUnit === 'lbs' ? weight / 2.2046226218 : weight;
  if (!Number.isFinite(weightKg) || weightKg < 25 || weightKg > 350) throw bad('Weight must be between 25 and 350 kg (or the equivalent in lbs).');
  const height = Number(p.height);
  let heightCm: number;
  if (p.heightUnit === 'cm') heightCm = height;
  else {
    const inches = Number(p.heightInches);
    if (!Number.isInteger(height) || height < 2 || height > 8 || !Number.isFinite(inches) || inches < 0 || inches >= 12) throw bad('Height in ft & in. must have 2–8 feet and 0–11.9 inches.');
    heightCm = (height * 12 + inches) * 2.54;
  }
  if (!Number.isFinite(heightCm) || heightCm < 80 || heightCm > 250) throw bad('Height must be between 80 and 250 cm (or the equivalent in ft & in.).');
  for (const [field, unitField, max] of [['chest', 'chestUnit', 250], ['waist', 'waistUnit', 250], ['arms', 'armsUnit', 150]] as const) {
    const value = p[field];
    if (value === undefined || value === null || value === '') continue;
    const unit = p[unitField] || p.measurementUnit;
    if (!unit) throw bad(`A unit is required for ${field}.`);
    const cm = Number(value) * (unit === 'inch' ? 2.54 : 1);
    if (!Number.isFinite(cm) || cm <= 0 || cm > max) throw bad(`${field} must be greater than 0 and no more than ${max} cm (or the equivalent in inches).`);
  }
  if (p.targetWeight !== undefined && p.targetWeight !== null && p.targetWeight !== '') {
    const target = Number(p.targetWeight);
    const targetKg = p.weightUnit === 'lbs' ? target / 2.2046226218 : target;
    if (!Number.isFinite(targetKg) || targetKg < 25 || targetKg > 350) throw bad('Target weight must be between 25 and 350 kg (or the equivalent in lbs).');
  }
}

/** foodscan.schemas.ts sniffImageMime: a JPEG starts FF D8 FF. */
function isJpeg(photo: string): boolean {
  const start = 'data:image/jpeg;base64,'.length;
  try {
    const head = atob(photo.slice(start, start + 8));
    return head.charCodeAt(0) === 0xff && head.charCodeAt(1) === 0xd8 && head.charCodeAt(2) === 0xff;
  } catch {
    return false;
  }
}

export function profileRoutes(deps: { db?: (env: Env) => Db } = {}) {
  const dbOf = (c: C) => (deps.db ?? getDb)(c.env);
  return dataRoutes('profile', r => {
    r.post('/profile', async c => {
      const dto = validate<Doc>(CreateProfile, await readBody(c));
      validateProfileMeasurements(dto);
      if (((dto.injuries as unknown[] | undefined)?.length || (dto.healthRisks as unknown[] | undefined)?.length) && !dto.healthConsentAt) throw httpError(400, CONSENT);
      const db = dbOf(c);
      if (await db.collection(COLL).findOne({ userId: owner(c) })) throw httpError(409, 'Profile already exists for this user');
      const doc = Profile.newDoc(castDates({ ...dto, userId: owner(c) }));
      // shortcut: a duplicate-key race (Render maps E11000 to 409) surfaces here as a masked 500; the findOne above covers the normal case.
      await fencedWrite(c, db, { op: 'insertOne', coll: COLL, doc: await transformProfile({ ...doc }, true, c.env) });
      return ok(c, Profile.toJSON(doc, { hydrated: true }));
    });

    r.get('/profile', async c => {
      const doc = await dbOf(c).collection(COLL).findOne({ userId: owner(c) });
      if (!doc) throw notFound();
      return ok(c, await present(c, doc));
    });

    r.put('/profile', async c => {
      const dto = validate<Doc>(UpdateProfile, await readBody(c));
      const db = dbOf(c);
      const current = await db.collection(COLL).findOne({ userId: owner(c) });
      if (!current) throw notFound();
      const patch: Doc = Object.fromEntries(Object.entries(dto).filter(([, v]) => v !== undefined));
      validateProfileMeasurements({ ...current, ...patch });
      const storingHealth = Boolean((dto.injuries as unknown[] | undefined)?.length || (dto.healthRisks as unknown[] | undefined)?.length);
      if (patch.healthConsentAt === null) {
        patch.injuries = [];
        patch.healthRisks = [];
      } else if (storingHealth && !patch.healthConsentAt && !current.healthConsentAt) {
        throw httpError(400, CONSENT);
      }
      if (REQUIRED.some(k => patch[k] === null)) throw new Error('Profile validation failed');
      // Match stored consent so a concurrent withdrawal wins over a stale edit.
      const consentFilter = storingHealth && patch.healthConsentAt === undefined ? { healthConsentAt: current.healthConsentAt } : {};
      const updated = await fencedWrite(c, db, {
        op: 'findOneAndUpdate', coll: COLL, returnDocument: 'after',
        filter: { userId: owner(c), ...consentFilter },
        update: Profile.update({ $set: await encryptPatch(c, castDates(patch)) }),
      }) as Doc | null;
      if (!updated) throw notFound();
      return ok(c, await present(c, updated));
    });

    const setPhoto = async (c: C, photo: string) => {
      if (photo && !isJpeg(photo)) throw httpError(400, 'Please choose a valid image.');
      const updated = await fencedWrite(c, dbOf(c), { op: 'findOneAndUpdate', coll: COLL, returnDocument: 'after', filter: { userId: owner(c) }, update: Profile.update({ $set: { photo } }) }) as Doc | null;
      if (!updated) throw notFound();
      return ok(c, await present(c, updated));
    };
    r.put('/profile/photo', async c => setPhoto(c, validate<{ photo: string }>(ProfilePhoto, await readBody(c)).photo));
    r.delete('/profile/photo', c => setPhoto(c, ''));

    r.delete('/profile', async c => {
      const result = await fencedWrite(c, dbOf(c), { op: 'deleteOne', coll: COLL, filter: { userId: owner(c) } }) as { deletedCount: number };
      if (result.deletedCount === 0) throw notFound();
      return c.body(null, 200);
    });
  }, deps);
}
