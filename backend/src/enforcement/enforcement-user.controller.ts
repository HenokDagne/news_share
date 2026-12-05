import { Body, Controller, Get, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { ViolationStrikeService } from './violation-strike.service';
import { AppealService } from './appeal.service';
import { SubmitAppealDto } from './dto/enforcement.dto';

@ApiTags('Personal Enforcement & Appeals')
@ApiBearerAuth('JWT')
@Controller('me')
export class EnforcementUserController {
  constructor(
    private readonly violationStrikes: ViolationStrikeService,
    private readonly appealService: AppealService,
  ) {}

  @Get('violations')
  @ApiOperation({ summary: 'Get sanitized community guidelines violations for current user' })
  async getMyViolations(@CurrentUser('id') userId: string) {
    const summary = await this.violationStrikes.getUserEnforcementSummary(userId, false);
    return summary.violations;
  }

  @Get('strikes')
  @ApiOperation({ summary: 'Get active and historical strikes for current user' })
  async getMyStrikes(@CurrentUser('id') userId: string) {
    const summary = await this.violationStrikes.getUserEnforcementSummary(userId, false);
    return {
      activeStrikesCount: summary.activeStrikesCount,
      activeStrikeWeight: summary.activeStrikeWeight,
      strikeThreshold: summary.strikeThreshold,
      strikeExpirationDays: summary.strikeExpirationDays,
      strikes: summary.strikes,
    };
  }

  @Get('appeals')
  @ApiOperation({ summary: 'Get moderation appeals submitted by current user' })
  getMyAppeals(@CurrentUser('id') userId: string) {
    return this.appealService.getMyAppeals(userId);
  }

  @Post('appeals')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Submit an appeal for an eligible moderation decision' })
  submitAppeal(
    @CurrentUser('id') userId: string,
    @Body() dto: SubmitAppealDto,
  ) {
    return this.appealService.submitAppeal(userId, dto);
  }
}
