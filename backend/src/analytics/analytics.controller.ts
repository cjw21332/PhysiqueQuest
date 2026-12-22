import { Controller, Get, Header, Query, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { AnalyticsService } from './analytics.service.js';

type AuthenticatedRequest = Request & { user: { userId: string } };
// Not under /workouts: the Cloudflare Worker answers /workouts/:id itself and would treat "analytics" as an id.
@Controller('analytics')
@UseGuards(JwtAuthGuard)
export class AnalyticsController {
  constructor(private readonly service: AnalyticsService) {}
  @Get('strength') @Header('Cache-Control', 'no-store') strength(@Req() req: AuthenticatedRequest, @Query('range') range?: string, @Query('timezone') timezone?: string) { return this.service.strength(req.user.userId, range, timezone); }
  @Get('training') @Header('Cache-Control', 'no-store') training(@Req() req: AuthenticatedRequest, @Query('range') range?: string, @Query('timezone') timezone?: string) { return this.service.training(req.user.userId, range, timezone); }
  @Get('nutrition') @Header('Cache-Control', 'no-store') nutrition(@Req() req: AuthenticatedRequest, @Query('range') range?: string, @Query('timezone') timezone?: string) { return this.service.nutrition(req.user.userId, range, timezone); }
}
