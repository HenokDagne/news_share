import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Prisma, RestrictionStatus, RestrictionType, UserStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { EVENTS } from '../common/events/events';

const ACCOUNT_STATUS_FOR: Partial<Record<RestrictionType, UserStatus>> = {
  DEACTIVATION: UserStatus.DEACTIVATED,
  SUSPENSION: UserStatus.SUSPENDED,
  BAN: UserStatus.BANNED,
};

const ACCOUNT_SEVERITY: Partial<Record<RestrictionType, number>> = {
  DEACTIVATION: 1,
  SUSPENSION: 2,
  BAN: 3,
};

export const ACCOUNT_LEVEL_TYPES: RestrictionType[] = [
  RestrictionType.DEACTIVATION,
  RestrictionType.SUSPENSION,
  RestrictionType.BAN,
];

export const FEATURE_LEVEL_TYPES: RestrictionType[] = [
  RestrictionType.POST_RESTRICTION,
  RestrictionType.COMMENT_RESTRICTION,
  RestrictionType.MESSAGE_RESTRICTION,
  RestrictionType.INTERACTION_RESTRICTION,
];

const FEATURE_LABELS: Record<RestrictionType, string> = {
  DEACTIVATION: 'Account deactivated',
  SUSPENSION: 'Account temporarily suspended',
  BAN: 'Account permanently banned',
  POST_RESTRICTION: 'Creating posts is temporarily restricted',
  COMMENT_RESTRICTION: 'Commenting is temporarily restricted',
  MESSAGE_RESTRICTION: 'Direct messaging is temporarily restricted',
  INTERACTION_RESTRICTION: 'Following and post interactions are temporarily restricted',
};

