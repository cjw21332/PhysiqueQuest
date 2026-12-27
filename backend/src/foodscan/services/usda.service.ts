import { libraryFood } from './food-library.js';
import { Inject, Injectable, Optional } from '@nestjs/common';
import { FOOD_DB, isLearnedId, learnedFoods, type FoodDb } from './learned-foods.js';
import { FoodScanConfigService } from '../../common/foodscan/foodscan-config.js';
import { notFound, serviceUnavailable } from '../../common/foodscan/errors.js';
import { HttpService } from '../../common/foodscan/http.service.js';
import type { FoodCandidate } from '../foodscan.schemas.js';

const NUTRIENT_IDS = {
  kcal: 1008,
  protein: 1003,
  carbs: 1005,
  fat: 1004,
};

interface UsdaNutrient {
  nutrientId?: number;
  nutrientNumber?: string;
  unitName?: string;
  nutrient?: { id?: number; number?: string; name?: string; unitName?: string };
  value?: number;
  amount?: number;
}

interface UsdaFood {
  fdcId: number;
  description: string;
  dataType: string;
  foodNutrients?: UsdaNutrient[];
  labelNutrients?: Record<string, { value: number }>;
  servingSize?: number;
  servingSizeUnit?: string;
  foodPortions?: { gramWeight?: number; modifier?: string; amount?: number }[];
}

export interface NutrientResult {
  fdcId: number;
  description: string;
  dataType: string;
  kcal_per_100g: number | null;
  protein_g_per_100g: number | null;
  carbs_g_per_100g: number | null;
  fat_g_per_100g: number | null;
  fiber_g_per_100g?: number | null;
  servingSizeG?: number;
  source?: string;
}

/**
 * Bounded TTL cache.
 *
 * A plain Map with no eviction lets any caller grow it without limit by sending
 * unique search terms. This caps both entry count and lifetime.
 */
class BoundedCache<T> {
  private readonly map = new Map<string, { value: T; expiresAt: number }>();

  constructor(
    private readonly maxEntries: number,
    private readonly ttlMs: number
  ) {}

  get(key: string): T | undefined {
    const hit = this.map.get(key);
    if (!hit) return undefined;
    if (hit.expiresAt <= Date.now()) {
      this.map.delete(key);
      return undefined;
    }
    // Refresh recency for the LRU eviction below.
    this.map.delete(key);
    this.map.set(key, hit);
    return hit.value;
  }

  set(key: string, value: T): void {
    if (this.map.has(key)) this.map.delete(key);
    this.map.set(key, { value, expiresAt: Date.now() + this.ttlMs });
    while (this.map.size > this.maxEntries) {
      const oldest = this.map.keys().next();
      if (oldest.done) break;
      this.map.delete(oldest.value);
    }
  }

  get size(): number {
    return this.map.size;
  }
}

// USDA allows roughly 1000 requests per hour per IP; a one-hour TTL keeps the
// cache useful without pushing a steady caller over that ceiling.
const detailCache = new BoundedCache<NutrientResult>(2000, 60 * 60 * 1000);
const searchCache = new BoundedCache<UsdaFood>(1000, 60 * 60 * 1000);
// Cache only successful empty searches, never errors, to avoid repeating
// identical requests for foods absent from the database.
const missingSearchCache = new BoundedCache<boolean>(1000, 10 * 60 * 1000);

@Injectable()
export class UsdaService {
  constructor(
    private readonly config: FoodScanConfigService,
    private readonly http: HttpService,
    @Optional() @Inject(FOOD_DB) private readonly db?: FoodDb,
  ) {}

  private requireConfigured(): void {
    if (!this.config.value.usda.configured) {
      throw serviceUnavailable('Nutrition data source is not configured on this service', {
        missing_env: 'USDA_API_KEY',
      });
    }
  }

