import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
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
  WarningStatus,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AuthUser } from '../permissions/permissions.guard';
import { hasPermission } from '../permissions/permissions.catalog';
import { EnforcementPolicyService } from './enforcement-policy.service';
import { FEATURE_LEVEL_TYPES, RestrictionService } from './restriction.service';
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
    @Optional() private readonly restrictions?: RestrictionService,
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

      // Check existing appeals for the same target or linked violation to prevent duplicate appeals
      const targetFilter: Prisma.ModerationAppealWhereInput = {
        userId,
        OR: [
          {
            targetType: dto.targetType,
            ...(dto.targetType === AppealTargetType.VIOLATION ? { violationId: dto.targetId } : {}),
            ...(dto.targetType === AppealTargetType.STRIKE ? { strikeId: dto.targetId } : {}),
            ...(dto.targetType === AppealTargetType.WARNING ? { warningId: dto.targetId } : {}),
            ...(dto.targetType === AppealTargetType.RESTRICTION ? { restrictionId: dto.targetId } : {}),
          },
          ...(violationId &&
          (dto.targetType === AppealTargetType.WARNING ||
            dto.targetType === AppealTargetType.VIOLATION)
            ? [{ violationId }]
            : []),
        ],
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

  private async enrichAppealsWithContext(items: any[]) {
    const caseIds = Array.from(
      new Set(
        items
          .map((a) => a.warning?.caseId || a.violation?.reportCaseId)
          .filter((id): id is string => Boolean(id)),
      ),
    );

    const caseMap = new Map<string, any>();
    if (caseIds.length > 0 && typeof this.prisma.reportCase?.findMany === 'function') {
      const cases = await this.prisma.reportCase.findMany({
        where: { id: { in: caseIds } },
        select: {
          id: true,
          targetPostId: true,
          topReason: true,
          closedAt: true,
          snapshot: true,
          targetPost: {
            select: {
              id: true,
              title: true,
              content: true,
              imageUrl: true,
              imageResourceType: true,
              status: true,
              createdAt: true,
            },
          },
        },
      });
      for (const c of cases) {
        caseMap.set(c.id, c);
      }
    }

    return items.map((a) => {
      const resolvedCaseId = a.warning?.caseId || a.violation?.reportCaseId || null;
      const rc = resolvedCaseId ? caseMap.get(resolvedCaseId) : null;
      const livePost = a.violation?.post || rc?.targetPost || null;
      const snapshot = (rc?.snapshot as Record<string, any> | null) || null;
      const postId = livePost?.id || a.violation?.postId || rc?.targetPostId || null;

      const reportedPost = livePost
        ? {
            id: livePost.id,
            title: livePost.title,
            content: livePost.content,
            imageUrl: livePost.imageUrl,
            imageResourceType: livePost.imageResourceType || 'image',
            status: livePost.status,
            createdAt: livePost.createdAt,
          }
        : snapshot && (snapshot.title || snapshot.content || snapshot.imageUrl)
          ? {
              id: postId,
              title: snapshot.title || null,
              content: snapshot.content || null,
              imageUrl: snapshot.imageUrl || null,
              imageResourceType: snapshot.imageResourceType || 'image',
              status: 'DELETED',
              createdAt: snapshot.createdAt || null,
            }
          : null;

      const originalWarning = a.warning
        ? {
            id: a.warning.id,
            message: a.warning.message,
            policyRef: a.warning.policyRef,
            level: a.warning.level,
            createdAt: a.warning.createdAt,
          }
        : a.violation
          ? {
              id: null,
              message: a.violation.reason,
              policyRef: a.violation.policyRef,
              level: null,
              createdAt: a.violation.confirmedAt,
            }
          : null;

      return {
        ...a,
        caseId: resolvedCaseId,
        reportedPost,
        originalWarning,
      };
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

    const [total, rawItems] = await Promise.all([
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
          violation: {
            include: {
              post: {
                select: {
                  id: true,
                  title: true,
                  content: true,
                  imageUrl: true,
                  imageResourceType: true,
                  status: true,
                  createdAt: true,
                },
              },
            },
          },
          strike: true,
          warning: true,
          restriction: true,
        },
      }),
    ]);

    const items = await this.enrichAppealsWithContext(rawItems);

    return {
      items,
      total,
      page,
      pageSize,
      totalPages: Math.ceil(total / pageSize),
    };
  }

  async getAppeal(appealId: string) {
    const raw = await this.prisma.moderationAppeal.findUnique({
      where: { id: appealId },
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
        violation: {
          include: {
            post: {
              select: {
                id: true,
                title: true,
                content: true,
                imageUrl: true,
                imageResourceType: true,
                status: true,
                createdAt: true,
              },
            },
          },
        },
        strike: true,
        warning: true,
        restriction: true,
      },
    });

    if (!raw) {
      throw new NotFoundException('Appeal not found');
    }

    const [enriched] = await this.enrichAppealsWithContext([raw]);
    const summary = await this.violationStrikes.getUserEnforcementSummary(raw.userId, true);

    return {
      ...enriched,
      userSummary: {
        standing: summary.standing,
        accountStatus: summary.accountStatus,
        warningCount: summary.warningCount,
        activeStrikesCount: summary.activeStrikesCount,
        strikeThreshold: summary.strikeThreshold,
        activeRestrictions: summary.activeRestrictions,
      },
    };
  }

  async reviewAppeal(actor: AuthUser, appealId: string, dto: ReviewAppealDto) {
    const appeal = await this.prisma.moderationAppeal.findUnique({
      where: { id: appealId },
      include: {
        restriction: true,
        violation: true,
        strike: true,
        warning: true,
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

    const extraAction = dto.decision === 'REJECTED' ? dto.accountAction || 'NONE' : 'NONE';
    const shouldRemovePost =
      dto.decision === 'REJECTED' && (Boolean(dto.removePost) || extraAction === 'REMOVE_POST');

    if (shouldRemovePost && !hasPermission(actor, 'POSTS_REMOVE')) {
      throw new ForbiddenException('Missing permission POSTS_REMOVE to remove reported post');
    }
    if (extraAction === 'FEATURE_RESTRICTION' && !hasPermission(actor, 'USERS_MANAGE')) {
      throw new ForbiddenException('Missing permission USERS_MANAGE to restrict features');
    }
    if (
      (extraAction === 'SUSPENSION' || extraAction === 'PERMANENT_BAN') &&
      !hasPermission(actor, 'USERS_BAN')
    ) {
      throw new ForbiddenException('Missing permission USERS_BAN to suspend or ban user');
    }

    const pendingNotifications: PendingNotification[] = [];
    const now = new Date();
    let shouldRevokeSessions = false;
    let revokeReason = '';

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

      const targetViolationId = appeal.violationId || appeal.strike?.violationId || null;

      if (dto.decision === 'APPROVED') {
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

        // Resolve the appealed UserWarning record so the profile/warning badge clears while preserving history
        if (appeal.warningId || targetViolationId) {
          const whereClause = {
            status: WarningStatus.ACTIVE,
            OR: [
              ...(appeal.warningId ? [{ id: appeal.warningId }] : []),
              ...(targetViolationId ? [{ violationId: targetViolationId }] : []),
            ],
          };
          if (typeof tx.userWarning?.updateMany === 'function') {
            await tx.userWarning.updateMany({
              where: whereClause,
              data: {
                status: WarningStatus.RESOLVED,
                resolvedAt: now,
                resolutionReason: 'APPEAL_APPROVED',
              },
            });
          } else if (typeof tx.userWarning?.deleteMany === 'function') {
            await tx.userWarning.deleteMany({
              where: {
                OR: whereClause.OR,
              },
            });
          }
        }

        await this.violationStrikes.recalculateUserEnforcementStateInTx(
          tx,
          appeal.userId,
          actor.id,
          `Appeal ${appealId} approved: ${dto.decisionReason.trim()}`,
          targetViolationId || undefined,
        );
      } else {
        // Optional post removal or account enforcement when upholding warning
        let linkedPostId: string | null = appeal.violation?.postId || null;
        if (!linkedPostId && appeal.warning?.caseId && typeof tx.reportCase?.findUnique === 'function') {
          const rc = await tx.reportCase.findUnique({
            where: { id: appeal.warning.caseId },
            select: { targetPostId: true },
          });
          linkedPostId = rc?.targetPostId || null;
        }

        if (shouldRemovePost && linkedPostId && typeof tx.post?.updateMany === 'function') {
          const rmRes = await tx.post.updateMany({
            where: { id: linkedPostId, status: 'ACTIVE' },
            data: {
              status: 'REMOVED',
              removedAt: now,
              removedById: actor.id,
              removalReason: dto.decisionReason.trim(),
            },
          });
          if (rmRes.count > 0) {
            await tx.moderationAction.create({
              data: {
                type: ModerationActionType.REMOVE_POST,
                targetUserId: appeal.userId,
                targetPostId: linkedPostId,
                performedById: actor.id,
                reason: dto.internalNotes?.trim() || dto.decisionReason.trim(),
                publicReason: dto.decisionReason.trim(),
                metadata: { appealId },
              },
            });
          }
        }

        if (extraAction === 'FEATURE_RESTRICTION' && this.restrictions) {
          const days = dto.durationDays || 3;
          const expiresAt = new Date(now.getTime() + days * 86_400_000);
          const types = (
            dto.restrictionTypes && dto.restrictionTypes.length > 0
              ? dto.restrictionTypes
              : [RestrictionType.POST_RESTRICTION, RestrictionType.COMMENT_RESTRICTION]
          ).filter((t) => FEATURE_LEVEL_TYPES.includes(t));

          for (const rType of types) {
            await this.restrictions.apply(tx, {
              userId: appeal.userId,
              type: rType,
              reason: dto.internalNotes?.trim() || dto.decisionReason.trim(),
              publicReason: dto.decisionReason.trim(),
              imposedById: actor.id,
              violationId: targetViolationId || undefined,
              expiresAt,
            });
          }
          await tx.moderationAction.create({
            data: {
              type: ModerationActionType.RESTRICT_FEATURES,
              targetUserId: appeal.userId,
              performedById: actor.id,
              reason: dto.internalNotes?.trim() || dto.decisionReason.trim(),
              publicReason: dto.decisionReason.trim(),
              expiresAt,
              metadata: { appealId, types },
            },
          });
        } else if (extraAction === 'SUSPENSION' && this.restrictions) {
          const days = dto.durationDays || 7;
          const expiresAt = new Date(now.getTime() + days * 86_400_000);
          const r = await this.restrictions.apply(tx, {
            userId: appeal.userId,
            type: RestrictionType.SUSPENSION,
            reason: dto.internalNotes?.trim() || dto.decisionReason.trim(),
            publicReason: dto.decisionReason.trim(),
            imposedById: actor.id,
            violationId: targetViolationId || undefined,
            expiresAt,
          });
          await tx.moderationAction.create({
            data: {
              type: ModerationActionType.SUSPEND_USER,
              targetUserId: appeal.userId,
              performedById: actor.id,
              reason: dto.internalNotes?.trim() || dto.decisionReason.trim(),
              publicReason: dto.decisionReason.trim(),
              restrictionId: r.id,
              expiresAt,
              metadata: { appealId },
            },
          });
          shouldRevokeSessions = true;
          revokeReason = 'ACCOUNT_SUSPENDED';
        } else if (extraAction === 'PERMANENT_BAN' && this.restrictions) {
          const r = await this.restrictions.apply(tx, {
            userId: appeal.userId,
            type: RestrictionType.BAN,
            reason: dto.internalNotes?.trim() || dto.decisionReason.trim(),
            publicReason: dto.decisionReason.trim(),
            imposedById: actor.id,
            violationId: targetViolationId || undefined,
            expiresAt: null,
          });
          await tx.moderationAction.create({
            data: {
              type: ModerationActionType.BAN_USER,
              targetUserId: appeal.userId,
              performedById: actor.id,
              reason: dto.internalNotes?.trim() || dto.decisionReason.trim(),
              publicReason: dto.decisionReason.trim(),
              restrictionId: r.id,
              metadata: { appealId },
            },
          });
          shouldRevokeSessions = true;
          revokeReason = 'ACCOUNT_BANNED';
        }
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
            accountAction: extraAction,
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
            dto.decision === 'APPROVED'
              ? 'Appeal approved — warning removed'
              : 'Appeal reviewed — warning upheld',
          body: dto.decisionReason.trim(),
          metadata: { decision: dto.decision, targetType: appeal.targetType },
        },
      });

      const notif = await this.notifications.createInTx(tx, {
        userId: appeal.userId,
        type: dto.decision === 'APPROVED' ? 'appeal_approved' : 'appeal_rejected',
        message:
          dto.decision === 'APPROVED'
            ? `Your appeal was approved and the warning was removed: ${dto.decisionReason.trim()}`
            : `Your appeal was reviewed and the warning was upheld: ${dto.decisionReason.trim()}`,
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
          accountAction: extraAction,
        },
      });

      return tx.moderationAppeal.findUnique({ where: { id: appealId } });
    }, { maxWait: 10000, timeout: 30000 });

    if (shouldRevokeSessions && typeof (this.prisma as any).session?.updateMany === 'function') {
      await this.prisma.session.updateMany({
        where: { userId: appeal.userId, revokedAt: null },
        data: { revokedAt: new Date(), revokedReason: revokeReason },
      });
    }

    for (const item of pendingNotifications) {
      this.notifications.emitCreated(item.userId, item.notification);
    }

    return updated;
  }
}
