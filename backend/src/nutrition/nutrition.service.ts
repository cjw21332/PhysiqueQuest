import { Inject, Injectable, Optional, BadRequestException, ConflictException, NotFoundException, ServiceUnavailableException, type OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types, type ClientSession } from 'mongoose';
import { randomUUID } from 'node:crypto';
import { DietaryPlanDto, MealDto, MealFromScanDto, WaterDto } from './dto/nutrition.dto.js';
import { Nutrition, type NutritionDocument } from './schemas/nutrition.schema.js';
import { UsdaService } from '../foodscan/services/usda.service.js';
import { readEvidenceProof } from '../foodscan/services/evidence-proof.js';
import { FOOD_DB, learnedFoods, type FoodDb } from '../foodscan/services/learned-foods.js';
import { AccountLifecycleFence } from '../privacy/account-lifecycle-fence.js';
import { prepareScanMeals, scanSaveHash } from './scan-meals.js';

/** Meals and water may be back-filled up to 30 days; a day ahead allows for time zones, nothing further. */
export function assertLoggableDate(date?: string) {
  if (!date) return;
  const day = Date.parse(`${date}T00:00:00Z`), now = Date.now();
  if (!Number.isFinite(day) || day > now + 86400000 || day < now - 31 * 86400000) throw new BadRequestException('Meals and water can be logged for today or up to 30 days back.');
}

@Injectable()
export class NutritionService implements OnModuleInit {
  constructor(@InjectModel(Nutrition.name) private readonly model: Model<Nutrition>, private readonly usda?: UsdaService, @Optional() @Inject(FOOD_DB) private readonly foods?: FoodDb) {}
  private withActiveWrite<T>(userId: string, write: (session: ClientSession) => Promise<T>, generation?: number) {
    return new AccountLifecycleFence(this.model.db).withActiveWrite(userId, write, generation);
  }

  async onModuleInit() {
    // Atomic first-save and per-user idempotency require exactly one document per user.
    // Do not silently proceed if legacy duplicates prevent this index.
    await this.model.collection.createIndex({ userId: 1 }, { unique: true, maxTimeMS: 30_000 });
  }

  async read(userId: string, projection?: string) {
    const query = this.model.findOne({ userId: new Types.ObjectId(userId) });
    if (projection) query.select(projection);
    return await query.lean().exec() ?? { meals: [], water: [] };
  }

  async scanSaveReceipt(userId: string, key: string) {
    if (!/^[A-Za-z0-9_-]{16,80}$/.test(key)) throw new BadRequestException('Invalid save ID');
    const doc = await this.model.findOne({ userId: new Types.ObjectId(userId), 'scanSaveReceipts.key': key }).lean().exec();
    const receipt = doc?.scanSaveReceipts?.find(entry => entry.key === key);
    return receipt ? { status: 'confirmed', save_id: receipt.key, meal_ids: receipt.mealIds } : { status: 'unknown' };
  }

  async get(userId: string): Promise<NutritionDocument> {
    return this.withActiveWrite(userId, async session => this.model.findOneAndUpdate(
      { userId: new Types.ObjectId(userId) },
      { $setOnInsert: { userId: new Types.ObjectId(userId), meals: [], water: [] } },
      { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true, session },
    ));
  }

  async addMeal(userId: string, dto: MealDto): Promise<NutritionDocument> { assertLoggableDate(dto.date);
    const meal = { ...dto, id: dto.id || randomUUID(), date: dto.date || new Date().toISOString().slice(0, 10) };
    return this.withActiveWrite(userId, async session => this.model.findOneAndUpdate(
      { userId: new Types.ObjectId(userId) },
      { $push: { meals: meal } },
      { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true, session },
    ));
  }

  async updateMeal(userId: string, id: string, dto: MealDto): Promise<NutritionDocument> {
    const patch: Record<string, unknown> = { 'meals.$.edited': true };
    for (const key of ['name', 'meal', 'calories', 'detail', 'protein', 'carbs', 'fat', 'saturatedFat', 'transFat', 'fiber', 'sugars', 'addedSugar', 'sodium', 'cholesterol', 'fdcId', 'estWeightG', 'servingQuantity', 'servingUnit', 'servingSizeG'] as const) {
      if (dto[key] !== undefined) patch[`meals.$.${key}`] = dto[key];
    }
    return this.withActiveWrite(userId, async session => {
      const updated = await this.model.findOneAndUpdate(
        { userId: new Types.ObjectId(userId), 'meals.id': id }, { $set: patch }, { returnDocument: 'after', runValidators: true, session },
      );
      if (!updated) throw new NotFoundException('Meal not found');
      return updated;
    });
  }

  async deleteMeal(userId: string, id: string): Promise<NutritionDocument> {
    return this.withActiveWrite(userId, async session => {
    const updated = await this.model.findOneAndUpdate(
      { userId: new Types.ObjectId(userId), 'meals.id': id },
      { $pull: { meals: { id } } },
      { returnDocument: 'after', session },
    );
    if (!updated) throw new NotFoundException('Meal not found');
    return updated;
    });
  }