  private search(query: string, pageSize: number, dataTypes: readonly string[], pageNumber = 1) {
    const cfg = this.config.value;
    // USDA requires the key as a query parameter, so this URL is a secret in
    // transit. It is never logged; safeUrl() strips the query string.
    const url = new URL(`${cfg.usda.base.replace(/\/$/, '')}/foods/search`);
    url.search = new URLSearchParams({
      api_key: cfg.usda.apiKey,
    }).toString();
    // USDA's JSON search avoids intermittent nginx 400s observed on GET searches.
    return this.http.fetchJson<{ foods?: UsdaFood[]; totalPages?: number }>(url.toString(), {
      upstream: 'nutrition database',
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ query, pageSize, dataType: dataTypes, ...(pageNumber > 1 ? { pageNumber } : {}) }),
      retryServerErrors: true,
    });
  }

  private async searchFood(query: string, allowBranded: boolean): Promise<UsdaFood | undefined> {
    this.requireConfigured();
    const key = `${allowBranded ? 'all' : 'generic'}:${normalizeFoodDescription(query)}`;
    const cached = searchCache.get(key);
    if (cached) return cached;
    if (missingSearchCache.get(key)) return undefined;

    const tokens = foodSearchTokens(query);
    if (!tokens.length) return undefined;
    // Search generic prepared foods before products so branded results cannot
    // crowd the generic matches out of the provider's first page.
    const data = await this.search(query, 25, ['Foundation', 'SR Legacy', 'Survey (FNDDS)']);
    const eligible = (foods: UsdaFood[]) => foods.filter(food => food.fdcId && food.description &&
      tokens.every(token => foodSearchTokens(food.description).includes(token)) && compatiblePreparation(tokens, foodSearchTokens(food.description)));
    let foods = eligible(data.foods || []);
    if (allowBranded && !foods.some(food => nutrientCount(food) === 4)) {
      const products = await this.search(query, 25, ['Branded']);
      foods = [...foods, ...eligible(products.foods || [])];
    }
    foods.sort((a, b) => nutrientCount(b) - nutrientCount(a) ||
      foodSearchScore(b, tokens) - foodSearchScore(a, tokens));
    const best = foods[0];
    if (best) searchCache.set(key, best);
    else missingSearchCache.set(key, true);
    return best;
  }

  async getNutrients(fdcId: number): Promise<NutrientResult> {
    const own = libraryFood(fdcId);
    if (own) return own;
    if (isLearnedId(fdcId)) {
      const learned = this.db && await learnedFoods(this.db).record(fdcId);
      if (!learned) throw notFound('No food record exists for that identifier');
      return learned;
    }
    this.requireConfigured();
    const cached = detailCache.get(String(fdcId));
    if (cached) return cached;

    const cfg = this.config.value;
    const url = `${cfg.usda.base}/food/${fdcId}?api_key=${encodeURIComponent(cfg.usda.apiKey)}`;
    const data = await this.http.fetchJson<UsdaFood>(url, {
      upstream: 'nutrition database',
      retryServerErrors: true,
    });

    if (!data?.fdcId || data.fdcId !== fdcId || typeof data.description !== 'string' || !data.description.trim()) throw notFound('No food record exists for that identifier');

    const { kcal, protein, carbs, fat } = parseNutrients(data);
    const result: NutrientResult = {
      fdcId: data.fdcId,
      description: data.description,
      dataType: data.dataType,
      kcal_per_100g: kcal,
      protein_g_per_100g: protein,
      carbs_g_per_100g: carbs,
      fat_g_per_100g: fat,
      servingSizeG: data.servingSizeUnit?.toLowerCase() === 'g' && data.servingSize && data.servingSize > 0
        ? data.servingSize
        : undefined,
    };
    detailCache.set(String(fdcId), result);
    return result;
  }

  async lookupFood(foodName: string, allowBranded = true): Promise<NutrientResult | undefined> {
    const food = await this.searchFood(foodName, allowBranded);
    if (!food) return undefined;

    // Search values and detail values belong to the same FDC record. Never
    // fill missing macros from an unrelated food, or turn missing data into zero.
    const { kcal, protein, carbs, fat } = parseNutrients(food);
    const summary: NutrientResult = {
      fdcId: food.fdcId, description: food.description, dataType: food.dataType,
      kcal_per_100g: kcal, protein_g_per_100g: protein,
      carbs_g_per_100g: carbs, fat_g_per_100g: fat,
    };
    try {
      const detail = await this.getNutrients(food.fdcId);
      const result = { ...detail,
        kcal_per_100g: detail.kcal_per_100g ?? kcal,
        protein_g_per_100g: detail.protein_g_per_100g ?? protein,
        carbs_g_per_100g: detail.carbs_g_per_100g ?? carbs,
        fat_g_per_100g: detail.fat_g_per_100g ?? fat,
      };
      return [result.kcal_per_100g, result.protein_g_per_100g, result.carbs_g_per_100g, result.fat_g_per_100g].every(value => value === null) ? undefined : result;
    } catch (error) {
      if (nutrientCount(food) === 0) throw error;
      return summary;
    }
  }

  /** One page of USDA matches, plain foods before products. `more` says another page exists. */
  async searchCandidates(query: string, page = 1): Promise<{ foods: FoodCandidate[]; more: boolean }> {
    this.requireConfigured();
    const data = await this.search(query, 25, ['Foundation', 'SR Legacy', 'Survey (FNDDS)', 'Branded'], page);

    const foods = (data.foods || []).filter((food) => food.fdcId && food.description);
    const nonBranded = foods.filter((food) => food.dataType !== 'Branded');
    // Neutral ingredient records first when the query has enough of them, so
    // "egg" does not open with product names like Just Egg.
    const productsLast = nonBranded.length >= 3;
    const queryTokens = foodSearchTokens(query);
    const ranked = foods
      .map((food) => ({ food, score: foodSearchScore(food, queryTokens) }))
      .sort((left, right) => (productsLast ? Number(left.food.dataType === 'Branded') - Number(right.food.dataType === 'Branded') : 0) || right.score - left.score);

    const candidates: FoodCandidate[] = [];
    const seenNames = new Set<string>();
    for (const { food } of ranked) {
      const normalized = normalizeFoodDescription(food.description);
      if (seenNames.has(normalized)) continue;
      const tokens = foodSearchTokens(food.description);
      // Drop near-identical USDA records, but keep meaningful varieties such
      // as egg white, yolk, scrambled, or hard-boiled.
      const redundant = candidates.some((candidate) => tokenSimilarity(tokens, foodSearchTokens(candidate.description)) >= 0.82);
      if (redundant) continue;
      seenNames.add(normalized);
      candidates.push({ fdc_id: food.fdcId, id: `usda:${food.fdcId}`, source: 'USDA', description: food.description, data_type: food.dataType });
    }
    return { foods: candidates, more: (data.totalPages ?? 1) > page };
  }
}

