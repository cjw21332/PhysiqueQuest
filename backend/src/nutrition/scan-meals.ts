import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import type { MealFromScanDto } from './dto/nutrition.dto.js';
import type { UsdaService } from '../foodscan/services/usda.service.js';
import { mapConcurrent } from '../common/foodscan/http.service.js';
import { AppError, ErrorCode } from '../common/foodscan/errors.js';
import { researchedRecipeById } from '../foodscan/services/researched-recipes.js';
import { verifiedWebNutrition } from '../foodscan/services/web-nutrition.js';
import { readEvidenceProof } from '../foodscan/services/evidence-proof.js';

/** Identifies one save's content, so a reused save ID with different food is refused. */
export const scanSaveHash = (dto: MealFromScanDto) =>
  createHash('sha256').update(JSON.stringify({ meal: dto.meal, date: dto.date ?? null, time: dto.time ?? null, items: dto.items })).digest('hex');

/** Checks the signed evidence and prices every item: the meal rows to store. Shared by Render and the Cloudflare Worker. */
export async function prepareScanMeals(userId: string, dto: MealFromScanDto, usda?: Pick<UsdaService, 'getNutrients'>) {
  const key = dto.idempotency_key;
  const date = dto.date || new Date().toISOString().slice(0, 10);
  // All server-signed observations in one meal must originate from the same
  // analysis. Manual entries have no proof and may be added during review.
  const proofs = dto.items.flatMap(item => item.evidence_ref ? [item.evidence_ref] : []);
  if (new Set(proofs).size !== proofs.length) throw new BadRequestException('A food evidence reference was used more than once.');
  const verifiedProofs = proofs.map(proof => {
    const payload = readEvidenceProof(proof, userId);
    if (!payload) throw new BadRequestException('The food evidence has expired or is invalid. Scan the meal again.');
    return { proof, payload };
  });
  const contexts = verifiedProofs.map(({ payload }) => payload.scan ? JSON.stringify(payload.scan) : 'legacy');
  if (new Set(contexts).size > 1) throw new BadRequestException('Food evidence from different scans cannot be combined.');
  // A whole new-format scan can be saved once, even if only a subset of its
  // items was selected. Legacy references are consumed individually.
  const consumptionIds = [...new Set(verifiedProofs.map(({ proof, payload }) => createHash('sha256').update(payload.scan ? `scan:${payload.scan.id}` : `legacy:${proof}`).digest('hex')))];
  const scanGroupId = key || randomUUID();
  const savedAt = new Date();
  const meals = await mapConcurrent(dto.items, 4, async (item) => {
    if (!Number.isFinite(item.est_weight_g) || !item.est_weight_g || item.est_weight_g <= 0 || item.est_weight_g > 5000) throw new BadRequestException('Each food needs a weight between 0 and 5000 g');
    if ((item.entered_quantity === undefined) !== (item.entered_unit === undefined)) throw new BadRequestException('Quantity and unit must be provided together');
    if (item.entered_quantity !== undefined && item.entered_unit !== undefined) {
      const factors = { g: 1, kg: 1000, oz: 28.349523125, lb: 453.59237 };
      const grams = item.entered_quantity * factors[item.entered_unit];
      if (!Number.isFinite(grams) || grams <= 0 || Math.abs(grams - item.est_weight_g) > 0.11) throw new BadRequestException('The quantity does not match the food weight');
    }
    const trustedEvidence = item.evidence_ref ? readEvidenceProof(item.evidence_ref, userId) : undefined;
    if (item.evidence_ref && !trustedEvidence) throw new BadRequestException('The food evidence has expired or is invalid. Scan the meal again.');
    if (item.found && Boolean(item.fdc_id) === Boolean(item.nutrition_ref)) throw new BadRequestException('Select one nutrition record for each matched food');
    const recipe = item.nutrition_ref ? researchedRecipeById(item.nutrition_ref) ?? verifiedWebNutrition(item.nutrition_ref, userId) : undefined;
    if (item.nutrition_ref && !recipe) throw new BadRequestException('The selected nutrition record is unavailable. Choose another food.');
    if (item.found && item.fdc_id && !usda) throw new BadRequestException('Nutrition verification is unavailable');
    let record;
    try { record = item.found ? recipe ?? await usda!.getNutrients(item.fdc_id!) : undefined; }
    catch (error) {
      if (error instanceof AppError && error.code === ErrorCode.NOT_FOUND) throw new BadRequestException('The selected nutrition record is unavailable. Choose another food.');
      throw new ServiceUnavailableException('Nutrition verification is temporarily unavailable. Try saving again.');
    }
    const per100 = record ? { kcal: record.kcal_per_100g, protein_g: record.protein_g_per_100g, carbs_g: record.carbs_g_per_100g, fat_g: record.fat_g_per_100g } : undefined;
    const amount = (key: 'kcal' | 'protein_g' | 'carbs_g' | 'fat_g') => {
      const value = per100?.[key];
      return value == null ? null : Math.round(value * item.est_weight_g! / 100 * 10) / 10;
    };
    return ({
    id: randomUUID(),
    name: item.food_name,
    meal: dto.meal,
    calories: amount('kcal'),
    detail: record?.description ?? '',
    time: dto.time ?? '',
    source: 'Scanned',
    protein: amount('protein_g'),
    carbs: amount('carbs_g'),
    fat: amount('fat_g'),
    ...(record && 'fiber_g_per_100g' in record && record.fiber_g_per_100g != null ? { fiber: Math.round(record.fiber_g_per_100g * item.est_weight_g! / 100 * 10) / 10 } : {}),
    date,
    // Spread conditionally so an unmatched optional field is absent from the
    // document rather than persisted as an explicit null.
    ...(!item.found || item.fdc_id === undefined ? {} : { fdcId: item.fdc_id }),
    ...(item.confidence === undefined || (item.identification_method && item.identification_method !== 'ai') ? {} : { confidence: item.confidence }),
    ...(item.est_weight_g === undefined ? {} : { estWeightG: item.est_weight_g }),
    ...(item.entered_quantity === undefined ? {} : { servingQuantity: item.entered_quantity, servingUnit: item.entered_unit }),
    ...(record ? { nutritionProvider: record.source ?? 'USDA FoodData Central', nutritionDescription: record.description, nutritionPer100g: per100 } : {}),
    identificationMethod: item.identification_method ?? 'ai',
    ...(item.weight_corrected === undefined ? {} : { weightCorrected: item.weight_corrected }),
    ...(item.preparation_correction?.trim() ? { preparation: item.preparation_correction.trim() } : {}),
    ...(item.added_oil_correction?.trim() ? { addedOil: item.added_oil_correction.trim() } : {}),
    ...(item.evidence ? { foodEvidence: (() => {
      const trusted = trustedEvidence;
      if (!trusted) return {
        name: item.identification_method === 'manual' ? 'user_confirmed' : 'unknown',
        quantity: item.identification_method === 'manual' ? 'user_confirmed' : 'unknown',
        preparation: item.preparation_correction?.trim() ? 'user_confirmed' : 'unknown', added_oil: item.added_oil_correction?.trim() ? 'user_confirmed' : 'unknown',
      };
      return { ...trusted.evidence,
        name: item.food_name !== trusted.name ? 'user_confirmed' : trusted.evidence.name,
        quantity: item.est_weight_g !== trusted.grams ? 'user_confirmed' : trusted.evidence.quantity,
        preparation: item.preparation_correction?.trim() ? 'user_confirmed' : trusted.evidence.preparation,
        added_oil: item.added_oil_correction?.trim() ? 'user_confirmed' : trusted.evidence.added_oil,
      };
    })() } : {}),
    scanSavedAt: savedAt,
    scanGroupId,
  }); });
  return { meals, consumptionIds };
}
