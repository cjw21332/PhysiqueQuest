import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { FoodScanConfigService } from '../common/foodscan/foodscan-config.js';
import { AppError, ErrorCode } from '../common/foodscan/errors.js';
import { currentDeadline, remainingMs, runWithDeadline } from '../common/foodscan/deadline-context.js';
import { mapConcurrent } from '../common/foodscan/http.service.js';
import { AI_VISION_PROVIDER, type VisionProvider, type DetectedItem } from './services/vision-provider.js';
import { UsdaService } from './services/usda.service.js';
import { foodSearchTerms } from './services/food-synonyms.js';
import { libraryFoodByName, mealGuides, searchLibrary } from './services/food-library.js';
import { researchedRecipeByName } from './services/researched-recipes.js';
import { findOnWeb, signedWebNutrition } from './services/web-nutrition.js';
import { FOOD_DB, learnedFoods, type FoodDb, type LearnedFoods } from './services/learned-foods.js';
import { labelItemFromReading, LABEL_UNREADABLE, readNutritionLabel } from './services/nutrition-label.js';
import { issueEvidenceProof, readEvidenceProof } from './services/evidence-proof.js';
import { attributeEvidence } from './services/evidence-attribution.js';
import type { TokenUsage } from './foodscan-usage.service.js';
import {
  analyzeRequestSchema,
  analyzeResponseSchema,
  nutritionRequestSchema,
  webFoodRequestSchema,
  type ScanMatch,
  type ScanNutritionResponse,
  FoodScanSchemasService,
  ImagePayloadError,
  type AnalyzedItem,
  type AnalyzeResponse,
  type FoodCandidate,
  type FoodDetailResponse,
  type Macros,
} from './foodscan.schemas.js';

/** Upper bound on concurrent USDA lookups for a single image. */
const USDA_CONCURRENCY = 4;
/** The app already shows the foods while this runs, so a web search gets the time it needs. */
const WEB_BUDGET_MS = 30_000;

function round(n: number): number {
  return Math.round(n * 10) / 10;
}
function scale(value: number | null, factor: number): number | null {
  return value === null ? null : round(value * factor);
}

function titleCase(s: string): string {
  return s.toLowerCase().replace(/\b\w+/g, (c) => c.charAt(0).toUpperCase() + c.slice(1));
}

function zeroMacros(): Macros {
  return { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 };
}

/** Maps an image validation failure onto the right status code. */
function imageErrorToAppError(err: ImagePayloadError): AppError {
  switch (err.reason) {
    case 'too_large':
      return new AppError(ErrorCode.PAYLOAD_TOO_LARGE, err.message, { details: err.details });
    case 'unrecognized_format':
    case 'image/gif':
    case 'image/svg+xml':
      return new AppError(ErrorCode.UNSUPPORTED_MEDIA_TYPE, err.message, {
        details: { reason: err.reason },
      });
    default:
      if (err.reason.startsWith('image/')) {
        return new AppError(ErrorCode.UNSUPPORTED_MEDIA_TYPE, err.message, {
          details: { reason: err.reason },
        });
      }
      return new AppError(ErrorCode.INVALID_REQUEST, err.message);
  }
}

type Named = Pick<DetectedItem, 'food_name' | 'localName' | 'searchTerms' | 'isComposite'> & { /** The name holds the user's own words, so it is never published as a food's name. */ private?: boolean };
/** Best name first: a dish is known by its local name, "boiled pork" says less than "nilagang baboy". */
const namesOf = (food: Named) => [...(food.isComposite && food.localName ? [food.localName, food.food_name] : [food.food_name])];
type Match = Awaited<ReturnType<UsdaService['lookupFood']>> | Awaited<ReturnType<UsdaService['getNutrients']>> | ReturnType<typeof signedWebNutrition> | ReturnType<typeof researchedRecipeByName>;
/** Foods the app has its own record for; needs no network. */
const knownFood = (food: Named): Match => researchedRecipeByName(food.food_name, [...(food.searchTerms ?? []), ...(food.localName ? [food.localName] : [])]) ?? libraryFoodByName(food.food_name, food.localName);

