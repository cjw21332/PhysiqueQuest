import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { getConnectionToken } from '@nestjs/mongoose';
import type { Connection } from 'mongoose';
import { FOOD_DB, type FoodDb } from './services/learned-foods.js';
import { FoodScanConfigService } from '../common/foodscan/foodscan-config.js';
import { HttpService } from '../common/foodscan/http.service.js';
import { PinoLogger } from '../common/foodscan/pino-logger.js';
import { AppExceptionFilter } from '../common/foodscan/app-exception.filter.js';
import { DeadlineInterceptor } from '../common/foodscan/deadline.interceptor.js';
import { RequestContextInterceptor } from '../common/foodscan/request-context.interceptor.js';
import { ScanContentTypeGuard } from '../common/foodscan/scan-content-type.guard.js';
import { ScanRateLimitGuard } from '../common/foodscan/scan-rate-limit.guard.js';
import { FoodScanController, FoodScanNutritionController, FoodWebController } from './foodscan.controller.js';
import { FoodScanSchemasService } from './foodscan.schemas.js';
import { FoodScanService } from './foodscan.service.js';
import { FoodSearchController } from './foodsearch.controller.js';
import { AI_VISION_PROVIDER } from './services/vision-provider.js';
import { OpenAIVisionService } from './services/openai-vision.service.js';
import { UsdaService } from './services/usda.service.js';
import { FoodScanUsageService } from './foodscan-usage.service.js';
import { FoodScanUsageController } from './foodscan-usage.controller.js';
import { AiRateLimitGuard } from '../common/ai-rate-limit.guard.js';

/**
 * Route paths owned by the scanner, relative to the global prefix.
 *
 * main.ts turns these into the concrete paths the body-parser error handler
 * matches on, so the list of routes that may answer with the scanner error
 * envelope has exactly one source of truth.
 */
export const SCANNER_ROUTE_PATHS = [
  '/nutrition/scan',
  '/nutrition/foods/search',
  '/nutrition/foods',
] as const;

/** The learned foods' database calls on Render's own connection. */
export const foodDb = (connection: Connection): FoodDb => ({ collection: name => {
  const rows = connection.db!.collection(name);
  return { findOne: filter => rows.findOne(filter), find: (filter, options) => rows.find(filter, options).toArray(), insertOne: doc => rows.insertOne(doc), updateOne: (filter, update) => rows.updateOne(filter, update), findOneAndUpdate: (filter, update, options) => rows.findOneAndUpdate(filter, update, options) };
} });

/**
 * Food scanning: OpenAI vision (OpenAIVisionService) for detection, USDA FoodData Central for
 * nutrition pricing.
 *
 * The config service is built during dependency resolution, so an invalid
 * `FOODSCAN_*` value or an unparseable integer aborts the boot rather than
 * surfacing as a failed scan later.
 *
 * PinoLogger is exported so main.ts can install it as the Nest logger before
 * the first request is served, and so it can build the body-parser error
 * handler via `scannerBodyErrorHandler`.
 */
@Module({
  imports: [ConfigModule],
  controllers: [FoodWebController, FoodScanNutritionController, FoodScanController, FoodSearchController, FoodScanUsageController],
  providers: [
    FoodScanConfigService,
    PinoLogger,
    HttpService,
    FoodScanSchemasService,
    { provide: AI_VISION_PROVIDER, useClass: OpenAIVisionService },
    { provide: FOOD_DB, useFactory: foodDb, inject: [getConnectionToken()] },
    UsdaService,
    FoodScanService,
    FoodScanUsageService,
    AppExceptionFilter,
    RequestContextInterceptor,
    DeadlineInterceptor,
    ScanContentTypeGuard,
    ScanRateLimitGuard,
    AiRateLimitGuard,
  ],
  exports: [FOOD_DB, PinoLogger, FoodScanConfigService, FoodScanService, ScanRateLimitGuard, UsdaService, FoodScanUsageService, AiRateLimitGuard],
})
export class FoodScanModule {}