  async setPlan(userId: string, dto: DietaryPlanDto) {
    if (dto.protein + dto.carbs + dto.fat !== 100) throw new BadRequestException('Macro percentages must add up to 100');
    return this.withActiveWrite(userId, async session => this.model.findOneAndUpdate(
      { userId: new Types.ObjectId(userId) },
      [{ $set: {
        previousCalorieTarget: { $cond: [
          { $and: [{ $isNumber: '$dietaryPlan.calories' }, { $ne: ['$dietaryPlan.calories', dto.calories] }] },
          '$dietaryPlan.calories', { $ifNull: ['$previousCalorieTarget', null] },
        ] },
        dietaryPlan: { $literal: { ...dto, startedAt: dto.startedAt ?? new Date().toISOString() } },
        meals: { $ifNull: ['$meals', []] }, water: { $ifNull: ['$water', []] },
      } }],
      { upsert: true, returnDocument: 'after', updatePipeline: true, session },
    ));
  }

  async setWater(userId: string, dto: WaterDto): Promise<NutritionDocument> { assertLoggableDate(dto.date);
    return this.withActiveWrite(userId, async session => this.model.findOneAndUpdate(
      { userId: new Types.ObjectId(userId) },
      [{ $set: {
        meals: { $ifNull: ['$meals', []] },
        water: { $concatArrays: [{ $filter: { input: { $ifNull: ['$water', []] }, as: 'entry', cond: { $ne: ['$$entry.date', { $literal: dto.date }] } } }, { $literal: [{ date: dto.date, glasses: dto.glasses }] }] },
        createdAt: { $ifNull: ['$createdAt', '$$NOW'] },
      } }],
      { upsert: true, returnDocument: 'after', updatePipeline: true, session },
    ));
  }

  /**
   * Writes one row per selected food. Unmatched items retain null nutrition
   * so they can be reviewed later without inventing zero-calorie values.
   */
  async addMealsFromScan(userId: string, dto: MealFromScanDto): Promise<NutritionDocument | { save_id: string; meal_ids: string[] }> {
    if (dto.items.length === 0) throw new BadRequestException('Select at least one food to save');
    assertLoggableDate(dto.date);

    const key = dto.idempotency_key;
    const hash = key ? scanSaveHash(dto) : '';
    const owner = new Types.ObjectId(userId);
    const generation = await new AccountLifecycleFence(this.model.db).generation(userId);
    const replay = async (session: ClientSession) => {
      const doc = await this.model.findOne({ userId: owner, 'scanSaveReceipts.key': key }).session(session).lean().exec();
      const receipt = doc?.scanSaveReceipts?.find(entry => entry.key === key);
      if (!receipt) return null;
      if (receipt.hash !== hash) throw new ConflictException('This save ID was already used for a different meal.');
      return { save_id: receipt.key, meal_ids: receipt.mealIds };
    };
    if (key) { const existing = await this.withActiveWrite(userId, replay, generation); if (existing) return existing; }

    const { meals, consumptionIds } = await prepareScanMeals(userId, dto, this.usda);

    const saved = await this.withActiveWrite(userId, async session => {
    if (key) {
      // The receipt and all rows are committed together in one user document.
      // Concurrent first saves may race on the existing unique userId index.
      const prior = await replay(session);
      if (prior) return prior;
    }
    if (consumptionIds.length) {
      // The same transaction commits consumption and meal rows. A rollback
      // leaves the evidence usable; concurrent writers cannot both consume it.
      await this.model.findOneAndUpdate({ userId: owner }, { $setOnInsert: { userId: owner, meals: [], water: [] } }, { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true, session });
      const consumed = await this.model.updateOne(
        { userId: owner, consumedScanEvidence: { $nin: consumptionIds } },
        { $addToSet: { consumedScanEvidence: { $each: consumptionIds } } },
        { session },
      );
      if (consumed.matchedCount !== 1) throw new ConflictException('This scan has already been saved.');
    }
    if (key) {
      if (!consumptionIds.length) await this.model.findOneAndUpdate({ userId: owner }, { $setOnInsert: { userId: owner, meals: [], water: [] } }, { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true, session });
      const receipt = { key, hash, mealIds: meals.map(meal => meal.id) };
      const written = await this.model.findOneAndUpdate(
        { userId: owner, 'scanSaveReceipts.key': { $ne: key } },
        { $push: { meals: { $each: meals }, scanSaveReceipts: receipt } },
        { returnDocument: 'after', runValidators: true, session },
      );
      if (written) return { save_id: key, meal_ids: receipt.mealIds };
      const existing = await replay(session);
      if (existing) return existing;
      throw new ServiceUnavailableException('Could not confirm this meal save. Retry with the same save ID.');
    }
    return this.model.findOneAndUpdate(
      { userId: new Types.ObjectId(userId) },
      { $push: { meals: { $each: meals } } },
      { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true, session },
    );
    }, generation);
    void this.voteOnNames(userId, dto).catch(() => undefined);
    return saved;
  }

  /** A corrected scan is one vote for its old label being another name of the chosen food. It never delays or fails the save. */
  private async voteOnNames(userId: string, dto: MealFromScanDto) {
    if (!this.foods) return;
    for (const item of dto.items) {
      const name = item.identification_method === 'corrected' && item.found && item.fdc_id && item.evidence_ref ? readEvidenceProof(item.evidence_ref, userId)?.name : undefined;
      if (name) await learnedFoods(this.foods).vote(item.fdc_id!, name, userId);
    }
  }
}
