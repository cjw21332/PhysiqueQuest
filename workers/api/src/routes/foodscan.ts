// Port of backend foodscan.controller.ts, foodsearch.controller.ts and POST /nutrition/meals/from-scan (key 'foodscan').
// The scanning itself is the backend's own code (src/foodscan/scanner.ts); this file does sign-in, limits, usage and storage.
import { ObjectId } from 'bson';
import type { Context } from 'hono';
import { learnedFoods, scanSaveHash, type EdgeReply, type FoodQuery, type ScanKind } from 'backend-scanner';
import { dataRoutes, fencedWrite, ok, passThrough, readBody, type DataEnv } from '../http/edge';
import { validate } from '../http/validate';
import { httpError } from '../auth/http';
import { MealFromScan } from '../schemas/nutrition';
import { getDb, type Db, type Doc, type FencedOp } from '../db';
import type { Env } from '../env';
import { getScanner, type Scanner } from '../foodscan/scanner';
import { sha256Hex } from '../coach/context';
import { consumeAiQuota } from './coach-plan';
import { assertLoggableDate, Nutrition } from './nutrition';

type C = Context<DataEnv>;
const MODEL = 'gpt-6-luna'; // backend common/openai.ts OPENAI_MODEL
/** A 4 MiB photo as base64 plus the JSON around it (foodscan-config.ts maxBodyBytes). */
const SCAN_BODY_LIMIT = Math.ceil((4 * 1024 * 1024 * 4) / 3) + 64 * 1024;
const configured = (env: Env) => Boolean(env.FOOD_SCANNER && env.OPENAI_API_KEY && env.USDA_API_KEY);

const refuse = (c: C, status: number, code: string, message: string, retryAfter?: number) =>
  c.json({ error: { code, message, request_id: c.get('requestId') } }, status as 400, retryAfter === undefined ? {} : { 'Retry-After': String(retryAfter) });
const reply = (c: C, r: EdgeReply) => c.json(r.body as object, r.status as 200, r.retryAfter === undefined ? {} : { 'Retry-After': String(r.retryAfter) });

/** The scan named in the first food's signed evidence, read without checking the signature. */
function scanIdOf(raw: ArrayBuffer): string | null {
  try {
    const ref = JSON.parse(new TextDecoder().decode(raw)).items[0].evidence_ref as string;
    const id = JSON.parse(atob(ref.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).scan.id as string;
    return /^[0-9a-f-]{36}$/.test(id) ? id : null;
  } catch { return null; }
}

/** The AI's own label for a scanned food. Read after the save has checked the signature. */
function scannedName(ref: unknown): string | null {
  try { return (JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(String(ref).split('.')[1].replace(/-/g, '+').replace(/_/g, '/')), char => char.charCodeAt(0)))) as { name: string }).name; }
  catch { return null; }
}

/** ScanRateLimitGuard: 60 requests a minute per person, in the same buckets Render counts. */
async function consumeScanQuota(c: C, db: Db): Promise<Response | null> {
  const windowMs = 60_000, max = 60, { userId, generation } = c.var.user;
  const now = Date.now(), window = Math.floor(now / windowMs), resetAt = (window + 1) * windowMs;
  let hits: unknown;
  try {
    const result = await db.fenced(userId, generation, [{
      op: 'findOneAndUpdate', coll: 'auth_rate_limits', upsert: true, returnDocument: 'after', filter: { _id: await sha256Hex(`foodscan:${userId}:${windowMs}:${window}`) },
      update: { $inc: { hits: 1 }, $setOnInsert: { expiresAt: new Date(resetAt + windowMs), userId: new ObjectId(userId), generation } },
    }]);
    if (!result.ok) throw new Error('fence');
    hits = (result.results[0] as Doc | null)?.hits;
    if (!Number.isInteger(hits)) throw new Error('Invalid quota record');
  } catch (error) {
    if (String((error as Error)?.message).includes('Exceeded allowed duration')) throw error; // Render takes over
    return refuse(c, 503, 'SERVICE_UNAVAILABLE', 'Food scanner limits are temporarily unavailable');
  }
  return (hits as number) <= max ? null : refuse(c, 429, 'RATE_LIMITED', 'Caller exceeded the request rate limit', Math.max(1, Math.ceil((resetAt - now) / 1000)));
}