const FOOD_SEARCH_STOP_WORDS = new Set(['and', 'or', 'with', 'of', 'the', 'fresh', 'food', 'foods']);

/** A raw or processed record is unsafe to select automatically for an unspecified meal. */
function compatiblePreparation(query: string[], description: string[]): boolean {
  const excludedUnlessRequested = ['raw', 'uncooked', 'unprepared', 'frozen', 'canned', 'pickled', 'cured', 'smoked', 'dried', 'dehydrated', 'fried', 'breaded', 'battered', 'mature', 'sausage', 'bacon', 'ham', 'processed', 'glutinous', 'sticky', 'noodle', 'pasta', 'flour', 'rice', 'beef', 'pork', 'chicken', 'turkey', 'lamb', 'shrimp', 'fish', 'tuna'];
  return !description.some(token => ['excluding', 'except', 'without'].includes(token)) && !excludedUnlessRequested.some(term => { const token = foodSearchTokens(term)[0]; return description.includes(token) && !query.includes(token); });
}

function foodSearchTokens(value: string): string[] {
  return normalizeFoodDescription(value)
    .split(' ')
    .filter((token) => token && !FOOD_SEARCH_STOP_WORDS.has(token))
    .map((token) => token.length > 4 && token.endsWith('s') ? token.slice(0, -1) : token);
}

