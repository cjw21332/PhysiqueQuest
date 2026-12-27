import { Body, ConflictException, Controller, Get, Inject, Optional, Param, ParseIntPipe, Patch, Req, UseGuards } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsNumber, IsOptional, Max, Min, ValidateIf, ValidateNested } from 'class-validator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { Roles } from '../auth/roles.decorator.js';
import { RolesGuard } from '../auth/roles.guard.js';
import { FOOD_DB, learnedFoods, type FoodDb } from '../foodscan/services/learned-foods.js';
import { PrivacyService } from '../privacy/privacy.service.js';

class FoodValuesDto {
  @IsNumber() @Min(0) @Max(950) kcal: number;
  @IsNumber() @Min(0) @Max(100) protein: number;
  @IsNumber() @Min(0) @Max(100) carbs: number;
  @IsNumber() @Min(0) @Max(100) fat: number;
  @ValidateIf((_, value) => value !== null) @IsNumber() @Min(0) @Max(100) fiber: number | null;
}
class LearnedFoodDecisionDto {
  @IsIn(['approve', 'correct', 'merge', 'remove', 'dismiss']) action: 'approve' | 'correct' | 'merge' | 'remove' | 'dismiss';
  @ValidateIf(dto => dto.action === 'correct') @ValidateNested() @Type(() => FoodValuesDto) values?: FoodValuesDto;
  @IsOptional() @IsInt() @Min(1) into?: number;
}

@Controller('admin/dashboard/learned-foods')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
export class AdminLearnedFoodsController {
  constructor(@Inject(FOOD_DB) private readonly db: FoodDb, @Optional() private readonly privacy?: PrivacyService) {}

  @Get()
  async list() { return { items: await learnedFoods(this.db).review() }; }

  @Patch(':id')
  async decide(@Param('id', ParseIntPipe) id: number, @Body() dto: LearnedFoodDecisionDto, @Req() req: { user: { userId: string } }) {
    const values = dto.values && { kcal: dto.values.kcal, protein: dto.values.protein, carbs: dto.values.carbs, fat: dto.values.fat, fiber: dto.values.fiber };
    if ((dto.action === 'correct' && !values) || !await learnedFoods(this.db).decide(id, dto.action, { values, into: dto.into })) throw new ConflictException('This food changed or no longer exists. Refresh and try again.');
    await this.privacy?.audit({ actorId: req.user.userId, targetId: String(id), action: `admin_learned_food_${dto.action}`, status: 200 });
    return { saved: true };
  }
}
