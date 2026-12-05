import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { RestrictionStatus, StrikeStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { RestrictionService } from './restriction.service';

@Injectable()
export class RestrictionExpiryJob {
  private readonly logger = new Logger(RestrictionExpiryJob.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly restrictions: RestrictionService,
  ) {}

  /**
   * Sweeps expired suspensions, feature restrictions, and strikes every minute.
   */
  @Cron('* * * * *')
  async sweep() {
    const now = new Date();
    try {
      const dueRestrictions = await this.prisma.userRestriction.findMany({
        where: {
          status: RestrictionStatus.ACTIVE,
          expiresAt: { lte: now },
        },
        select: { id: true, userId: true },
        take: 200,
      });

      for (const item of dueRestrictions) {
        await this.restrictions.expire(item.id);
        this.logger.log(`Auto-expired restriction ${item.id} for user ${item.userId}`);
      }

      const expiredStrikes = await this.prisma.userStrike.updateMany({
        where: {
          status: StrikeStatus.ACTIVE,
          expiresAt: { lte: now },
        },
        data: {
          status: StrikeStatus.EXPIRED,
        },
      });

      if (expiredStrikes.count > 0) {
        this.logger.log(`Auto-expired ${expiredStrikes.count} community guidelines strikes`);
      }
    } catch (err: any) {
      this.logger.error(`Error during restriction/strike expiry sweep: ${err?.message}`);
    }
  }
}