function nutritionOf(grams: number, nut: NonNullable<Match>): ScanMatch {
  const factor = grams / 100, fiber = 'fiber_g_per_100g' in nut ? { fiber_g: nut.fiber_g_per_100g } : {};
  return {
    found: true,
    ...('fdcId' in nut ? { fdc_id: nut.fdcId, ...('source' in nut && nut.source ? { nutrition_source: nut.source } : {}) } : { nutrition_ref: nut.nutrition_ref, nutrition_source: nut.source, ...('reference_ingredients' in nut && Array.isArray(nut.reference_ingredients) ? { reference_ingredients: nut.reference_ingredients } : {}) }),
    description: titleCase(nut.description),
    kcal: scale(nut.kcal_per_100g, factor), protein_g: scale(nut.protein_g_per_100g, factor), carbs_g: scale(nut.carbs_g_per_100g, factor), fat_g: scale(nut.fat_g_per_100g, factor),
    per_100g: { kcal: nut.kcal_per_100g, protein_g: nut.protein_g_per_100g, carbs_g: nut.carbs_g_per_100g, fat_g: nut.fat_g_per_100g, ...fiber },
  };
}

@Injectable()
export class FoodScanService {
  private readonly logger = new Logger(FoodScanService.name);

  constructor(
    private readonly config: FoodScanConfigService,
    private readonly schemas: FoodScanSchemasService,
    @Inject(AI_VISION_PROVIDER) private readonly vision: VisionProvider,
    private readonly usda: UsdaService,
    @Optional() @Inject(FOOD_DB) db?: FoodDb,
  ) { this.learned = db && learnedFoods(db); }
  private readonly learned?: LearnedFoods;

  /** A food learned earlier. The library being unreachable only means a slower lookup. */
  private async learnedFood(food: Named): Promise<Match> {
    try { return await this.learned?.find(namesOf(food)); }
    catch { this.logger.warn({ event: 'learned_foods_unavailable' }); return undefined; }
  }

  private mayAskWeb = async (userId: string) => !this.learned || await this.learned.allowWeb(userId).catch(() => true);

  /** Searches the web once and keeps the answer for everyone. */
  private async fromWeb(food: Named, userId: string, onUsage?: (usage: TokenUsage | null) => void, counted = false): Promise<Match> {
    if (!counted && !await this.mayAskWeb(userId)) { this.logger.warn({ event: 'web_food_daily_limit' }); return undefined; }
    const web = await findOnWeb([food.food_name, ...(food.localName ? [food.localName] : []), ...(food.searchTerms ?? [])], onUsage, food.isComposite);
    if (!web) return undefined;
    if (this.learned) try { return await this.learned.learn(food.private ? web.entry.name : namesOf(food)[0], web); }
    catch { this.logger.warn({ event: 'learned_food_not_saved' }); }
    return signedWebNutrition(web.entry, userId);
  }

  /**
   * Identifies the food in an image and prices each detected item.
   *
   * `rawBody` is the unparsed request body. It is validated here rather than by
   * a DTO so Zod stays the single authority for the contract; the body is typed
   * `unknown` at the controller so the global ValidationPipe skips it.
   */
  /** Reads a photographed Nutrition Facts panel into one reviewable scan item, using the same request contract as analyze(). */
  async analyzeLabel(rawBody: unknown, requestId: string, onUsage: ((usage: TokenUsage | null) => void) | undefined, userId: string): Promise<AnalyzeResponse> {
    const body = analyzeRequestSchema.parse(rawBody);
    let image;
    try { image = this.schemas.normalizeImagePayload(body.image, body.mimeType); }
    catch (err) { if (err instanceof ImagePayloadError) throw imageErrorToAppError(err); throw err; }
    const item = labelItemFromReading(await readNutritionLabel(image.base64, image.mimeType, onUsage), userId);
    if (!item) throw new AppError(ErrorCode.INVALID_REQUEST, LABEL_UNREADABLE);
    const totals = { kcal: item.kcal, protein_g: item.protein_g, carbs_g: item.carbs_g, fat_g: item.fat_g };
    return analyzeResponseSchema.parse({ request_id: requestId, items: [item], unmatched: [], totals, degraded: false });
  }

