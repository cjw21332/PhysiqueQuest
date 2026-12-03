import { Body, Controller, Get, Param, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { CreateAppFeedbackDto, CreateFeedbackDto, CreateSessionFeedbackDto } from './dto/feedback.dto.js';
import { FeedbackService } from './feedback.service.js';

type AuthenticatedRequest = Request & { user: { userId: string } };

@Controller('feedback')
@UseGuards(JwtAuthGuard)
export class FeedbackController {
  constructor(private readonly service: FeedbackService) {}

  @Post()
  create(@Req() req: AuthenticatedRequest, @Body() dto: CreateFeedbackDto) {
    return this.service.create(req.user.userId, dto);
  }

  @Post('app')
  createApp(@Req() req: AuthenticatedRequest, @Body() dto: CreateAppFeedbackDto) {
    return this.service.createApp(req.user.userId, dto);
  }

  /** Exercise answers given during the workout plus the overall session rating, for the workout report. */
  @Get('session/:ref')
  forSession(@Req() req: AuthenticatedRequest, @Param('ref') ref: string) {
    return this.service.forSession(req.user.userId, ref);
  }

  @Put('session')
  saveSession(@Req() req: AuthenticatedRequest, @Body() dto: CreateSessionFeedbackDto) {
    return this.service.saveSession(req.user.userId, dto);
  }

  @Get()
  list(@Req() req: AuthenticatedRequest, @Query('limit') limit?: string) {
    return this.service.list(req.user.userId, Number(limit));
  }
}
