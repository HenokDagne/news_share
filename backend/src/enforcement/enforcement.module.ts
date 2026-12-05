import { Global, Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { PrismaModule } from '../prisma/prisma.module';
import { AuditModule } from '../audit/audit.module';
import { RestrictionService } from './restriction.service';
import { AccountStatusService } from './account-status.service';
import { RestrictionExpiryJob } from './restriction-expiry.job';
import { EnforcementPolicyService } from './enforcement-policy.service';
import { ViolationStrikeService } from './violation-strike.service';
import { AppealService } from './appeal.service';
import { EnforcementAdminController } from './enforcement-admin.controller';
import { EnforcementUserController } from './enforcement-user.controller';

@Global()
@Module({
  imports: [PrismaModule, AuditModule, ScheduleModule],
  controllers: [EnforcementAdminController, EnforcementUserController],
  providers: [
    RestrictionService,
    AccountStatusService,
    RestrictionExpiryJob,
    EnforcementPolicyService,
    ViolationStrikeService,
    AppealService,
  ],
  exports: [
    RestrictionService,
    AccountStatusService,
    EnforcementPolicyService,
    ViolationStrikeService,
    AppealService,
  ],
})
export class EnforcementModule {}
