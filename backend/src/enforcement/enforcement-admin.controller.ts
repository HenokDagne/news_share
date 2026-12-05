import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { AppealStatus, AppealTargetType, ViolationSeverity, ViolationStatus } from '@prisma/client';
import { RequirePermissions } from '../permissions/require-permissions.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { AuthUser } from '../permissions/permissions.guard';
import { EnforcementPolicyService } from './enforcement-policy.service';
import { ViolationStrikeService } from './violation-strike.service';
import { AppealService } from './appeal.service';
import {
  ConfirmViolationDto,
  ReverseViolationDto,
  ReviewAppealDto,
  UpdateEnforcementPolicyDto,
} from './dto/enforcement.dto';

@ApiTags('Admin Enforcement & Policy')
@ApiBearerAuth('JWT')
@Controller('admin/enforcement')
export class EnforcementAdminController {
  constructor(
    private readonly policyService: EnforcementPolicyService,
    private readonly violationStrikes: ViolationStrikeService,
    private readonly appealService: AppealService,
  ) {}

  @Get('policy')
  @RequirePermissions('REPORTS_VIEW')
  @ApiOperation({ summary: 'Get active enforcement policy configuration' })
  getPolicy() {
    return this.policyService.getActivePolicy();
  }

  @Get('categories')
  @RequirePermissions('REPORTS_VIEW')
  @ApiOperation({ summary: 'Get configurable violation categories' })
  getCategories() {
    return this.policyService.getCategories();
  }

  @Patch('policy')
  @RequirePermissions('ENFORCEMENT_POLICY_MANAGE')
  @ApiOperation({ summary: 'Update configurable enforcement thresholds and policy rules' })
  updatePolicy(
    @CurrentUser() actor: AuthUser,
    @Body() dto: UpdateEnforcementPolicyDto,
  ) {
    return this.policyService.updatePolicy(actor, dto);
  }

  @Get('violations')
  @RequirePermissions('REPORTS_VIEW')
  @ApiOperation({ summary: 'List confirmed/reversed violations with filtering and pagination' })
  @ApiQuery({ name: 'userId', required: false, type: String })
  @ApiQuery({ name: 'category', required: false, type: String })
  @ApiQuery({ name: 'severity', required: false, enum: ViolationSeverity })
  @ApiQuery({ name: 'status', required: false, enum: ViolationStatus })
  @ApiQuery({ name: 'q', required: false, type: String })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'pageSize', required: false, type: Number })
  listViolations(
    @Query('userId') userId?: string,
    @Query('category') category?: string,
    @Query('severity') severity?: ViolationSeverity,
    @Query('status') status?: ViolationStatus,
    @Query('q') q?: string,
    @Query('page') page?: number,
    @Query('pageSize') pageSize?: number,
  ) {
    return this.violationStrikes.listViolations({
      userId,
      category,
      severity,
      status,
      q,
      page: page ? Number(page) : 1,
      pageSize: pageSize ? Number(pageSize) : 20,
    });
  }

  @Post('violations')
  @HttpCode(HttpStatus.CREATED)
  @RequirePermissions('REPORTS_MODERATE')
  @ApiOperation({ summary: 'Confirm a community guidelines violation and apply policy enforcement' })
  confirmViolation(
    @CurrentUser() actor: AuthUser,
    @Body() dto: ConfirmViolationDto,
  ) {
    return this.violationStrikes.confirmViolation(actor, dto);
  }

  @Post('violations/:id/reverse')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('REPORTS_MODERATE')
  @ApiOperation({ summary: 'Reverse a confirmed violation and recalculate user enforcement state' })
  reverseViolation(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReverseViolationDto,
  ) {
    return this.violationStrikes.reverseViolation(actor, id, dto.reason);
  }

  @Get('users/:id/summary')
  @RequirePermissions('USERS_VIEW')
  @ApiOperation({ summary: 'Get full enforcement summary, strikes, warnings, and appeals for a user' })
  getUserSummary(@Param('id', ParseUUIDPipe) id: string) {
    return this.violationStrikes.getUserEnforcementSummary(id, true);
  }

  @Get('appeals')
  @RequirePermissions('REPORTS_VIEW')
  @ApiOperation({ summary: 'List moderation appeals with filtering and pagination' })
  @ApiQuery({ name: 'status', required: false, enum: AppealStatus })
  @ApiQuery({ name: 'targetType', required: false, enum: AppealTargetType })
  @ApiQuery({ name: 'q', required: false, type: String })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'pageSize', required: false, type: Number })
  listAppeals(
    @Query('status') status?: AppealStatus,
    @Query('targetType') targetType?: AppealTargetType,
    @Query('q') q?: string,
    @Query('page') page?: number,
    @Query('pageSize') pageSize?: number,
  ) {
    return this.appealService.listAppeals({
      status,
      targetType,
      q,
      page: page ? Number(page) : 1,
      pageSize: pageSize ? Number(pageSize) : 20,
    });
  }

  @Get('appeals/:id')
  @RequirePermissions('REPORTS_VIEW')
  @ApiOperation({ summary: 'Get detailed appeal dossier including original warning and reported post' })
  getAppeal(@Param('id', ParseUUIDPipe) id: string) {
    return this.appealService.getAppeal(id);
  }

  @Post('appeals/:id/review')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('REPORTS_MODERATE')
  @ApiOperation({ summary: 'Approve or reject a user moderation appeal' })
  reviewAppeal(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReviewAppealDto,
  ) {
    return this.appealService.reviewAppeal(actor, id, dto);
  }
}
