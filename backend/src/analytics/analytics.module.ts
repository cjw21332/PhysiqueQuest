import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Nutrition, NutritionSchema } from '../nutrition/schemas/nutrition.schema.js';
import { WorkoutSession, WorkoutSessionSchema } from '../workouts/schemas/workout-session.schema.js';
import { AnalyticsController } from './analytics.controller.js';
import { AnalyticsService } from './analytics.service.js';

@Module({ imports: [MongooseModule.forFeature([{ name: WorkoutSession.name, schema: WorkoutSessionSchema }, { name: Nutrition.name, schema: NutritionSchema }])], controllers: [AnalyticsController], providers: [AnalyticsService] })
export class AnalyticsModule {}
