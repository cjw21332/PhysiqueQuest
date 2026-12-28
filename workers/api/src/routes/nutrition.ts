// Port of backend nutrition/nutrition.controller.ts + nutrition.service.ts (port map §2.4), collection `nutrition`.
// Left on Render: POST /nutrition/plan/recommend (AI). Scan saves, scans and food search are in routes/foodscan.ts.
import { ObjectId } from 'bson';
import { dataRoutes, fencedWrite, ok, readBody } from '../http/edge';
import { validate } from '../http/validate';
import { DietaryPlan, Meal, Water } from '../schemas/nutrition';
import { defineModel } from '../model';
import { httpError } from '../auth/http';
import { getDb, type Db, type Doc } from '../db';
import type { Env } from '../env';

const COLL = 'nutrition';
export const Nutrition = defineModel({
  defaults: { meals: () => [], scanSaveReceipts: () => [], consumedScanEvidence: () => [], dietaryPlan: () => null, previousCalorieTarget: () => null, water: () => [] },
  subdocDefaults: { calories: null, detail: '', time: '', source: 'Manual', edited: false, protein: null, carbs: null, fat: null },
  subdocPath: 'meals',
});
const MEAL_FIELDS = ['name', 'meal', 'calories', 'detail', 'protein', 'carbs', 'fat', 'saturatedFat', 'transFat', 'fiber', 'sugars', 'addedSugar', 'sodium', 'cholesterol', 'fdcId', 'estWeightG', 'servingQuantity', 'servingUnit', 'servingSizeG'];
const mealNotFound = () => httpError(404, 'Meal not found');

/** Meals and water may be back-filled up to 30 days; a day ahead allows for time zones, nothing further. */
export function assertLoggableDate(date?: string) {
  if (!date) return;
  const day = Date.parse(`${date}T00:00:00Z`), now = Date.now();
  if (!Number.isFinite(day) || day > now + 86400000 || day < now - 31 * 86400000) throw httpError(400, 'Meals and water can be logged for today or up to 30 days back.');
}

const readDoc = async (db: Db, userId: string) => (await db.collection(COLL).findOne({ userId: new ObjectId(userId) })) ?? { meals: [], water: [] };
/** GET /nutrition's body (also part of GET /home). */
export const readNutrition = async (db: Db, userId: string) => Nutrition.toJSON(await readDoc(db, userId), { hydrated: false });

export function nutritionRoutes(deps: { db?: (env: Env) => Db } = {}) {
  const dbOf = (env: Env) => (deps.db ?? getDb)(env);
  const owner = (id: string) => new ObjectId(id);
  const write = async (c: Parameters<typeof ok>[0], update: Doc | Doc[], extra: { upsert?: true; filter?: Doc; missing?: () => Error } = {}) => {
    const updated = await fencedWrite(c, dbOf(c.env), {
      op: 'findOneAndUpdate', coll: COLL, returnDocument: 'after', filter: { userId: owner(c.var.user.userId), ...extra.filter }, update,
      ...(extra.upsert ? { upsert: true as const } : {}), ...(extra.missing ? { require: true as const } : {}),
    }, extra.missing) as Doc;
    return ok(c, Nutrition.toJSON(updated, { hydrated: true }));
  };

  return dataRoutes('nutrition', r => {
    r.get('/nutrition', async c => ok(c, await readNutrition(dbOf(c.env), c.var.user.userId)));

    r.get('/nutrition/water', async c => {
      const water = (await readDoc(dbOf(c.env), c.var.user.userId)).water;
      return water === undefined ? c.body(null, 200) : ok(c, Nutrition.toJSON({ water }, { hydrated: false }).water);
    });

    r.put('/nutrition/plan', async c => {
      const dto = validate<Doc>(DietaryPlan, await readBody(c));
      if ((dto.protein as number) + (dto.carbs as number) + (dto.fat as number) !== 100) throw httpError(400, 'Macro percentages must add up to 100');
      // The DTO instance carries every declared key, so an unsent activity reaches $literal as undefined → stored as null.
      const plan = { goal: dto.goal, calories: dto.calories, protein: dto.protein, carbs: dto.carbs, fat: dto.fat, activity: dto.activity === undefined ? null : dto.activity, startedAt: dto.startedAt ?? new Date().toISOString() };
      return write(c, Nutrition.pipeline([{ $set: {
        previousCalorieTarget: { $cond: [
          { $and: [{ $isNumber: '$dietaryPlan.calories' }, { $ne: ['$dietaryPlan.calories', dto.calories] }] },
          '$dietaryPlan.calories', { $ifNull: ['$previousCalorieTarget', null] },
        ] },
        dietaryPlan: { $literal: plan },
        meals: { $ifNull: ['$meals', []] }, water: { $ifNull: ['$water', []] },
      } }]), { upsert: true });
    });

    r.post('/nutrition/meals', async c => {
      const dto = validate<Doc>(Meal, await readBody(c));
      assertLoggableDate(dto.date as string | undefined);
      const meal = Nutrition.subdoc({ ...dto, id: dto.id || crypto.randomUUID(), date: dto.date || new Date().toISOString().slice(0, 10) });
      return write(c, Nutrition.upsert({ $push: { meals: meal } }, 'findOneAndUpdate'), { upsert: true });
    });

    r.get('/nutrition/meals/from-scan/receipts/:key', async c => {
      const key = c.req.param('key');
      if (!/^[A-Za-z0-9_-]{16,80}$/.test(key)) throw httpError(400, 'Invalid save ID');
      const doc = await dbOf(c.env).collection(COLL).findOne({ userId: owner(c.var.user.userId), 'scanSaveReceipts.key': key });
      const receipt = (doc?.scanSaveReceipts as Array<{ key: string; mealIds: string[] }> | undefined)?.find(entry => entry.key === key);
      return ok(c, receipt ? { status: 'confirmed', save_id: receipt.key, meal_ids: receipt.mealIds } : { status: 'unknown' });
    });

    r.put('/nutrition/meals/:id', async c => {
      const dto = validate<Doc>(Meal, await readBody(c));
      const patch: Doc = { 'meals.$.edited': true };
      for (const key of MEAL_FIELDS) if (dto[key] !== undefined) patch[`meals.$.${key}`] = dto[key];
      return write(c, Nutrition.update({ $set: patch }), { filter: { 'meals.id': c.req.param('id') }, missing: mealNotFound });
    });

    r.delete('/nutrition/meals/:id', async c => {
      const id = c.req.param('id');
      return write(c, Nutrition.update({ $pull: { meals: { id } } }), { filter: { 'meals.id': id }, missing: mealNotFound });
    });

    r.put('/nutrition/water', async c => {
      const dto = validate<{ date: string; glasses: number }>(Water, await readBody(c));
      assertLoggableDate(dto.date);
      return write(c, Nutrition.pipeline([{ $set: {
        meals: { $ifNull: ['$meals', []] },
        water: { $concatArrays: [{ $filter: { input: { $ifNull: ['$water', []] }, as: 'entry', cond: { $ne: ['$$entry.date', { $literal: dto.date }] } } }, { $literal: [{ date: dto.date, glasses: dto.glasses }] }] },
        createdAt: { $ifNull: ['$createdAt', '$$NOW'] },
      } }]), { upsert: true });
    });
  }, deps);
}
