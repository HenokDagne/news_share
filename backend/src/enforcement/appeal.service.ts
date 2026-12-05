import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AppealStatus,
  AppealTargetType,
  ModerationActionType,
  Prisma,
  RestrictionStatus,
  RestrictionType,
  StrikeStatus,
  ViolationStatus,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { NotificationResponseDto } from '../notifications/dto/notification-response.dto';
import { AuthUser } from '../permissions/permissions.guard';
import { hasPermission } from '../permissions/permissions.catalog';
import { EnforcementPolicyService } from './enforcement-policy.service';
import {
  PendingNotification,
  ViolationStrikeService,
} from './violation-strike.service';
import { ReviewAppealDto, SubmitAppealDto } from './dto/enforcement.dto';

@Injectable()
export class AppealService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly policyService: EnforcementPolicyService,
    private readonly violationStrikes: ViolationStrikeService,
    private readonly notifications: NotificationsService,
  ) {}

  async submitAppeal(userId: string, dto: SubmitAppealDto) {
    const policy = await this.policyService.getActivePolicy();
    const pendingNotifications: PendingNotification[] = [];

    const appeal = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'appeal:' + userId + ':' + dto.targetType + ':' + dto.targetId}))`;

      let violationId: string | null = null;
      let strikeId: string | null = null;
      let warningId: string | null = null;
      let restrictionId: string | null = null;

      if (dto.targetType === AppealTargetType.VIOLATION) {
        const v = await tx.violation.findUnique({ where: { id: dto.targetId } });
        if (!v || v.userId !== userId) {
          throw new NotFoundException('Violation not found');
        }
        if (v.status !== ViolationStatus.CONFIRMED) {
          throw new BadRequestException('This violation is no longer active and cannot be appealed');
        }
        violationId = v.id;
      } else if (dto.targetType === AppealTargetType.STRIKE) {
        const s = await tx.userStrike.findUnique({ where: { id: dto.targetId } });
        if (!s || s.userId !== userId) {
          throw new NotFoundException('Strike not found');
        }
        if (s.status !== StrikeStatus.ACTIVE || s.expiresAt <= new Date()) {
          throw new BadRequestException('Only active strikes can be appealed');
        }
        strikeId = s.id;
        violationId = s.violationId;
      } else if (dto.targetType === AppealTargetType.WARNING) {
        const w = await tx.userWarning.findUnique({ where: { id: dto.targetId } });
        if (!w || w.userId !== userId) {
          throw new NotFoundException('Warning not found');
        }
        warningId = w.id;
        violationId = w.violationId;
      } else if (dto.targetType === AppealTargetType.RESTRICTION) {
        const r = await tx.userRestriction.findUnique({ where: { id: dto.targetId } });
        if (!r || r.userId !== userId) {
          throw new NotFoundException('Restriction not found');
        }
        if (r.status !== RestrictionStatus.ACTIVE) {
          throw new BadRequestException('Only active restrictions can be appealed');
        }
        restrictionId = r.id;
        violationId = r.violationId;
      }

      // Check existing appeals for the same target to prevent duplicate/repeat appeals
      const targetFilter: Prisma.ModerationAppealWhereInput = {
        userId,
        targetType: dto.targetType,
        ...(dto.targetType === AppealTargetType.VIOLATION ? { violationId: dto.targetId } : {}),
        ...(dto.targetType === AppealTargetType.STRIKE ? { strikeId: dto.targetId } : {}),
        ...(dto.targetType === AppealTargetType.WARNING ? { warningId: dto.targetId } : {}),
        ...(dto.targetType === AppealTargetType.RESTRICTION ? { restrictionId: dto.targetId } : {}),
      };

      const existing = await tx.moderationAppeal.findFirst({
        where: targetFilter,
        orderBy: { createdAt: 'desc' },
      });

      if (existing) {
        if (
          existing.status === AppealStatus.PENDING ||
          existing.status === AppealStatus.UNDER_REVIEW
        ) {
          throw new ConflictException('An appeal for this decision is already pending review');
        }
        if (existing.status === AppealStatus.APPROVED) {
          throw new ConflictException('This decision has already been successfully appealed');
        }
        if (
          existing.status === AppealStatus.REJECTED &&
          !existing.resubmissionAllowed &&
          !policy.allowAppealResubmission
        ) {
          throw new ConflictException(
            'Resubmission is not permitted for a previously rejected appeal',
          );
        }
      }

      const created = await tx.moderationAppeal.create({
        data: {
          userId,
          targetType: dto.targetType,
          violationId,
          strikeId,
          warningId,
          restrictionId,
          reason: dto.reason.trim(),
          details: dto.details?.trim() || null,
          status: AppealStatus.PENDING,
        },
      });

      await tx.userActivity.create({
        data: {
          userId,
          type: 'APPEAL_SUBMITTED',
          refType: 'appeal',
          refId: created.id,
          title: 'Appeal submitted',
          body: 'We received your appeal and our moderation team will review it.',
          metadata: { targetType: dto.targetType, targetId: dto.targetId },
        },
      });

      const notif = await this.notifications.createInTx(tx, {
        userId,
        type: 'appeal_submitted',
        message: 'Your moderation appeal has been submitted and is under review.',
      });
      pendingNotifications.push({ userId, notification: notif });

      await this.audit.logInTx(tx, {
        category: 'USER_ACTIVITY',
        action: 'APPEAL_SUBMITTED',
        userId,
        resource: `appeal:${created.id}`,
        payload: { targetType: dto.targetType, targetId: dto.targetId },
      });

      return created;
    }, { maxWait: 10000, timeout: 30000 });

    for (const item of pendingNotifications) {
      this.notifications.emitCreated(item.userId, item.notification);
    }

    return appeal;
  }

  async getMyAppeals(userId: string) {
    return this.prisma.moderationAppeal.findMany({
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
        updatedAt: true,
      },
    });
  }

  async listAppeals(params: {
    status?: AppealStatus;
    targetType?: AppealTargetType;
    q?: string;
    page?: number;
    pageSize?: number;
  }) {
    const page = Math.max(params.page || 1, 1);
    const pageSize = Math.min(Math.max(params.pageSize || 20, 1), 100);
    const skip = (page - 1) * pageSize;

    const where: Prisma.ModerationAppealWhereInput = {
      ...(params.status ? { status: params.status } : {}),
      ...(params.targetType ? { targetType: params.targetType } : {}),
      ...(params.q
        ? {
            OR: [
              { reason: { contains: params.q, mode: 'insensitive' } },
              { user: { profile: { username: { contains: params.q, mode: 'insensitive' } } } },
              { user: { email: { contains: params.q, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };

    const [total, items] = await Promise.all([
      this.prisma.moderationAppeal.count({ where }),
      this.prisma.moderationAppeal.findMany({
        where,
        skip,
        take: pageSize,
        orderBy: { createdAt: 'desc' },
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
          violation: true,
          strike: true,
          warning: true,
          restriction: true,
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

  async reviewAppeal(actor: AuthUser, appealId: string, dto: ReviewAppealDto) {
    const appeal = await this.prisma.moderationAppeal.findUnique({
      where: { id: appealId },
      include: {
        restriction: true,
        violation: true,
        strike: true,
      },
    });

    if (!appeal) {
      throw new NotFoundException('Appeal not found');
    }

    if (appeal.userId === actor.id) {
      throw new ForbiddenException('Conflict of interest: cannot review your own appeal');
    }

    if (
      appeal.status !== AppealStatus.PENDING &&
      appeal.status !== AppealStatus.UNDER_REVIEW
    ) {
      throw new ConflictException('This appeal has already been decided');
    }

    // Reversing permanent bans requires USERS_BAN
    const involvesBan =
      appeal.restriction?.type === RestrictionType.BAN ||
      appeal.violation?.actionTaken === 'PERMANENT_BAN';
    if (dto.decision === 'APPROVED' && involvesBan && !hasPermission(actor, 'USERS_BAN')) {
      throw new ForbiddenException('Missing permission USERS_BAN to reverse a permanent ban');
    }

    const pendingNotifications: PendingNotification[] = [];
    const now = new Date();

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'appeal:' + appeal.id}))`;

      const claim = await tx.moderationAppeal.updateMany({
        where: {
          id: appealId,
          status: { in: [AppealStatus.PENDING, AppealStatus.UNDER_REVIEW] },
        },
        data: {
          status:
            dto.decision === 'APPROVED' ? AppealStatus.APPROVED : AppealStatus.REJECTED,
          reviewedById: actor.id,
          reviewedAt: now,
          decisionReason: dto.decisionReason.trim(),
          internalNotes: dto.internalNotes?.trim() || null,
          resubmissionAllowed:
            dto.decision === 'REJECTED' ? Boolean(dto.resubmissionAllowed) : false,
        },
      });

      if (claim.count < 1) {
        throw new ConflictException('Appeal was already reviewed by another moderator');
      }

      if (dto.decision === 'APPROVED') {
        const targetViolationId = appeal.violationId || appeal.strike?.violationId || null;

        if (targetViolationId) {
          await tx.violation.updateMany({
            where: { id: targetViolationId, status: ViolationStatus.CONFIRMED },
            data: {
              status: ViolationStatus.REVERSED,
              reversedAt: now,
              reversedById: actor.id,
              reversalReason: dto.decisionReason.trim(),
            },
          });

          await tx.userStrike.updateMany({
            where: { violationId: targetViolationId, status: StrikeStatus.ACTIVE },
            data: {
              status: StrikeStatus.APPEALED_REVERSED,
              reversedAt: now,
              reversedById: actor.id,
              reversalReason: dto.decisionReason.trim(),
            },
          });
        }

        if (appeal.strikeId) {
          await tx.userStrike.updateMany({
            where: { id: appeal.strikeId, status: StrikeStatus.ACTIVE },
            data: {
              status: StrikeStatus.APPEALED_REVERSED,
              reversedAt: now,
              reversedById: actor.id,
              reversalReason: dto.decisionReason.trim(),
            },
          });
        }

        if (appeal.restrictionId) {
          await tx.userRestriction.updateMany({
            where: { id: appeal.restrictionId, status: RestrictionStatus.ACTIVE },
            data: {
              status: RestrictionStatus.LIFTED,
              liftedAt: now,
              liftedById: actor.id,
              liftReason: dto.decisionReason.trim(),
            },
          });
        }

        await this.violationStrikes.recalculateUserEnforcementStateInTx(
          tx,
          appeal.userId,
          actor.id,
          `Appeal ${appealId} approved: ${dto.decisionReason.trim()}`,
          targetViolationId || undefined,
        );
      }

      await tx.moderationAction.create({
        data: {
          type:
            dto.decision === 'APPROVED'
              ? ModerationActionType.APPROVE_APPEAL
              : ModerationActionType.REJECT_APPEAL,
          targetUserId: appeal.userId,
          performedById: actor.id,
          reason: dto.internalNotes?.trim() || dto.decisionReason.trim(),
          publicReason: dto.decisionReason.trim(),
          metadata: {
            appealId,
            targetType: appeal.targetType,
            decision: dto.decision,
          },
        },
      });

      await tx.userActivity.create({
        data: {
          userId: appeal.userId,
          type: 'APPEAL_DECIDED',
          refType: 'appeal',
          refId: appealId,
          title:
            dto.decision === 'APPROVED' ? 'Appeal approved' : 'Appeal not approved',
          body: dto.decisionReason.trim(),
          metadata: { decision: dto.decision, targetType: appeal.targetType },
        },
      });

      const notif = await this.notifications.createInTx(tx, {
        userId: appeal.userId,
        type: dto.decision === 'APPROVED' ? 'appeal_approved' : 'appeal_rejected',
        message:
          dto.decision === 'APPROVED'
            ? `Your appeal was approved: ${dto.decisionReason.trim()}`
            : `Your appeal was reviewed and declined: ${dto.decisionReason.trim()}`,
      });
      pendingNotifications.push({ userId: appeal.userId, notification: notif });

      await this.audit.logInTx(tx, {
        category: 'ADMIN_ACTION',
        action: dto.decision === 'APPROVED' ? 'APPEAL_APPROVED' : 'APPEAL_REJECTED',
        userId: actor.id,
        resource: `appeal:${appealId}`,
        payload: {
          appealId,
          targetUserId: appeal.userId,
          decision: dto.decision,
          decisionReason: dto.decisionReason.trim(),
        },
      });

      return tx.moderationAppeal.findUnique({ where: { id: appealId } });
    }, { maxWait: 10000, timeout: 30000 });

    for (const item of pendingNotifications) {
      this.notifications.emitCreated(item.userId, item.notification);
    }

    return updated;
  }
}