export function foodScanRoutes(deps: { db?: (env: Env) => Db; scanner?: (env: Env) => Scanner } = {}) {
  const dbOf = (env: Env) => (deps.db ?? getDb)(env), scannerOf = (env: Env) => (deps.scanner ?? getScanner)(env);
  const ready = (env: Env) => (deps.scanner ? true : configured(env));

  async function scan(c: C, kind: ScanKind) {
    if (!ready(c.env)) return passThrough(c);
    const type = c.req.header('content-type');
    if (type !== undefined && !/^application\/(json|[\w.+-]+\+json)\b/i.test(type)) return refuse(c, 415, 'UNSUPPORTED_MEDIA_TYPE', `Content-Type must be application/json, received ${type.split(';')[0].trim()}`);
    if (Number(c.req.header('content-length') ?? 0) > SCAN_BODY_LIMIT) return refuse(c, 413, 'PAYLOAD_TOO_LARGE', 'Request body is too large');
    const db = dbOf(c.env), { userId, generation } = c.var.user;
    const limited = await consumeScanQuota(c, db) ?? (kind === 'nutrition' ? null : await consumeAiQuota(c, db));
    if (limited) return limited;
    const raw = await c.req.arrayBuffer();
    if (raw.byteLength > SCAN_BODY_LIMIT) return refuse(c, 413, 'PAYLOAD_TOO_LARGE', 'Request body is too large');

    // The second half of a scan is not another AI request, so it may run once: its usage row is named after the scan. The scanner checks the signature.
    const scanId = kind === 'nutrition' ? scanIdOf(raw) : null;
    if (kind === 'nutrition' && !scanId) return refuse(c, 400, 'INVALID_REQUEST', 'The food evidence has expired or is invalid. Scan the meal again.');
    const requestId = scanId ? `nutrition:${scanId}` : c.get('requestId');

    // FoodScanUsageService.begin: no provider call without its usage row.
    const id = await sha256Hex(JSON.stringify([userId, requestId]));
    await fencedWrite(c, db, { op: 'insertOne', coll: 'food_scan_usage', doc: { _id: id, userId: new ObjectId(userId), generation, requestId, createdAt: new Date(), model: c.env.OPENAI_MODEL?.trim() || MODEL, provider: 'openai', status: 'pending', usageAvailable: false, usageComplete: false, input: null, output: null, total: null, estimatedCost: null } })
      .catch(error => { if (String((error as Error)?.message).includes('E11000')) throw httpError(400, 'This scan request was already submitted. Start a new scan to try again.'); throw error; });
    const result = await scannerOf(c.env).scan(kind, raw, requestId, userId);
    const { usage, usageComplete, errorCode } = result;
    // The scan is already paid for: a failed usage row is logged, and Render's maintenance later marks it incomplete.
    await fencedWrite(c, db, { op: 'updateOne', coll: 'food_scan_usage', filter: { _id: id, status: { $in: ['pending', 'incomplete'] } }, update: {
      $set: { status: errorCode ? 'failure' : 'success', resolvedAt: new Date(), usageAvailable: usage !== null, usageComplete: usageComplete && usage !== null && Object.values(usage).every(value => value !== null), input: usage?.input ?? null, output: usage?.output ?? null, total: usage?.total ?? null, ...(errorCode ? { errorCategory: errorCode } : {}) },
    } }).catch(() => console.warn('scan_usage_update_failed', requestId));
    return reply(c, result);
  }

  async function foods(c: C, query: FoodQuery) {
    if (!ready(c.env)) return passThrough(c);
    return await consumeScanQuota(c, dbOf(c.env)) ?? reply(c, await scannerOf(c.env).foods(query, c.get('requestId')));
  }

  return dataRoutes('foodscan', r => {
    r.post('/nutrition/scan', c => scan(c, 'food'));
    r.post('/nutrition/scan/names', c => scan(c, 'food-names'));
    r.post('/nutrition/scan/nutrition', c => scan(c, 'nutrition'));
    r.post('/nutrition/scan/label', c => scan(c, 'label'));
    r.get('/nutrition/foods/search', c => foods(c, { q: c.req.query('q'), page: c.req.query('page') }));
    r.get('/nutrition/foods/learned', c => foods(c, { since: c.req.query('since') }));
    r.post('/nutrition/foods/web', c => scan(c, 'web-food'));
    r.post('/nutrition/foods/:fdcId/report', async c => {
      const id = Number(c.req.param('fdcId')), db = dbOf(c.env);
      if (!Number.isSafeInteger(id) || id < 1) throw httpError(400, 'Choose a food to report.');
      const limited = await consumeScanQuota(c, db);
      if (limited) return limited;
      if (!await learnedFoods(db).report(id, c.var.user.userId)) throw httpError(400, 'Only foods in our own library can be reported.');
      return ok(c, { reported: true });
    });
    r.get('/nutrition/foods/:fdcId', c => foods(c, { fdcId: c.req.param('fdcId') }));

    // NutritionService.addMealsFromScan
    r.post('/nutrition/meals/from-scan', async c => {
      if (!ready(c.env)) return passThrough(c);
      const dto = validate<Doc & { items: Doc[] }>(MealFromScan, await readBody(c));
      if (dto.items.length === 0) throw httpError(400, 'Select at least one food to save');
      assertLoggableDate(dto.date as string | undefined);
      const db = dbOf(c.env), { userId, generation } = c.var.user, owner = new ObjectId(userId);
      const key = dto.idempotency_key as string | undefined, hash = key ? scanSaveHash(dto) : '';
      const replay = async () => {
        if (!key) return null;
        const doc = await db.collection('nutrition').findOne({ userId: owner, 'scanSaveReceipts.key': key }, { projection: { scanSaveReceipts: 1 } });
        const receipt = (doc?.scanSaveReceipts as Array<{ key: string; hash: string; mealIds: string[] }> | undefined)?.find(entry => entry.key === key);
        if (!receipt) return null;
        if (receipt.hash !== hash) throw httpError(409, 'This save ID was already used for a different meal.');
        return ok(c, { save_id: receipt.key, meal_ids: receipt.mealIds });
      };
      const existing = await replay();
      if (existing) return existing;

      const prepared = await scannerOf(c.env).prepareSave(userId, dto);
      if (!prepared.ok) throw httpError(prepared.status, prepared.message);
      const { consumptionIds } = prepared, meals = prepared.meals.map(meal => Nutrition.subdoc(meal));
      // One transaction: the scan is marked used and its meals and receipt are stored together, or nothing is.
      const ops: FencedOp[] = [
        { op: 'findOneAndUpdate', coll: 'nutrition', filter: { userId: owner }, update: Nutrition.upsert({}, 'findOneAndUpdate'), upsert: true },
        ...(consumptionIds.length ? [{ op: 'updateOne', coll: 'nutrition', filter: { userId: owner, consumedScanEvidence: { $nin: consumptionIds } }, update: Nutrition.update({ $addToSet: { consumedScanEvidence: { $each: consumptionIds } } }), require: true } as const] : []),
        { op: 'findOneAndUpdate', coll: 'nutrition', filter: { userId: owner, ...(key ? { 'scanSaveReceipts.key': { $ne: key } } : {}) }, returnDocument: 'after', require: true,
          update: Nutrition.update({ $push: { meals: { $each: meals }, ...(key ? { scanSaveReceipts: { key, hash, mealIds: prepared.meals.map(meal => meal.id) } } : {}) } }) },
      ];
      const written = await db.fenced(userId, generation, ops);
      if (written.ok) {
        // A corrected scan is one vote for its old label being another name of the chosen food. It must never delay or fail the save.
        const votes = Promise.all(dto.items.map(async item => {
          const name = item.identification_method === 'corrected' && item.found && item.fdc_id ? scannedName(item.evidence_ref) : null;
          if (name) await learnedFoods(db).vote(item.fdc_id as number, name, userId);
        })).catch(() => console.warn('food_name_vote_failed'));
        try { c.executionCtx.waitUntil(votes); } catch { await votes; } // no execution context in tests
      }
      if (written.ok) return ok(c, key ? { save_id: key, meal_ids: prepared.meals.map(meal => meal.id) } : Nutrition.toJSON(written.results.at(-1) as Doc, { hydrated: true }));
      if (written.reason === 'fence') throw httpError(403, 'Account data is unavailable.');
      // The same save may have landed first (a double tap or a retry): its receipt is the answer.
      const raced = await replay();
      if (raced) return raced;
      throw httpError(409, 'This scan has already been saved.');
    });
  }, { ...deps, rawBody: path => /\/nutrition\/scan(?:\/(?:label|names|nutrition))?$|\/nutrition\/foods\/web$/.test(path) });
}