@Injectable()
export class RestrictionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventEmitter2,
    private readonly audit: AuditService,
  ) {}

  static isAccountLevel(type: RestrictionType): boolean {
    return ACCOUNT_LEVEL_TYPES.includes(type);
  }

  /**
   * Applies an administrative restriction inside a transaction.
   * Account-level restrictions supersede weaker account-level restrictions and update User.status.
   * Feature-level restrictions allow multiple distinct feature types concurrently and keep User.status ACTIVE.
   */
  async apply(
    tx: Prisma.TransactionClient,
    p: {
      userId: string;
      type: RestrictionType;
      reason: string;
      publicReason?: string;
      evidenceRef?: string;
      policyRef?: string;
      imposedById: string;
      caseId?: string;
      violationId?: string;
      expiresAt?: Date | null;
    },
  ) {
    const isAccountLevel = RestrictionService.isAccountLevel(p.type);
    const requiresExpiry =
      p.type === RestrictionType.SUSPENSION || !isAccountLevel;

    if (requiresExpiry && !p.expiresAt) {
      throw new BadRequestException(
        'Temporary suspensions and feature restrictions require an expiration date (expiresAt)',
      );
    }
    if ((p.type === RestrictionType.BAN || p.type === RestrictionType.DEACTIVATION) && p.expiresAt) {
      throw new BadRequestException('Permanent bans and deactivations cannot have an expiration date');
    }

    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'restriction:' + p.userId}))`;

    if (isAccountLevel) {
      const activeAccount = await tx.userRestriction.findFirst({
        where: {
          userId: p.userId,
          status: RestrictionStatus.ACTIVE,
          type: { in: ACCOUNT_LEVEL_TYPES },
        },
      });

      if (activeAccount) {
        const curSev = ACCOUNT_SEVERITY[activeAccount.type] ?? 0;
        const nextSev = ACCOUNT_SEVERITY[p.type] ?? 0;
        if (curSev > nextSev) {
          throw new ConflictException('A more severe restriction is already active on this user');
        }
        await tx.userRestriction.update({
          where: { id: activeAccount.id },
          data: {
            status: RestrictionStatus.LIFTED,
            liftedAt: new Date(),
            liftedById: p.imposedById,
            liftReason: 'Superseded by higher or updated restriction',
          },
        });
      }
    } else {
      // Feature-level: supersede only active restriction of the same feature type
      await tx.userRestriction.updateMany({
        where: {
          userId: p.userId,
          status: RestrictionStatus.ACTIVE,
          type: p.type,
        },
        data: {
          status: RestrictionStatus.LIFTED,
          liftedAt: new Date(),
          liftedById: p.imposedById,
          liftReason: 'Superseded by updated feature restriction',
        },
      });
    }

    const restriction = await tx.userRestriction.create({
      data: {
        userId: p.userId,
        type: p.type,
        status: RestrictionStatus.ACTIVE,
        reason: p.reason,
        publicReason: p.publicReason || FEATURE_LABELS[p.type] || null,
        evidenceRef: p.evidenceRef || null,
        policyRef: p.policyRef || null,
        imposedById: p.imposedById,
        caseId: p.caseId || null,
        violationId: p.violationId || null,
        startsAt: new Date(),
        expiresAt: p.expiresAt ?? null,
      },
    });

    if (isAccountLevel && ACCOUNT_STATUS_FOR[p.type]) {
      await tx.user.update({
        where: { id: p.userId },
        data: {
          status: ACCOUNT_STATUS_FOR[p.type],
          statusUpdatedAt: new Date(),
        },
      });
    }

    await tx.userActivity.create({
      data: {
        userId: p.userId,
        type: 'RESTRICTION_APPLIED',
        refType: 'restriction',
        refId: restriction.id,
        title: FEATURE_LABELS[p.type] || 'Account restriction applied',
        body: p.publicReason || 'An administrative restriction was applied.',
        metadata: {
          expiresAt: p.expiresAt ?? null,
          type: p.type,
        },
      },
    });

    return restriction;
  }

  /**
   * Lifts an active restriction (specific restrictionId, specific types, or all active restrictions).
   * Restores User.status to ACTIVE when no account-level restriction remains active.
   */
  async lift(
    tx: Prisma.TransactionClient,
    p: {
      userId: string;
      liftedById: string | null;
      reason: string;
      status?: 'LIFTED' | 'EXPIRED';
      restrictionId?: string;
      types?: RestrictionType[];
    },
  ) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'restriction:' + p.userId}))`;

    const where: Prisma.UserRestrictionWhereInput = {
      userId: p.userId,
      status: RestrictionStatus.ACTIVE,
      ...(p.restrictionId ? { id: p.restrictionId } : {}),
      ...(p.types && p.types.length > 0 ? { type: { in: p.types } } : {}),
    };

    const activeList = await tx.userRestriction.findMany({ where });
    if (activeList.length === 0) {
      throw new NotFoundException('No active restriction found for this user');
    }

    const nextStatus = p.status === 'EXPIRED' ? RestrictionStatus.EXPIRED : RestrictionStatus.LIFTED;
    await tx.userRestriction.updateMany({
      where: { id: { in: activeList.map((a) => a.id) } },
      data: {
        status: nextStatus,
        liftedAt: new Date(),
        liftedById: p.liftedById,
        liftReason: p.reason,
      },
    });

    const remainingAccountRestriction = await tx.userRestriction.findFirst({
      where: {
        userId: p.userId,
        status: RestrictionStatus.ACTIVE,
        type: { in: ACCOUNT_LEVEL_TYPES },
      },
    });

    if (!remainingAccountRestriction) {
      await tx.user.update({
        where: { id: p.userId },
        data: {
          status: UserStatus.ACTIVE,
          statusUpdatedAt: new Date(),
        },
      });
    }

    await tx.userActivity.create({
      data: {
        userId: p.userId,
        type: 'RESTRICTION_LIFTED',
        refType: 'restriction',
        refId: activeList[0].id,
        title: 'Account restriction lifted',
        body: 'A restriction on your account has ended or was lifted.',
      },
    });

    return activeList[0];
  }

  /**
   * Handles expiry of a temporary suspension or feature restriction.
   */
  async expire(restrictionId: string) {
    const r = await this.prisma.userRestriction.findUnique({
      where: { id: restrictionId },
    });

    if (!r || r.status !== RestrictionStatus.ACTIVE || !r.expiresAt || r.expiresAt > new Date()) {
      return;
    }

    await this.prisma.$transaction(async (tx) => {
      await this.lift(tx, {
        userId: r.userId,
        restrictionId: r.id,
        liftedById: null,
        reason: 'Temporary restriction expired automatically',
        status: 'EXPIRED',
      });

      await this.audit.logInTx(tx, {
        category: 'SYSTEM_EVENT',
        action: 'RESTRICTION_EXPIRED',
        userId: r.userId,
        resource: `restriction:${r.id}`,
        payload: { restrictionId: r.id, userId: r.userId, type: r.type },
      });
    });

    this.events.emit(EVENTS.RESTRICTION_LIFTED, { userId: r.userId, type: r.type });
  }

  /**
   * Centralized backend API enforcement check for feature restrictions.
   * Lazily expires due restrictions and blocks restricted actions with 403.
   */
  async assertNoFeatureRestriction(userId: string, type: RestrictionType): Promise<void> {
    const active = await this.prisma.userRestriction.findFirst({
      where: {
        userId,
        type,
        status: RestrictionStatus.ACTIVE,
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!active) return;

    if (active.expiresAt && active.expiresAt <= new Date()) {
      await this.expire(active.id);
      return;
    }

    const untilMsg = active.expiresAt
      ? ` until ${active.expiresAt.toISOString()}`
      : '';

    throw new ForbiddenException({
      statusCode: 403,
      error: 'Forbidden',
      code: 'FEATURE_RESTRICTED',
      restrictionType: type,
      message: `${FEATURE_LABELS[type] || 'This action is restricted'}${untilMsg}.`,
      restriction: {
        id: active.id,
        type: active.type,
        publicReason: active.publicReason || FEATURE_LABELS[type],
        startsAt: active.startsAt,
        expiresAt: active.expiresAt,
      },
    });
  }

  async getActiveRestrictionsForUser(userId: string) {
    const rows = await this.prisma.userRestriction.findMany({
      where: {
        userId,
        status: RestrictionStatus.ACTIVE,
      },
      orderBy: { createdAt: 'desc' },
    });

    const active: typeof rows = [];
    for (const r of rows) {
      if (r.expiresAt && r.expiresAt <= new Date()) {
        await this.expire(r.id);
      } else {
        active.push(r);
      }
    }
    return active;
  }
}
