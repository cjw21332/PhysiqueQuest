import { BadRequestException, Controller, Get, Inject, Param, Post, Query, Req, UseFilters, UseGuards, UseInterceptors } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { AppExceptionFilter } from '../common/foodscan/app-exception.filter.js';
import { DeadlineInterceptor } from '../common/foodscan/deadline.interceptor.js';
import { RequestContextInterceptor } from '../common/foodscan/request-context.interceptor.js';
import { ScanRateLimitGuard } from '../common/foodscan/scan-rate-limit.guard.js';
import type { ScanRequest } from '../common/foodscan/scan-request.js';
import { FoodScanSchemasService, fdcIdParamSchema } from './foodscan.schemas.js';
import { FoodScanService } from './foodscan.service.js';
import { FOOD_DB, learnedFoods, type FoodDb } from './services/learned-foods.js';
import type { FoodDetailResponse, FoodSearchResponse } from './foodscan.schemas.js';

/**
 * USDA food search and nutrient lookup.
 *
 * Gives GET /api/nutrition/foods/search and GET /api/nutrition/foods/:fdcId.
 * `search` is declared before `:fdcId` so it is not captured as an identifier.
 */
@Controller('nutrition/foods')
@UseGuards(JwtAuthGuard, ScanRateLimitGuard)
@UseFilters(AppExceptionFilter)
@UseInterceptors(RequestContextInterceptor, DeadlineInterceptor)
export class FoodSearchController {
  constructor(
    private readonly service: FoodScanService,
    private readonly schemas: FoodScanSchemasService,
    @Inject(FOOD_DB) private readonly db: FoodDb,
  ) {}

  @Get('search')
  search(@Req() req: ScanRequest, @Query() query: unknown): Promise<FoodSearchResponse> {
    const { q, page } = this.schemas.parseFoodSearchQuery(query);
    return this.service.searchFoods(q, req.requestId ?? 'unknown', page);
  }

  /** Learned foods that changed, for the copy phones keep. */
  @Get('learned')
  learned(@Query('since') since?: string) {
    const at = since ? new Date(since) : null;
    if (at && Number.isNaN(at.getTime())) throw new BadRequestException('since must be a date');
    return learnedFoods(this.db).changes(at);
  }

  @Post(':fdcId/report')
  async report(@Req() req: ScanRequest, @Param('fdcId') fdcId: string) {
    const id = Number(fdcId);
    if (!Number.isSafeInteger(id) || id < 1 || !await learnedFoods(this.db).report(id, req.user!.userId)) throw new BadRequestException('Only foods in our own library can be reported.');
    return { reported: true };
  }

  @Get(':fdcId')
  getFood(@Req() req: ScanRequest, @Param() params: unknown): Promise<FoodDetailResponse> {
    const { fdcId } = fdcIdParamSchema.parse(params);
    return this.service.getFood(fdcId, req.requestId ?? 'unknown');
  }
}
