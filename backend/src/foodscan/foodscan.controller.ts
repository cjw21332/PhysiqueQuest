import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  UseFilters,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { AppExceptionFilter } from '../common/foodscan/app-exception.filter.js';
import { DeadlineInterceptor } from '../common/foodscan/deadline.interceptor.js';
import { RequestContextInterceptor } from '../common/foodscan/request-context.interceptor.js';
import { ScanContentTypeGuard } from '../common/foodscan/scan-content-type.guard.js';
import { ScanRateLimitGuard } from '../common/foodscan/scan-rate-limit.guard.js';
import type { ScanRequest } from '../common/foodscan/scan-request.js';
import { FoodScanService } from './foodscan.service.js';
import type { AnalyzeResponse, ScanNutritionResponse } from './foodscan.schemas.js';
import { FoodScanUsageService, type TokenUsage } from './foodscan-usage.service.js';
import { usageTotals } from './usage-totals.js';
import { FoodScanConfigService } from '../common/foodscan/foodscan-config.js';
import { AppError, ErrorCode } from '../common/foodscan/errors.js';
import { OPENAI_MODEL } from '../common/openai.js';
import { AiRateLimitGuard } from '../common/ai-rate-limit.guard.js';

/**
 * Food image analysis.
 *
 * Bound to `nutrition/scan` so it sits with the rest of the nutrition surface
 * and inherits the global `/api` prefix, giving POST /api/nutrition/scan.
 *
 * Guards run outside-in: JWT first, then the shared envelope/observability
 * decorators, then the content-type and rate-limit checks, so an
 * unauthenticated caller is rejected before it can consume anyone's provider
 * quota and a malformed request never reaches the providers.
 */
@Controller('nutrition/scan')
@UseGuards(JwtAuthGuard, ScanContentTypeGuard, ScanRateLimitGuard, AiRateLimitGuard)
@UseFilters(AppExceptionFilter)
@UseInterceptors(RequestContextInterceptor, DeadlineInterceptor)
export class FoodScanController {
  constructor(private readonly service: FoodScanService, private readonly usage: FoodScanUsageService, private readonly config: FoodScanConfigService) {}

  /**
   * `unknown` is deliberate: the body is a multi-megabyte base64 image, and the
   * global ValidationPipe skips native/`Object` metatypes. Zod validates it in
   * the service, which keeps the strict request contract in one place.
   *
   * 200 rather than Nest's default 201: nothing is created here, and clients
   * already treat this as a plain successful read of the analysis.
   */
  @Post()
  @HttpCode(HttpStatus.OK)
  async analyze(@Req() req: ScanRequest, @Body() body: unknown): Promise<AnalyzeResponse> {
    return tracked(this.usage, req.user!.userId, req.requestId ?? 'unknown', onUsage => this.service.analyze(body, req.requestId ?? 'unknown', onUsage, req.user!.userId));
  }

  /** POST /api/nutrition/scan/names: the same scan, answered as soon as the foods are named. The rest follows from nutrition/scan/nutrition. */
  @Post('names')
  @HttpCode(HttpStatus.OK)
  async names(@Req() req: ScanRequest, @Body() body: unknown): Promise<AnalyzeResponse> {
    return tracked(this.usage, req.user!.userId, req.requestId ?? 'unknown', onUsage => this.service.analyze(body, req.requestId ?? 'unknown', onUsage, req.user!.userId, true));
  }

  /** POST /api/nutrition/scan/label: reads a Nutrition Facts panel. Same guards, rate limits and usage records as a food scan. */
  @Post('label')
  @HttpCode(HttpStatus.OK)
  async analyzeLabel(@Req() req: ScanRequest, @Body() body: unknown): Promise<AnalyzeResponse> {
    return tracked(this.usage, req.user!.userId, req.requestId ?? 'unknown', onUsage => this.service.analyzeLabel(body, req.requestId ?? 'unknown', onUsage, req.user!.userId));
  }
}

/** Second half of a names-first scan. Not counted as another AI request: the usage row, named after the scan, lets it run once. */
@Controller('nutrition/scan/nutrition')
@UseGuards(JwtAuthGuard, ScanContentTypeGuard, ScanRateLimitGuard)
@UseFilters(AppExceptionFilter)
@UseInterceptors(RequestContextInterceptor, DeadlineInterceptor)
export class FoodScanNutritionController {
  constructor(private readonly service: FoodScanService, private readonly usage: FoodScanUsageService) {}

  @Post()
  @HttpCode(HttpStatus.OK)
  async nutrition(@Req() req: ScanRequest, @Body() body: unknown): Promise<ScanNutritionResponse> {
    const userId = req.user!.userId, scanId = this.service.scanIdOf(body, userId);
    if (!scanId) throw new AppError(ErrorCode.INVALID_REQUEST, 'The food evidence has expired or is invalid. Scan the meal again.');
    return tracked(this.usage, userId, `nutrition:${scanId}`, onUsage => this.service.scanNutrition(body, req.requestId ?? 'unknown', scanId, onUsage, userId));
  }
}

/** POST /api/nutrition/foods/web: one paid web search for a typed food name, counted like a scan. */
@Controller('nutrition/foods/web')
@UseGuards(JwtAuthGuard, ScanContentTypeGuard, ScanRateLimitGuard, AiRateLimitGuard)
@UseFilters(AppExceptionFilter)
@UseInterceptors(RequestContextInterceptor, DeadlineInterceptor)
export class FoodWebController {
  constructor(private readonly service: FoodScanService, private readonly usage: FoodScanUsageService) {}

  @Post()
  @HttpCode(HttpStatus.OK)
  async search(@Req() req: ScanRequest, @Body() body: unknown) {
    return tracked(this.usage, req.user!.userId, req.requestId ?? 'unknown', onUsage => this.service.webFood(body, req.requestId ?? 'unknown', onUsage, req.user!.userId));
  }
}

async function tracked<T>(usage: FoodScanUsageService, userId: string, usageKey: string, run: (onUsage: (usage: TokenUsage | null) => void) => Promise<T>): Promise<T> {
  const id = await usage.begin(userId, usageKey, process.env.OPENAI_MODEL?.trim() || OPENAI_MODEL);
  const tokens = usageTotals();
  try {
    const result = await run(tokens.add);
    await usage.finish(id, 'success', tokens.observed, undefined, tokens.complete);
    return result;
  } catch (error) {
    await usage.finish(id, 'failure', tokens.observed, error instanceof AppError ? error.code : 'invalid_or_internal', tokens.complete);
    throw error;
  }
}