  async analyze(rawBody: unknown, requestId: string, onUsage?: (usage: TokenUsage | null) => void, userId?: string, namesFirst = false): Promise<AnalyzeResponse> {
    const cfg = this.config.value;

    // Validation runs before any credential or provider is touched, so a
    // malformed request costs nothing.
    const body = analyzeRequestSchema.parse(rawBody);

    let image;
    try {
      image = this.schemas.normalizeImagePayload(body.image, body.mimeType);
    } catch (err) {
      if (err instanceof ImagePayloadError) throw imageErrorToAppError(err);
      throw err;
    }

    const visionStarted = Date.now();
    let detected: DetectedItem[];
    try {
      detected = body.description?.trim() ? await this.vision.detectFoods(image.base64, image.mimeType, onUsage, body.description.trim()) : await this.vision.detectFoods(image.base64, image.mimeType, onUsage);
      this.logger.log(`vision_completed request_id=${requestId} duration_ms=${Date.now() - visionStarted}`);
    } catch (error) {
      this.logger.warn(`vision_failed request_id=${requestId} duration_ms=${Date.now() - visionStarted} category=${error instanceof AppError ? error.code : 'unknown'}`);
      throw error;
    }

    if (detected.length === 0) {
      // A valid image with no recognisable food is a successful outcome.
      const empty: AnalyzeResponse = {
        request_id: requestId,
        items: [],
        unmatched: [],
        totals: zeroMacros(),
        degraded: false,
      };
      return analyzeResponseSchema.parse(empty);
    }

    // The app can ask for the names first: known foods are priced at once and `pending` lists the rest for scanNutrition().
    const known = namesFirst && userId ? await Promise.all(detected.map(food => knownFood(food) ?? this.learnedFood(food))) : undefined;
    const pending = known?.flatMap((match, index) => (match ? [] : [index])) ?? [];
    const { results, degraded } = known && pending.length ? { results: known, degraded: false } : await this.lookupNutrition(detected.map(food => ({ ...food, private: attributeEvidence(food, body.description).name === 'user_confirmed' })), requestId, onUsage, userId);

    const items: AnalyzedItem[] = [];
    const unmatched: string[] = [];

    const scan = { id: randomUUID(), image: createHash('sha256').update(image.base64).digest('hex'), analysis: createHash('sha256').update(JSON.stringify(detected)).digest('hex') };
    detected.forEach((d, i) => {
      const nut = results[i];
      const evidence = attributeEvidence(d, body.description);
      const evidence_ref = userId ? issueEvidenceProof(userId, d.food_name, d.est_weight_g, evidence, scan) : undefined;
      if (!nut) {
        unmatched.push(d.food_name);
        items.push({
          food_name: d.food_name,
          est_weight_g: d.est_weight_g,
          confidence: d.confidence,
          localName: d.localName, searchTerms: d.searchTerms, isComposite: d.isComposite, portionDescription: d.portionDescription,
          portion_method: 'visual_estimate', portion_confidence: null, region_confidence: null, weight_min_g: null, weight_max_g: null,
          found: false,
          evidence,
          ...(evidence_ref ? { evidence_ref } : {}),
          kcal: null, protein_g: null, carbs_g: null, fat_g: null,
        });
        return;
      }

      items.push({
        // Preserve the model's exact item label: scan results are sent back to
        // the meal endpoint verbatim, so changing this field breaks the contract.
        food_name: d.food_name,
        est_weight_g: d.est_weight_g,
        confidence: d.confidence,
        localName: d.localName, searchTerms: d.searchTerms, isComposite: d.isComposite, portionDescription: d.portionDescription,
        portion_method: 'visual_estimate', portion_confidence: null, region_confidence: null, weight_min_g: null, weight_max_g: null,
        evidence,
        ...(evidence_ref ? { evidence_ref } : {}),
        ...nutritionOf(d.est_weight_g, nut),
      });
    });

    const total = (key: 'kcal' | 'protein_g' | 'carbs_g' | 'fat_g') =>
      items.some(item => item[key] === null) ? null : round(items.reduce((sum, item) => sum + item[key]!, 0));
    const response: AnalyzeResponse = {
      request_id: requestId,
      items,
      unmatched,
      totals: {
        kcal: total('kcal'),
        protein_g: total('protein_g'),
        carbs_g: total('carbs_g'),
        fat_g: total('fat_g'),
      },
      degraded,
      ...mealGuides(items, body.description),
      ...(pending.length ? { pending } : {}),
    };

    this.logger.log(
      `analysis_completed request_id=${requestId} duration_ms=${Date.now() - visionStarted}`
    );

    return analyzeResponseSchema.parse(response);
  }

