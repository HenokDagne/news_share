import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  ModerationActionType,
  Prisma,
  RestrictionStatus,
  RestrictionType,
  Role,
  StrikeStatus,
  UserStatus,
  ViolationSeverity,
  ViolationStatus,
  WarningStatus,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { NotificationResponseDto } from '../notifications/dto/notification-response.dto';
import { AuthUser } from '../permissions/permissions.guard';
import { hasPermission, RANK } from '../permissions/permissions.catalog';
import { EVENTS } from '../common/events/events';
import { EnforcementPolicyService } from './enforcement-policy.service';
import {
  ACCOUNT_LEVEL_TYPES,
  FEATURE_LEVEL_TYPES,
  RestrictionService,
} from './restriction.service';
import {
  ConfirmViolationDto,
  EnforcementActionOverride,
} from './dto/enforcement.dto';

export interface PendingNotification {
  userId: string;
  notification: NotificationResponseDto;
}

@Injectable()
export class ViolationStrikeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly restrictions: RestrictionService,
    private readonly policyService: EnforcementPolicyService,
    private readonly notifications: NotificationsService,
    private readonly events: EventEmitter2,
  ) {}

  /**
   * Lazily expires any active strikes past expiresAt for a user.
   */
  async expireDueStrikesInTx(tx: Prisma.TransactionClient, userId: string) {
    await tx.userStrike.updateMany({
      where: {
        userId,
        status: StrikeStatus.ACTIVE,
        expiresAt: { lte: new Date() },
      },
      data: {
        status: StrikeStatus.EXPIRED,
      },
    });
  }

  /**
   * Confirms a violation and executes policy-driven or reviewer-selected enforcement
   * inside an existing transaction using advisory locks and duplicate guards.
   */
  async confirmViolationInTx(
    tx: Prisma.TransactionClient,
    actor: AuthUser,
    dto: ConfirmViolationDto,
    pendingNotifications: PendingNotification[],
    dedupeKey?: string,
  ) {
    if (actor.id === dto.userId) {
      throw new ForbiddenException('You cannot confirm a violation against yourself');
    }

    const target = await tx.user.findUnique({
      where: { id: dto.userId },
      select: { id: true, role: true, status: true },
    });
    if (!target) {
      throw new NotFoundException('Target user not found');
    }

    if (actor.role !== Role.SUPER_ADMIN && RANK[actor.role] <= RANK[target.role]) {
      throw new ForbiddenException('Insufficient rank to enforce moderation actions on this user');
    }

    // Serialize all enforcement mutations for this user
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'enforcement:' + dto.userId}))`;

    const resolvedDedupeKey =
      dedupeKey ||
      (dto.reportId
        ? `report:${dto.reportId}`
        : dto.reportCaseId
          ? `case:${dto.reportCaseId}:user:${dto.userId}`
          : undefined);

    if (resolvedDedupeKey) {
      const existingViolation = await tx.violation.findUnique({
        where: { dedupeKey: resolvedDedupeKey },
      });
      if (existingViolation && existingViolation.status === ViolationStatus.CONFIRMED) {
        throw new ConflictException('A confirmed violation and strike already exist for this report/case');
      }
    }

    if (dto.postId && typeof tx.violation.findFirst === 'function') {
      const existingPostViolation = await tx.violation.findFirst({
        where: {
          userId: dto.userId,
          postId: dto.postId,
          status: ViolationStatus.CONFIRMED,
        },
        select: { id: true, category: true },
      });
      if (existingPostViolation) {
        throw new ConflictException(
          'An active moderation decision and violation already exist for this post.',
        );
      }
    }

    await this.expireDueStrikesInTx(tx, dto.userId);
    const policy = await this.policyService.getActivePolicy();
    const normalizedCategory = dto.category.trim().toUpperCase();

    const [priorConfirmedCount, activeStrikes, priorWarningsCount] = await Promise.all([
      tx.violation.count({
        where: { userId: dto.userId, status: ViolationStatus.CONFIRMED },
      }),
      tx.userStrike.findMany({
        where: {
          userId: dto.userId,
          status: StrikeStatus.ACTIVE,
          expiresAt: { gt: new Date() },
        },
        select: { id: true, weight: true },
      }),
      tx.userWarning.count({ where: { userId: dto.userId } }),
    ]);

    const currentActiveWeight = activeStrikes.reduce((acc, s) => acc + (s.weight || 1), 0);
    const severityRules = (policy.severityRules as Record<string, any>) || {};
    const severityRule = severityRules[dto.severity] || {
      strikeWeight: 1,
      firstViolationWarningOnly: true,
      skipWarning: false,
      immediateAction: null,
    };
    const strikeWeight = Math.max(1, Number(severityRule.strikeWeight || 1));
    const permanentBanConditions = (policy.permanentBanConditions as Record<string, any>) || {};

    // Determine enforcement level
    let resolvedAction: Exclude<EnforcementActionOverride, EnforcementActionOverride.AUTO>;
    const override = dto.actionOverride || EnforcementActionOverride.AUTO;

    if (override !== EnforcementActionOverride.AUTO) {
      resolvedAction = override;
    } else {
      const projectedWeight = currentActiveWeight + strikeWeight;
      const criticalAutoBan =
        dto.severity === ViolationSeverity.CRITICAL &&
        permanentBanConditions.criticalSeverityAutoBan !== false;

      if (criticalAutoBan || projectedWeight >= policy.permanentBanThreshold) {
        resolvedAction = EnforcementActionOverride.PERMANENT_BAN;
      } else if (projectedWeight >= policy.suspensionThreshold) {
        resolvedAction = EnforcementActionOverride.SUSPENSION;
      } else if (
        projectedWeight >= policy.featureRestrictionThreshold ||
        severityRule.immediateAction === 'FEATURE_RESTRICTION'
      ) {
        resolvedAction = EnforcementActionOverride.FEATURE_RESTRICTION;
      } else if (
        priorConfirmedCount === 0 &&
        priorWarningsCount === 0 &&
        policy.warningThreshold >= 1 &&
        !severityRule.skipWarning &&
        severityRule.firstViolationWarningOnly !== false
      ) {
        resolvedAction = EnforcementActionOverride.WARNING;
      } else {
        resolvedAction = EnforcementActionOverride.STRIKE;
      }
    }

    // Strict RBAC enforcement per sanction severity
    if (
      (resolvedAction === EnforcementActionOverride.PERMANENT_BAN ||
        resolvedAction === EnforcementActionOverride.SUSPENSION) &&
      !hasPermission(actor, 'USERS_BAN')
    ) {
      throw new ForbiddenException(
        `Missing required permission USERS_BAN to apply ${resolvedAction.toLowerCase().replace('_', ' ')}`,
      );
    }

    if (
      !hasPermission(actor, 'USERS_MANAGE') &&
      !hasPermission(actor, 'REPORTS_MODERATE')
    ) {
      throw new ForbiddenException('Missing permission to confirm violations');
    }

    const violation = await tx.violation.create({
      data: {
        userId: dto.userId,
        reportCaseId: dto.reportCaseId || null,
        reportId: dto.reportId || null,
        postId: dto.postId || null,
        reviewerId: actor.id,
        category: normalizedCategory,
        severity: dto.severity,
        status: ViolationStatus.CONFIRMED,
        title:
          dto.title?.trim() ||
          `Community Guidelines Violation: ${normalizedCategory.replace(/_/g, ' ')}`,
        reason: dto.reason.trim(),
        internalNotes: dto.internalNotes?.trim() || null,
        policyRef: dto.policyRef || null,
        dedupeKey: resolvedDedupeKey || null,
        actionTaken: resolvedAction,
      },
    });

    const now = new Date();
    let warning: any = null;
    let strike: any = null;
    const appliedRestrictions: any[] = [];
    let shouldRevokeSessions = false;
    let revokeReason = '';

    if (resolvedAction === EnforcementActionOverride.WARNING) {
      warning = await tx.userWarning.create({
        data: {
          userId: dto.userId,
          issuedById: actor.id,
          caseId: dto.reportCaseId || null,
          violationId: violation.id,
          postId: dto.postId || null,
          level: Math.min(priorWarningsCount + 1, 5),
          message: dto.reason.trim(),
          policyRef: dto.policyRef || null,
        },
      });

      await tx.moderationAction.create({
        data: {
          type: ModerationActionType.WARN_USER,
          caseId: dto.reportCaseId || null,
          targetUserId: dto.userId,
          targetPostId: dto.postId || null,
          performedById: actor.id,
          reason: dto.internalNotes?.trim() || dto.reason.trim(),
          publicReason: dto.reason.trim(),
          policyRef: dto.policyRef || null,
        },
      });

      await tx.userActivity.create({
        data: {
          userId: dto.userId,
          type: 'WARNING_RECEIVED',
          refType: 'warning',
          refId: warning.id,
          title: 'Community Guidelines Warning',
          body: dto.reason.trim(),
          metadata: {
            violationId: violation.id,
            category: normalizedCategory,
            severity: dto.severity,
            policyRef: dto.policyRef || null,
          },
        },
      });

      const warnNotif = await this.notifications.notifyAdminWarningInTx(tx, {
        userId: dto.userId,
        message: dto.reason.trim(),
        policyRef: dto.policyRef || null,
        postId: dto.postId ?? null,
      });
      pendingNotifications.push({ userId: dto.userId, notification: warnNotif });
    } else {
      // Accumulate strike (unique per violationId)
      const expiresAt = new Date(
        now.getTime() + policy.strikeExpirationDays * 86_400_000,
      );

      strike = await tx.userStrike.create({
        data: {
          userId: dto.userId,
          violationId: violation.id,
          issuedById: actor.id,
          category: normalizedCategory,
          severity: dto.severity,
          weight: strikeWeight,
          status: StrikeStatus.ACTIVE,
          reason: dto.reason.trim(),
          issuedAt: now,
          expiresAt,
        },
      });

      await tx.moderationAction.create({
        data: {
          type: ModerationActionType.ISSUE_STRIKE,
          caseId: dto.reportCaseId || null,
          targetUserId: dto.userId,
          targetPostId: dto.postId || null,
          performedById: actor.id,
          reason: dto.internalNotes?.trim() || dto.reason.trim(),
          publicReason: dto.reason.trim(),
          policyRef: dto.policyRef || null,
          expiresAt,
          metadata: {
            violationId: violation.id,
            strikeId: strike.id,
            weight: strikeWeight,
            category: normalizedCategory,
            severity: dto.severity,
          },
        },
      });

      await tx.userActivity.create({
        data: {
          userId: dto.userId,
          type: 'STRIKE_ISSUED',
          refType: 'strike',
          refId: strike.id,
          title: `Account Strike Issued (${normalizedCategory})`,
          body: dto.reason.trim(),
          metadata: {
            violationId: violation.id,
            category: normalizedCategory,
            severity: dto.severity,
            expiresAt: expiresAt.toISOString(),
          },
        },
      });

      const strikeNotif = await this.notifications.createInTx(tx, {
        userId: dto.userId,
        type: 'strike_issued',
        postId: dto.postId || null,
        message: `Community Guidelines strike (${normalizedCategory}): ${dto.reason.trim()}`,
      });
      pendingNotifications.push({ userId: dto.userId, notification: strikeNotif });

      if (resolvedAction === EnforcementActionOverride.FEATURE_RESTRICTION) {
        const defaultTypes = (policy.defaultRestrictionTypes as RestrictionType[]) || [
          RestrictionType.POST_RESTRICTION,
          RestrictionType.COMMENT_RESTRICTION,
        ];
        const typesToApply = (
          dto.restrictionTypes && dto.restrictionTypes.length > 0
            ? dto.restrictionTypes
            : defaultTypes
        ).filter((t) => FEATURE_LEVEL_TYPES.includes(t));

        const finalTypes =
          typesToApply.length > 0
            ? typesToApply
            : [RestrictionType.POST_RESTRICTION, RestrictionType.COMMENT_RESTRICTION];

        const days = dto.durationDays || policy.defaultRestrictionDays || 3;
        const restrictionExpiresAt = new Date(now.getTime() + days * 86_400_000);

        for (const rType of finalTypes) {
          const r = await this.restrictions.apply(tx, {
            userId: dto.userId,
            type: rType,
            reason: dto.internalNotes?.trim() || dto.reason.trim(),
            publicReason: dto.reason.trim(),
            policyRef: dto.policyRef || null,
            imposedById: actor.id,
            caseId: dto.reportCaseId || undefined,
            violationId: violation.id,
            expiresAt: restrictionExpiresAt,
          });
          appliedRestrictions.push(r);
        }

        await tx.moderationAction.create({
          data: {
            type: ModerationActionType.RESTRICT_FEATURES,
            caseId: dto.reportCaseId || null,
            targetUserId: dto.userId,
            performedById: actor.id,
            reason: dto.internalNotes?.trim() || dto.reason.trim(),
            publicReason: dto.reason.trim(),
            policyRef: dto.policyRef || null,
            expiresAt: restrictionExpiresAt,
            metadata: { types: finalTypes, violationId: violation.id },
          },
        });

        const featNotif = await this.notifications.createInTx(tx, {
          userId: dto.userId,
          type: 'feature_restricted',
          message: `Temporary feature restriction (${days}d): ${dto.reason.trim()}`,
        });
        pendingNotifications.push({ userId: dto.userId, notification: featNotif });
      } else if (resolvedAction === EnforcementActionOverride.SUSPENSION) {
        const days = dto.durationDays || policy.defaultSuspensionDays || 7;
        const suspensionExpiresAt = new Date(now.getTime() + days * 86_400_000);

        const r = await this.restrictions.apply(tx, {
          userId: dto.userId,
          type: RestrictionType.SUSPENSION,
          reason: dto.internalNotes?.trim() || dto.reason.trim(),
          publicReason: dto.reason.trim(),
          policyRef: dto.policyRef || null,
          imposedById: actor.id,
          caseId: dto.reportCaseId || undefined,
          violationId: violation.id,
          expiresAt: suspensionExpiresAt,
        });
        appliedRestrictions.push(r);

        await tx.moderationAction.create({
          data: {
            type: ModerationActionType.SUSPEND_USER,
            caseId: dto.reportCaseId || null,
            targetUserId: dto.userId,
            performedById: actor.id,
            reason: dto.internalNotes?.trim() || dto.reason.trim(),
            publicReason: dto.reason.trim(),
            policyRef: dto.policyRef || null,
            restrictionId: r.id,
            expiresAt: suspensionExpiresAt,
          },
        });

        const suspNotif = await this.notifications.createInTx(tx, {
          userId: dto.userId,
          type: 'account_suspended',
          message: `Your account was temporarily suspended for ${days} days: ${dto.reason.trim()}`,
        });
        pendingNotifications.push({ userId: dto.userId, notification: suspNotif });

        shouldRevokeSessions = true;
        revokeReason = 'ACCOUNT_SUSPENDED';
      } else if (resolvedAction === EnforcementActionOverride.PERMANENT_BAN) {
        const r = await this.restrictions.apply(tx, {
          userId: dto.userId,
          type: RestrictionType.BAN,
          reason: dto.internalNotes?.trim() || dto.reason.trim(),
          publicReason: dto.reason.trim(),
          policyRef: dto.policyRef || null,
          imposedById: actor.id,
          caseId: dto.reportCaseId || undefined,
          violationId: violation.id,
          expiresAt: null,
        });
        appliedRestrictions.push(r);

        await tx.moderationAction.create({
          data: {
            type: ModerationActionType.BAN_USER,
            caseId: dto.reportCaseId || null,
            targetUserId: dto.userId,
            performedById: actor.id,
            reason: dto.internalNotes?.trim() || dto.reason.trim(),
            publicReason: dto.reason.trim(),
            policyRef: dto.policyRef || null,
            restrictionId: r.id,
          },
        });

        const banNotif = await this.notifications.createInTx(tx, {
          userId: dto.userId,
          type: 'account_banned',
          message: `Your account was permanently banned: ${dto.reason.trim()}`,
        });
        pendingNotifications.push({ userId: dto.userId, notification: banNotif });

        shouldRevokeSessions = true;
        revokeReason = 'ACCOUNT_BANNED';
      }
    }

    await this.audit.logInTx(tx, {
      category: 'ADMIN_ACTION',
      action: 'VIOLATION_CONFIRMED',
      userId: actor.id,
      resource: `user:${dto.userId}`,
      payload: {
        violationId: violation.id,
        category: normalizedCategory,
        severity: dto.severity,
        resolvedAction,
        strikeId: strike?.id || null,
        warningId: warning?.id || null,
      },
    });

    return {
      violation,
      strike,
      warning,
      restrictions: appliedRestrictions,
      resolvedAction,
      shouldRevokeSessions,
      revokeReason,
    };
  }

  /**
   * Standalone endpoint entry point for confirming a violation and enforcing policy.
   */
  async confirmViolation(actor: AuthUser, dto: ConfirmViolationDto) {
    const pendingNotifications: PendingNotification[] = [];

    const outcome = await this.prisma.$transaction(
      async (tx) => {
        return this.confirmViolationInTx(tx, actor, dto, pendingNotifications);
      },
      { maxWait: 10000, timeout: 30000 },
    );

    for (const item of pendingNotifications) {
      this.notifications.emitCreated(item.userId, item.notification);
    }

    if (outcome.shouldRevokeSessions) {
      await this.prisma.session.updateMany({
        where: { userId: dto.userId, revokedAt: null },
        data: { revokedAt: new Date(), revokedReason: outcome.revokeReason },
      });
      this.events.emit(EVENTS.RESTRICTION_APPLIED, {
        userId: dto.userId,
        type: outcome.revokeReason,
      });
    }

    return {
      violation: outcome.violation,
      strike: outcome.strike,
      warning: outcome.warning,
      restrictions: outcome.restrictions,
      actionTaken: outcome.resolvedAction,
    };
  }

  /**
   * Recalculates a user's enforcement state after a violation/strike reversal
   * or appeal approval, lifting invalidated restrictions & restoring ACTIVE status.
   */
  async recalculateUserEnforcementStateInTx(
    tx: Prisma.TransactionClient,
    userId: string,
    actorId: string,
    reason: string,
    reversedViolationId?: string,
  ) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'enforcement:' + userId}))`;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'restriction:' + userId}))`;

    await this.expireDueStrikesInTx(tx, userId);

    const policy = await this.policyService.getActivePolicy();
    const activeStrikes = await tx.userStrike.findMany({
      where: {
        userId,
        status: StrikeStatus.ACTIVE,
        expiresAt: { gt: new Date() },
      },
    });
    const remainingWeight = activeStrikes.reduce((acc, s) => acc + (s.weight || 1), 0);

    const activeRestrictions = await tx.userRestriction.findMany({
      where: {
        userId,
        status: RestrictionStatus.ACTIVE,
      },
    });

    const idsToLift: string[] = [];
    for (const r of activeRestrictions) {
      if (reversedViolationId && r.violationId === reversedViolationId) {
        idsToLift.push(r.id);
        continue;
      }
      if (r.type === RestrictionType.SUSPENSION && remainingWeight < policy.suspensionThreshold && r.violationId) {
        idsToLift.push(r.id);
        continue;
      }
      if (
        FEATURE_LEVEL_TYPES.includes(r.type) &&
        remainingWeight < policy.featureRestrictionThreshold &&
        r.violationId
      ) {
        const linkedViolation = await tx.violation.findUnique({
          where: { id: r.violationId },
          select: { status: true, severity: true },
        });
        if (!linkedViolation || linkedViolation.status !== ViolationStatus.CONFIRMED) {
          idsToLift.push(r.id);
        }
      }
    }

    if (idsToLift.length > 0) {
      await tx.userRestriction.updateMany({
        where: { id: { in: idsToLift } },
        data: {
          status: RestrictionStatus.LIFTED,
          liftedAt: new Date(),
          liftedById: actorId,
          liftReason: reason,
        },
      });
    }

    const remainingAccountRestriction = await tx.userRestriction.findFirst({
      where: {
        userId,
        status: RestrictionStatus.ACTIVE,
        type: { in: ACCOUNT_LEVEL_TYPES },
      },
    });

    if (!remainingAccountRestriction) {
      await tx.user.update({
        where: { id: userId },
        data: {
          status: UserStatus.ACTIVE,
          statusUpdatedAt: new Date(),
        },
      });
    }

    await this.audit.logInTx(tx, {
      category: 'ADMIN_ACTION',
      action: 'ENFORCEMENT_STATE_RECALCULATED',
      userId: actorId,
      resource: `user:${userId}`,
      payload: {
        remainingActiveStrikes: activeStrikes.length,
        remainingWeight,
        liftedRestrictionIds: idsToLift,
        reason,
      },
    });

    return {
      remainingActiveStrikes: activeStrikes.length,
      remainingWeight,
      liftedRestrictionIds: idsToLift,
    };
  }

  /**
   * Reverses a confirmed violation and recalculates the user's enforcement state.
   */
  async reverseViolation(actor: AuthUser, violationId: string, reason: string) {
    const existing = await this.prisma.violation.findUnique({
      where: { id: violationId },
      include: { strike: true },
    });

    if (!existing) {
      throw new NotFoundException('Violation not found');
    }
    if (existing.status === ViolationStatus.REVERSED) {
      throw new BadRequestException('Violation has already been reversed');
    }
    if (existing.actionTaken === 'PERMANENT_BAN' && !hasPermission(actor, 'USERS_BAN')) {
      throw new ForbiddenException('Missing permission USERS_BAN to reverse a permanent ban violation');
    }

    const pendingNotifications: PendingNotification[] = [];

    const result = await this.prisma.$transaction(async (tx) => {
      await tx.violation.update({
        where: { id: violationId },
        data: {
          status: ViolationStatus.REVERSED,
          reversedAt: new Date(),
          reversedById: actor.id,
          reversalReason: reason,
        },
      });

      if (existing.strike && existing.strike.status === StrikeStatus.ACTIVE) {
        await tx.userStrike.update({
          where: { id: existing.strike.id },
          data: {
            status: StrikeStatus.REVOKED,
            reversedAt: new Date(),
            reversedById: actor.id,
            reversalReason: reason,
          },
        });
      }

      const recalc = await this.recalculateUserEnforcementStateInTx(
        tx,
        existing.userId,
        actor.id,
        reason,
        violationId,
      );

      await tx.moderationAction.create({
        data: {
          type: ModerationActionType.REVERSE_VIOLATION,
          caseId: existing.reportCaseId,
          targetUserId: existing.userId,
          performedById: actor.id,
          reason,
          publicReason: 'A previous community guidelines violation was reversed.',
          metadata: { violationId },
        },
      });

      await tx.userActivity.create({
        data: {
          userId: existing.userId,
          type: 'VIOLATION_REVERSED',
          refType: 'violation',
          refId: violationId,
          title: 'Violation & Strike Reversed',
          body: 'A previous violation record has been reversed following review.',
        },
      });

      const notif = await this.notifications.createInTx(tx, {
        userId: existing.userId,
        type: 'violation_reversed',
        message: 'A previous community guidelines violation has been reversed following review.',
      });
      pendingNotifications.push({ userId: existing.userId, notification: notif });

      return recalc;
    }, { maxWait: 10000, timeout: 30000 });

    for (const item of pendingNotifications) {
      this.notifications.emitCreated(item.userId, item.notification);
    }

    return {
      reversed: true,
      violationId,
      ...result,
    };
  }

  /**
   * Lists violations for reviewer hub with filtering and pagination.
   */
  async listViolations(params: {
    userId?: string;
    category?: string;
    severity?: ViolationSeverity;
    status?: ViolationStatus;
    q?: string;
    page?: number;
    pageSize?: number;
  }) {
    const page = Math.max(params.page || 1, 1);
    const pageSize = Math.min(Math.max(params.pageSize || 20, 1), 100);
    const skip = (page - 1) * pageSize;

    const where: Prisma.ViolationWhereInput = {
      ...(params.userId ? { userId: params.userId } : {}),
      ...(params.category ? { category: params.category.toUpperCase() } : {}),
      ...(params.severity ? { severity: params.severity } : {}),
      ...(params.status ? { status: params.status } : {}),
      ...(params.q
        ? {
            OR: [
              { title: { contains: params.q, mode: 'insensitive' } },
              { reason: { contains: params.q, mode: 'insensitive' } },
              { category: { contains: params.q, mode: 'insensitive' } },
              { user: { profile: { username: { contains: params.q, mode: 'insensitive' } } } },
            ],
          }
        : {}),
    };

    const [total, items] = await Promise.all([
      this.prisma.violation.count({ where }),
      this.prisma.violation.findMany({
        where,
        skip,
        take: pageSize,
        orderBy: { confirmedAt: 'desc' },
        include: {
          user: {
            select: {
              id: true,
              email: true,
              status: true,
              profile: {
                select: {
                  username: true,
                  fullName: true,
                  avatarUrl: true,
                },
              },
            },
          },
          strike: true,
        },
      }),
    ]);

    return {
      items,
      total,
      page,
      pageSize,
      totalPages: Math.ceil(total / pageSize),
    };
  }

  /**
   * Returns a user's complete enforcement standing.
   * When includeInternal === false, internalNotes and staff-only details are stripped.
   */
  async getUserEnforcementSummary(userId: string, includeInternal = false) {
    // Lazily expire due strikes & restrictions
    await this.prisma.userStrike.updateMany({
      where: {
        userId,
        status: StrikeStatus.ACTIVE,
        expiresAt: { lte: new Date() },
      },
      data: { status: StrikeStatus.EXPIRED },
    });

    const [policy, user, warnings, strikes, violations, activeRestrictions, appeals] =
      await Promise.all([
        this.policyService.getActivePolicy(),
        this.prisma.user.findUnique({
          where: { id: userId },
          select: { id: true, status: true },
        }),
        this.prisma.userWarning.findMany({
          where: { userId },
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            message: true,
            policyRef: true,
            level: true,
            caseId: true,
            violationId: true,
            postId: true,
            status: true,
            resolvedAt: true,
            resolutionReason: true,
            createdAt: true,
            readAt: true,
          },
        }),
        this.prisma.userStrike.findMany({
          where: { userId },
          orderBy: { issuedAt: 'desc' },
          select: {
            id: true,
            violationId: true,
            category: true,
            severity: true,
            weight: true,
            status: true,
            reason: true,
            issuedAt: true,
            expiresAt: true,
            reversedAt: true,
            reversalReason: true,
          },
        }),
        this.prisma.violation.findMany({
          where: { userId },
          orderBy: { confirmedAt: 'desc' },
          select: {
            id: true,
            category: true,
            severity: true,
            status: true,
            title: true,
            reason: true,
            policyRef: true,
            actionTaken: true,
            confirmedAt: true,
            reversedAt: true,
            reversalReason: true,
            postId: true,
            ...(includeInternal ? { internalNotes: true, reviewerId: true, reportCaseId: true } : {}),
          },
        }),
        this.restrictions.getActiveRestrictionsForUser(userId),
        this.prisma.moderationAppeal.findMany({
          where: { userId },
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            targetType: true,
            violationId: true,
            strikeId: true,
            warningId: true,
            restrictionId: true,
            reason: true,
            details: true,
            status: true,
            decisionReason: true,
            resubmissionAllowed: true,
            reviewedAt: true,
            createdAt: true,
            ...(includeInternal ? { internalNotes: true, reviewedById: true } : {}),
          },
        }),
      ]);

    const activeWarnings = warnings.filter(
      (w: any) => (w.status || WarningStatus.ACTIVE) === WarningStatus.ACTIVE,
    );
    const activeStrikes = strikes.filter(
      (s) => s.status === StrikeStatus.ACTIVE && s.expiresAt > new Date(),
    );
    const activeStrikeWeight = activeStrikes.reduce((acc, s) => acc + (s.weight || 1), 0);

    let standing: 'GOOD' | 'WARNED' | 'RESTRICTED' | 'SUSPENDED' | 'BANNED' | 'DEACTIVATED' =
      'GOOD';
    if (user?.status === UserStatus.BANNED) standing = 'BANNED';
    else if (user?.status === UserStatus.SUSPENDED) standing = 'SUSPENDED';
    else if (user?.status === UserStatus.DEACTIVATED) standing = 'DEACTIVATED';
    else if (activeRestrictions.length > 0 || activeStrikes.length > 0) standing = 'RESTRICTED';
    else if (activeWarnings.length > 0) standing = 'WARNED';

    return {
      standing,
      accountStatus: user?.status || UserStatus.ACTIVE,
      warningCount: activeWarnings.length,
      totalWarningsCount: warnings.length,
      activeStrikesCount: activeStrikes.length,
      activeStrikeWeight,
      totalStrikesCount: strikes.length,
      strikeThreshold: policy.permanentBanThreshold,
      featureRestrictionThreshold: policy.featureRestrictionThreshold,
      suspensionThreshold: policy.suspensionThreshold,
      strikeExpirationDays: policy.strikeExpirationDays,
      activeRestriction: activeRestrictions[0] || null,
      activeRestrictions: activeRestrictions.map((r) => ({
        id: r.id,
        type: r.type,
        status: r.status,
        publicReason: r.publicReason,
        policyRef: r.policyRef,
        startsAt: r.startsAt,
        expiresAt: r.expiresAt,
        violationId: r.violationId,
        ...(includeInternal ? { reason: r.reason } : {}),
      })),
      activeStrikes,
      strikes,
      warnings,
      violations,
      appeals,
    };
  }
}
