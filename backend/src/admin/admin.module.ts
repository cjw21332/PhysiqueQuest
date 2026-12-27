import { Module } from '@nestjs/common';
import { AdminDashboardController } from './admin-dashboard.controller.js';
import { MongooseModule } from '@nestjs/mongoose';
import { RolesGuard } from '../auth/roles.guard.js';
import { User, UserSchema } from '../auth/schemas/user.schema.js';
import { SignInEvent, SignInEventSchema } from '../auth/schemas/sign-in-event.schema.js';
import { WorkoutSession, WorkoutSessionSchema } from '../workouts/schemas/workout-session.schema.js';
import { AlertEvent, AlertEventSchema } from '../safety/schemas/alert-event.schema.js';
import { AdminAnalyticsController } from './admin-analytics.controller.js';
import { AdminAnalyticsService } from './admin-analytics.service.js';
import { AdminAlertsController } from './admin-alerts.controller.js';
import { AdminAlertsService } from './admin-alerts.service.js';
import { ActivityModule } from '../activity/activity.module.js';
import { CoachModule } from '../coach/coach.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { AdminEarlyAccessController } from './admin-early-access.controller.js';
import { AdminLearnedFoodsController } from './admin-learned-foods.controller.js';
import { FoodScanModule } from '../foodscan/foodscan.module.js';
@Module({
  imports: [FoodScanModule, ActivityModule, CoachModule, AuthModule, MongooseModule.forFeature([{ name: User.name, schema: UserSchema }, { name: SignInEvent.name, schema: SignInEventSchema }, { name: WorkoutSession.name, schema: WorkoutSessionSchema }, { name: AlertEvent.name, schema: AlertEventSchema }])],
  controllers: [AdminAnalyticsController, AdminAlertsController, AdminDashboardController, AdminEarlyAccessController, AdminLearnedFoodsController],
  providers: [AdminAnalyticsService, AdminAlertsService, RolesGuard],
})
export class AdminModule {}