  private async lookupNutrition(detected: Named[], requestId: string, onUsage?: (usage: TokenUsage | null) => void, userId?: string, budgetMs = 10_000): Promise<{ results: Match[]; degraded: boolean }> {
    // Bounded concurrency instead of a serial await loop, which made an
    // eight-item photo cost sixteen sequential round trips.
    let degraded = false;
    const deadline = currentDeadline();
    // Return recognized foods promptly even if a nutrition provider is slow.
    const nutritionBudget = Math.max(0, Math.min(budgetMs, remainingMs(deadline) - 1500));
    const nutritionAbort = new AbortController();
    let nutritionTimer: ReturnType<typeof setTimeout> | undefined;
    const results: Match[] = new Array(detected.length);
    const lookup = runWithDeadline({ signal: nutritionAbort.signal, deadlineAt: Date.now() + nutritionBudget }, () => mapConcurrent(detected.map((food, index) => ({ food, index })), USDA_CONCURRENCY, async ({ food: d, index }) => {
      const result = await (async () => {
      if (nutritionAbort.signal.aborted) return undefined;
      try {
        const known = knownFood(d) ?? await this.learnedFood(d);
        if (known) return known;
        const genericTokens = new Set(['chicken', 'turkey', 'shrimp', 'prawns', 'seafood', 'vegetable', 'vegetables', 'cooked', 'fried', 'grilled', 'stewed', 'soup', 'with']);
        const nameTokens = foodSearchTerms(d.food_name)[0].split(' ').filter(token => token.length >= 5 && !genericTokens.has(token));
        // A generic ingredient alias for a mixed dish is not a reliable match
        // for the complete dish. Preserve uncertainty instead of substituting it.
        const aliases = [...(d.searchTerms ?? []), ...(d.localName ? [d.localName] : [])].filter(term => !d.isComposite || nameTokens.some(token => foodSearchTerms(term).some(alias => alias.split(' ').includes(token))));
        let webLookup: Promise<Match> | undefined;
        for (const term of [...new Set([d.food_name, ...aliases].flatMap(foodSearchTerms))]) {
          if (nutritionAbort.signal.aborted) return undefined;
          try {
            const result = await this.usda.lookupFood(term, false);
            if (result) {
              const incomplete = [result.kcal_per_100g, result.protein_g_per_100g, result.carbs_g_per_100g, result.fat_g_per_100g].some(value => value === null);
              if (incomplete && userId && !nutritionAbort.signal.aborted) {
                return await (webLookup ?? this.fromWeb(d, userId, onUsage)) ?? result;
              }
              return result;
            }
          } catch {
            // A failed search term should not prevent another name for the same food from matching.
            degraded = true;
            this.logger.warn({ event: 'nutrition_lookup_failed', request_id: requestId });
          }
          if (!webLookup && userId && !nutritionAbort.signal.aborted) webLookup = this.fromWeb(d, userId, onUsage);
        }
        return webLookup ? await webLookup : undefined;
      } catch {
        // A single failed nutrition lookup must not fail the whole analysis:
        // the caller can still show the detected items.
        degraded = true;
        this.logger.warn({ event: 'nutrition_lookup_failed', request_id: requestId });
        return undefined;
      }
      })();
      if (!nutritionAbort.signal.aborted) results[index] = result;
      return result;
    }));
    if (Number.isFinite(nutritionBudget)) {
      const completed = await Promise.race([
        lookup.then(() => true),
        new Promise<false>(resolve => { nutritionTimer = setTimeout(() => { nutritionAbort.abort(); resolve(false); }, nutritionBudget); }),
      ]);
      if (!completed) degraded = true;
    } else {
      (await lookup).forEach((value, index) => { results[index] = value; });
    }
    if (nutritionTimer) clearTimeout(nutritionTimer);
    return { results, degraded };
  }

  /** The scan a second request belongs to, or null when its first food was not signed for this user. */
  scanIdOf(rawBody: unknown, userId: string): string | null {
    const parsed = nutritionRequestSchema.safeParse(rawBody);
    return parsed.success ? readEvidenceProof(parsed.data.items[0].evidence_ref, userId)?.scan?.id ?? null : null;
  }

