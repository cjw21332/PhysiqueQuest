import { Body, Controller, Get, Optional, Param, Patch, Query, Req, UseGuards } from '@nestjs/common';
import { IsIn } from 'class-validator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { Roles } from '../auth/roles.decorator.js';
import { RolesGuard } from '../auth/roles.guard.js';
import { EarlyAccessService, type EarlyAccessStatus } from '../auth/early-access.service.js';
import { PrivacyService } from '../privacy/privacy.service.js';

class EarlyAccessStatusDto { @IsIn(['pending', 'invited']) status: EarlyAccessStatus; }

@Controller('admin/dashboard/early-access')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
export class AdminEarlyAccessController {
  constructor(private readonly earlyAccess: EarlyAccessService, @Optional() private readonly privacy?: PrivacyService) {}

  @Get()
  async list(@Query('page') rawPage = '1', @Query('search') search = '', @Query('status') status = '', @Req() req?: { user: { userId: string } }) {
    const page = Math.max(1, Math.min(10000, Number.parseInt(rawPage, 10) || 1));
    const result = await this.earlyAccess.list(page, search, status);
    if (req && this.privacy) await this.privacy.audit({ actorId: req.user.userId, action: 'admin_early_access_viewed', status: 200 });
    return result;
  }

  @Patch(':id')
  async update(@Param('id') id: string, @Body() dto: EarlyAccessStatusDto, @Req() req?: { user: { userId: string } }) {
    const result = await this.earlyAccess.setStatus(id, dto.status);
    if (req && this.privacy) await this.privacy.audit({ actorId: req.user.userId, targetId: id, action: dto.status === 'invited' ? 'admin_early_access_invited' : 'admin_early_access_revoked', status: 200 });
    return result;
  }
}
