/**
 * The food scanner without Nest's container, bundled into the Cloudflare Worker (workers/api/src/foodscan), where
 * '@nestjs/common' resolves to a small shim. Keep anything imported here free of Mongoose, Express and Sentry.
 * Sign-in, rate limits, usage records and database writes belong to the Worker.
 */
import type { ConfigService } from '@nestjs/config';
import { runWithDeadline } from '../common/foodscan/deadline-context.js';
import { AppError, ErrorCode, upstreamUnavailable } from '../common/foodscan/errors.js';
import { FoodScanConfigService } from '../common/foodscan/foodscan-config.js';
import { HttpService, type FetchJsonOptions } from '../common/foodscan/http.service.js';
import { toAppError } from '../common/foodscan/to-app-error.js';
import type { MealFromScanDto } from '../nutrition/dto/nutrition.dto.js';
import { prepareScanMeals } from '../nutrition/scan-meals.js';
import { FoodScanSchemasService, fdcIdParamSchema } from './foodscan.schemas.js';
import { FoodScanService } from './foodscan.service.js';
import type { TokenUsage } from './foodscan-usage.service.js';
import { OpenAIVisionService } from './services/openai-vision.service.js';
import { UsdaService } from './services/usda.service.js';
import { usageTotals } from './usage-totals.js';
import { learnedFoods, type FoodDb } from './services/learned-foods.js';

export { scanSaveHash } from '../nutrition/scan-meals.js';
export { learnedFoods } from './services/learned-foods.js';

type Read = (key: string) => string | undefined;
export type EdgeReply = { status: number; body: unknown; retryAfter?: number };
export type EdgeScanReply = EdgeReply & { usage: TokenUsage | null; usageComplete: boolean; errorCode?: string };

// Cloudflare's Free plan allows 50 outside requests per call; the rest is left for vision retries and web research.
const USDA_CALLS = 32;
class BudgetedHttp extends HttpService {
  private left = USDA_CALLS;
  override fetchJson<T>(url: string, opts: FetchJsonOptions): Promise<T> {
    if (this.left-- <= 0) return Promise.reject(upstreamUnavailable(opts.upstream, 'request budget for one scan is used up'));
    return super.fetchJson<T>(url, opts);
  }
}

function services(read: Read, db?: FoodDb) {
  const config = new FoodScanConfigService({ get: read } as unknown as ConfigService);
  const schemas = new FoodScanSchemasService(config), usda = new UsdaService(config, new BudgetedHttp(config), db);
  return { config, schemas, usda, scanner: new FoodScanService(config, schemas, new OpenAIVisionService(config), usda, db) };
}

/** DeadlineInterceptor's rule: abort the work, then answer. */
async function withDeadline<T>(ms: number, work: () => Promise<T>): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new AppError(ErrorCode.TIMEOUT, 'Request exceeded the time budget', { details: { timeout_ms: ms } }));
    }, ms);
  });
  try { return await Promise.race([runWithDeadline({ signal: controller.signal, deadlineAt: Date.now() + ms }, work), expired]); }
  finally { clearTimeout(timer); }
}

function failure(error: unknown, requestId: string): EdgeReply {
  const known = toAppError(error);
  console.warn(JSON.stringify({ event: 'request_failed', request_id: requestId, code: known.code, status: known.status }));
  return { status: known.status, body: known.toBody(requestId), ...(known.retryAfter === undefined ? {} : { retryAfter: known.retryAfter }) };
}

/** `raw` is the unparsed JSON body: a photo is parsed here, not in the Worker, whose CPU time is short. */
export async function edgeScan(kind: 'food' | 'food-names' | 'label' | 'nutrition' | 'web-food', raw: ArrayBuffer, requestId: string, userId: string, read: Read, db?: FoodDb): Promise<EdgeScanReply> {
  const tokens = usageTotals();
  const done = () => ({ usage: tokens.observed, usageComplete: tokens.complete });
  try {
    const { config, scanner } = services(read, db);
    let body: unknown;
    try { body = JSON.parse(new TextDecoder().decode(raw)); }
    catch { throw new AppError(ErrorCode.INVALID_REQUEST, 'Request body is not valid JSON'); }
    const result = await withDeadline(config.value.requestTimeoutMs, async (): Promise<unknown> => kind === 'web-food' ? scanner.webFood(body, requestId, tokens.add, userId) : kind === 'label'
      ? scanner.analyzeLabel(body, requestId, tokens.add, userId)
      : kind === 'nutrition' ? scanner.scanNutrition(body, requestId, requestId.replace(/^nutrition:/, ''), tokens.add, userId)
        : scanner.analyze(body, requestId, tokens.add, userId, kind === 'food-names'));
    return { status: 200, body: result, ...done() };
  } catch (error) {
    return { ...failure(error, requestId), ...done(), errorCode: error instanceof AppError ? error.code : 'invalid_or_internal' };
  }
}

const sinceOf = (value: string | undefined) => {
  const at = value ? new Date(value) : null;
  if (at && Number.isNaN(at.getTime())) throw new AppError(ErrorCode.INVALID_REQUEST, 'since must be a date');
  return at;
};

export async function edgeFoods(query: { q: string | undefined; page?: string } | { fdcId: string } | { since: string | undefined }, requestId: string, read: Read, db?: FoodDb): Promise<EdgeReply> {
  try {
    const { config, schemas, scanner } = services(read, db);
    const body = await withDeadline(config.value.requestTimeoutMs, async (): Promise<unknown> => 'since' in query ? learnedFoods(db!).changes(sinceOf(query.since)) : 'fdcId' in query
      ? scanner.getFood(fdcIdParamSchema.parse(query).fdcId, requestId)
      : (({ q, page }) => scanner.searchFoods(q, requestId, page))(schemas.parseFoodSearchQuery(query)));
    return { status: 200, body };
  } catch (error) { return failure(error, requestId); }
}

export type EdgePrepared = { ok: true } & Awaited<ReturnType<typeof prepareScanMeals>> | { ok: false; status: number; message: string };
/** Refusals come back as values because an error's class is lost between the Worker and its Durable Object. */
export async function edgePrepareSave(userId: string, dto: MealFromScanDto, read: Read, db?: FoodDb): Promise<EdgePrepared> {
  try { return { ok: true, ...await prepareScanMeals(userId, dto, services(read, db).usda) }; }
  catch (error) {
    const known = toAppError(error);
    return { ok: false, status: known.status, message: known.message };
  }
}