  /** Second half of a names-first scan. Only foods signed by that one scan are looked up, under the names it found. */
  async scanNutrition(rawBody: unknown, requestId: string, scanId: string, onUsage: ((usage: TokenUsage | null) => void) | undefined, userId: string): Promise<ScanNutritionResponse> {
    const { items } = nutritionRequestSchema.parse(rawBody);
    const named = items.map(({ evidence_ref, ...rest }) => {
      const proof = readEvidenceProof(evidence_ref, userId);
      if (proof?.scan?.id !== scanId) throw new AppError(ErrorCode.INVALID_REQUEST, 'The food evidence has expired or is invalid. Scan the meal again.');
      return { ...rest, food_name: proof.name, est_weight_g: proof.grams, private: proof.evidence.name === 'user_confirmed' };
    });
    const { results, degraded } = await this.lookupNutrition(named, requestId, onUsage, userId, WEB_BUDGET_MS);
    return { request_id: requestId, matches: results.length ? named.map((food, index) => (results[index] ? nutritionOf(food.est_weight_g, results[index]!) : null)) : named.map(() => null), degraded };
  }

  /** Everything that matches: our own foods, then learned ones, then USDA page by page. */
  async searchFoods(q: string, requestId: string, page = 1): Promise<{ request_id: string; candidates: FoodCandidate[]; more: boolean }> {
    const own: FoodCandidate[] = page > 1 ? [] : [...searchLibrary(q).map(food => ({ fdc_id: food.fdcId, id: `library:${food.fdcId}`, source: 'PhysiqueQuest', description: food.description, data_type: food.dataType })),
      ...await (this.learned?.search(q) ?? Promise.resolve([])).catch(() => [])];
    let found: Awaited<ReturnType<UsdaService['searchCandidates']>> = { foods: [], more: false };
    try { found = await this.usda.searchCandidates(foodSearchTerms(q)[0], page); }
    catch (error) { if (!own.length) throw error; }
    const candidates = [...own, ...found.foods.filter(food => own.every(item => item.fdc_id !== food.fdc_id))];
    this.logger.log(`food_search request_id=${requestId} result_count=${candidates.length}`);
    return { request_id: requestId, candidates, more: found.more };
  }

  /** "Search the web" for a typed name. The page's own spelling becomes the food's name, not what was typed. */
  async webFood(rawBody: unknown, requestId: string, onUsage: ((usage: TokenUsage | null) => void) | undefined, userId: string): Promise<{ request_id: string; food: FoodDetailResponse | null; limited?: true }> {
    const { name } = webFoodRequestSchema.parse(rawBody), typed: Named = { food_name: name, searchTerms: [], isComposite: false, private: true };
    const known = knownFood(typed) ?? await this.learnedFood(typed);
    if (!known && !await this.mayAskWeb(userId)) return { request_id: requestId, food: null, limited: true };
    const found = known ?? await this.fromWeb(typed, userId, onUsage, true);
    return { request_id: requestId, food: found && 'fdcId' in found ? this.detail(found, requestId) : null };
  }

  async getFood(fdcId: number, requestId: string): Promise<FoodDetailResponse> {
    return this.detail(await this.usda.getNutrients(fdcId), requestId);
  }

  private detail(nut: Awaited<ReturnType<UsdaService['getNutrients']>>, requestId: string): FoodDetailResponse {
    return {
      request_id: requestId,
      fdc_id: nut.fdcId,
      id: `usda:${nut.fdcId}`,
      source: nut.source ? 'PhysiqueQuest' : 'USDA',
      description: nut.description,
      data_type: nut.dataType,
      ...(nut.servingSizeG ? { serving_size_g: nut.servingSizeG } : {}),
      per_100g: {
        kcal: nut.kcal_per_100g,
        protein_g: nut.protein_g_per_100g,
        carbs_g: nut.carbs_g_per_100g,
        fat_g: nut.fat_g_per_100g,
        ...(nut.fiber_g_per_100g === undefined ? {} : { fiber_g: nut.fiber_g_per_100g }),
      },
    };
  }
}

export type { DetectedItem };