function normalizeFoodDescription(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
}

function foodSearchScore(food: UsdaFood, queryTokens: string[]): number {
  const description = normalizeFoodDescription(food.description);
  const tokens = new Set(foodSearchTokens(description));
  const matched = queryTokens.filter((token) => tokens.has(token) || [...tokens].some((candidate) => candidate.startsWith(token)));
  const dataTypeScore = food.dataType === 'Foundation' ? 40
    : food.dataType === 'SR Legacy' ? 32
      : food.dataType.startsWith('Survey') ? 20
        : -30;
  return dataTypeScore + matched.length * 24 + (matched.length === queryTokens.length ? 20 : 0)
    + (description.startsWith(queryTokens.join(' ')) ? 12 : 0);
}

function tokenSimilarity(left: string[], right: string[]): number {
  const a = new Set(left);
  const b = new Set(right);
  const union = new Set([...a, ...b]);
  if (!union.size) return 1;
  let intersection = 0;
  for (const token of a) if (b.has(token)) intersection += 1;
  return intersection / union.size;
}

function nutrientCount(food: UsdaFood): number {
  return Object.values(parseNutrients(food)).filter(value => value !== null).length;
}

function nutrientId(n: UsdaNutrient): number | undefined {
  const legacy: Record<string, number> = { '208': 1008, '203': 1003, '204': 1004, '205': 1005 };
  return n.nutrient?.id ?? n.nutrientId ?? legacy[n.nutrient?.number ?? n.nutrientNumber ?? ''];
}

function parseNutrients(data: UsdaFood): {
  kcal: number | null;
  protein: number | null;
  carbs: number | null;
  fat: number | null;
} {
  const nu = data.foodNutrients || [];
  const get = (id: number) => {
    const n = nu.find((x) => nutrientId(x) === id);
    const value = n?.value ?? n?.amount;
    return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;
  };
  const energy = (id: number) => {
    const n = nu.find((x) => nutrientId(x) === id && (!((x.nutrient?.unitName ?? x.unitName)) || (x.nutrient?.unitName ?? x.unitName)?.toLowerCase() === 'kcal'));
    const value = n?.value ?? n?.amount;
    return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;
  };
  let kcal = energy(2048) ?? energy(2047) ?? energy(NUTRIENT_IDS.kcal);
  let protein = get(NUTRIENT_IDS.protein);
  let carbs = get(NUTRIENT_IDS.carbs);
  let fat = get(NUTRIENT_IDS.fat);
  // Label nutrients are per serving. Only use them when a mass conversion is known.
  if (data.labelNutrients && data.servingSize && data.servingSize > 0 && data.servingSizeUnit?.toLowerCase() === 'g') {
    const factor = 100 / data.servingSize;
    const label = (key: string) => {
      const value = data.labelNutrients?.[key]?.value;
      return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value * factor : undefined;
    };
    kcal ??= label('calories');
    protein ??= label('protein');
    carbs ??= label('carbohydrates');
    fat ??= label('fat');
  }
  // Malformed serving conversions can imply more than 100 g of a nutrient in
  // 100 g of food (or thousands of kcal). Do not present such records as food.
  if ((kcal !== undefined && kcal > 950) || [protein, carbs, fat].some(value => value !== undefined && value > 100.5) || (protein ?? 0) + (carbs ?? 0) + (fat ?? 0) > 105) {
    return { kcal: null, protein: null, carbs: null, fat: null };
  }
  return { kcal: kcal ?? null, protein: protein ?? null, carbs: carbs ?? null, fat: fat ?? null };
}
