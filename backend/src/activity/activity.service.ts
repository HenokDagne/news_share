import { ForbiddenException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { ActivityType, CaseStatus, Prisma, WarningStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ViolationStrikeService } from '../enforcement/violation-strike.service';
import { StorageService } from '../storage/storage.service';

const STATUS_DISPLAY_MAP: Record<CaseStatus, string> = {
  PENDING: 'Received',
  UNDER_REVIEW: 'Under review',
  ACTION_TAKEN: 'Action taken',
  REJECTED: 'No violation found',
  RESOLVED: 'Resolved',
};

@Injectable()
export class ActivityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly violationStrikes: ViolationStrikeService,
    @Optional() private readonly storage?: StorageService,
  ) {}

  async getActivity(
    userId: string,
    params: {
      type?: ActivityType;
      unread?: boolean;
      limit?: number;
      cursor?: string;
    },
  ) {
    const take = Math.min(Math.max(params.limit || 20, 1), 50);

    const where: Prisma.UserActivityWhereInput = {
      userId,
      ...(params.type ? { type: params.type } : {}),
      ...(params.unread !== undefined ? { isRead: !params.unread } : {}),
    };

    const activities = await this.prisma.userActivity.findMany({
      where,
      take: take + 1,
      cursor: params.cursor ? { id: params.cursor } : undefined,
      orderBy: { createdAt: 'desc' },
    });

    let nextCursor: string | null = null;
    let items = activities;

    if (activities.length > take) {
      const nextItem = items.pop();
      nextCursor = nextItem?.id || null;
    }

    return {
      data: items,
      nextCursor,
      hasMore: nextCursor !== null,
    };
  }

  async getMyReports(userId: string, limit = 20, cursor?: string) {
    const take = Math.min(Math.max(limit, 1), 50);

    const reports = await this.prisma.report.findMany({
      where: { reporterId: userId },
      take: take + 1,
      cursor: cursor ? { id: cursor } : undefined,
      orderBy: { createdAt: 'desc' },
      include: {
        case: {
          select: {
            id: true,
            status: true,
            targetType: true,
            firstReportedAt: true,
            closedAt: true,
          },
        },
      },
    });

    let nextCursor: string | null = null;
    let items = reports;

    if (reports.length > take) {
      const nextItem = items.pop();
      nextCursor = nextItem?.id || null;
    }

    return {
      data: items.map((r) => ({
        id: r.id,
        targetKey: r.targetKey,
        targetType: r.case.targetType,
        reason: r.reason,
        details: r.details,
        createdAt: r.createdAt,
        status: STATUS_DISPLAY_MAP[r.case.status] || 'Received',
        rawStatus: r.case.status,
      })),
      nextCursor,
      hasMore: nextCursor !== null,
    };
  }

  private formatWarningDetail(
    w: any,
    caseMap: Map<string, any>,
    appealMap: Map<string, any>,
    globalAllowResubmit: boolean,
  ) {
    const v = w.violation || null;
    const resolvedCaseId = w.caseId || v?.reportCaseId || null;
    const rc = resolvedCaseId ? caseMap.get(resolvedCaseId) : null;
    const livePost = v?.post || rc?.targetPost || null;
    const snapshot = (rc?.snapshot as Record<string, any> | null) || null;
    const postId = livePost?.id || w.postId || v?.postId || rc?.targetPostId || null;
    const warningStatus = w.status || WarningStatus.ACTIVE;
    const isResolved = warningStatus === WarningStatus.RESOLVED;

    const postPreview = livePost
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

    const postStatus = livePost
      ? livePost.status
      : postPreview
        ? 'DELETED'
        : null;

    const existingAppeal =
      appealMap.get(`W:${w.id}`) ||
      (w.violationId ? appealMap.get(`V:${w.violationId}`) : null) ||
      null;

    const canAppeal =
      !isResolved &&
      (!existingAppeal ||
        (existingAppeal.status === 'REJECTED' &&
          (existingAppeal.resubmissionAllowed === true || globalAllowResubmit)));

    return {
      id: w.id,
      message: w.message,
      policyRef: w.policyRef,
      level: w.level,
      status: warningStatus,
      resolvedAt: w.resolvedAt || null,
      resolutionReason: w.resolutionReason || null,
      createdAt: w.createdAt,
      readAt: w.readAt,
      violationId: w.violationId || null,
      caseId: resolvedCaseId,
      category: v?.category || rc?.topReason || w.policyRef || 'COMMUNITY_GUIDELINES',
      violationTitle: v?.title || null,
      severity: v?.severity || null,
      reason: v?.reason || w.message,
      reviewDate: v?.confirmedAt || rc?.closedAt || w.createdAt,
      postId,
      postStatus,
      postCanDelete: Boolean(!isResolved && livePost && livePost.status === 'ACTIVE'),
      post: postPreview,
      appeal: existingAppeal
        ? {
            id: existingAppeal.id,
            targetType: existingAppeal.targetType,
            status: existingAppeal.status,
            reason: existingAppeal.reason,
            details: existingAppeal.details,
            decisionReason: existingAppeal.decisionReason,
            resubmissionAllowed: existingAppeal.resubmissionAllowed,
            reviewedAt: existingAppeal.reviewedAt,
            createdAt: existingAppeal.createdAt,
          }
        : null,
      canAppeal,
    };
  }

  async getMyWarnings(userId: string) {
    const warnings = await this.prisma.userWarning.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      include: {
        violation: {
          select: {
            id: true,
            category: true,
            severity: true,
            title: true,
            reason: true,
            policyRef: true,
            confirmedAt: true,
            postId: true,
            reportCaseId: true,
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
      },
    });

    const caseIds = Array.from(
      new Set(
        warnings
          .map((w) => w.caseId || w.violation?.reportCaseId)
          .filter((id): id is string => Boolean(id)),
      ),
    );
    const warningIds = warnings.map((w) => w.id);
    const violationIds = warnings
      .map((w) => w.violationId)
      .filter((id): id is string => Boolean(id));

    const [cases, appeals, activePolicy] = await Promise.all([
      caseIds.length > 0
        ? this.prisma.reportCase.findMany({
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
          })
        : Promise.resolve([]),
      warningIds.length > 0 || violationIds.length > 0
        ? this.prisma.moderationAppeal.findMany({
            where: {
              userId,
              OR: [
                ...(warningIds.length > 0 ? [{ warningId: { in: warningIds } }] : []),
                ...(violationIds.length > 0 ? [{ violationId: { in: violationIds } }] : []),
              ],
            },
            orderBy: { createdAt: 'desc' },
          })
        : Promise.resolve([]),
      this.prisma.enforcementPolicy.findFirst({
        where: { isActive: true },
        orderBy: { updatedAt: 'desc' },
        select: { allowAppealResubmission: true },
      }),
    ]);

    const caseMap = new Map<string, any>();
    for (const c of cases) {
      caseMap.set(c.id, c);
    }

    const appealMap = new Map<string, any>();
    for (const a of appeals) {
      if (a.warningId && !appealMap.has(`W:${a.warningId}`)) {
        appealMap.set(`W:${a.warningId}`, a);
      }
      if (a.violationId && !appealMap.has(`V:${a.violationId}`)) {
        appealMap.set(`V:${a.violationId}`, a);
      }
    }

    const globalAllowResubmit = Boolean(activePolicy?.allowAppealResubmission);

    return warnings.map((w) =>
      this.formatWarningDetail(w, caseMap, appealMap, globalAllowResubmit),
    );
  }

  async getMyWarningById(userId: string, warningId: string) {
    const warnings = await this.getMyWarnings(userId);
    const match = warnings.find((w) => w.id === warningId);
    if (!match) {
      throw new NotFoundException('Warning not found');
    }
    if (!match.readAt) {
      await this.prisma.userWarning
        .update({
          where: { id: warningId },
          data: { readAt: new Date() },
        })
        .catch(() => {});
    }
    return match;
  }

  async removeWarnedPost(userId: string, warningId: string) {
    const warning = await this.prisma.userWarning.findFirst({
      where: { id: warningId, userId },
      include: {
        violation: {
          select: { id: true, postId: true, reportCaseId: true },
        },
      },
    });

    if (!warning) {
      throw new NotFoundException('Warning not found');
    }

    const resolvedCaseId = warning.caseId || warning.violation?.reportCaseId || null;
    let linkedPostId: string | null = warning.postId || warning.violation?.postId || null;
    if (!linkedPostId && resolvedCaseId) {
      const rc = await this.prisma.reportCase.findUnique({
        where: { id: resolvedCaseId },
        select: { targetPostId: true },
      });
      linkedPostId = rc?.targetPostId || null;
    }

    const now = new Date();
    let deletedImagePublicId: string | null = null;
    let postRemoved = false;

    await this.prisma.$transaction(async (tx) => {
      if (linkedPostId) {
        const post = await tx.post.findUnique({
          where: { id: linkedPostId },
          select: { id: true, userId: true, imagePublicId: true },
        });
        if (post) {
          if (post.userId !== userId) {
            throw new ForbiddenException('You do not own this post');
          }
          deletedImagePublicId = post.imagePublicId || null;

          await tx.notification.updateMany({
            where: { userId, postId: linkedPostId, type: 'admin_warning' },
            data: { postId: null, isRead: true },
          });

          await tx.post.delete({ where: { id: linkedPostId } });
          postRemoved = true;
        } else {
          await tx.notification.updateMany({
            where: { userId, postId: linkedPostId, type: 'admin_warning' },
            data: { postId: null, isRead: true },
          });
        }
      }

      if (warning.status === WarningStatus.ACTIVE) {
        await tx.userWarning.updateMany({
          where: { id: warning.id, userId, status: WarningStatus.ACTIVE },
          data: {
            status: WarningStatus.RESOLVED,
            resolvedAt: now,
            resolutionReason: 'USER_REMOVED_POST',
            ...(linkedPostId ? { postId: linkedPostId } : {}),
          },
        });

        await tx.userActivity.create({
          data: {
            userId,
            type: ActivityType.POST_REMOVED,
            refType: 'warning',
            refId: warning.id,
            title: 'Warned post removed and warning resolved',
            body: 'You removed the violating post, automatically resolving the associated warning.',
            metadata: {
              warningId: warning.id,
              postId: linkedPostId,
              postRemoved,
            },
          },
        });
      }
    });

    if (deletedImagePublicId && this.storage) {
      await this.storage.safeDelete(deletedImagePublicId);
    }

    const [updatedWarning, accountStatus] = await Promise.all([
      this.getMyWarningById(userId, warningId),
      this.getAccountStatus(userId),
    ]);

    return {
      postRemoved,
      warning: updatedWarning,
      accountStatus,
    };
  }

  async getAccountStatus(userId: string) {
    return this.violationStrikes.getUserEnforcementSummary(userId, false);
  }

  async markRead(userId: string, id: string) {
    const act = await this.prisma.userActivity.findFirst({
      where: { id, userId },
    });

    if (!act) {
      throw new NotFoundException('Activity record not found');
    }

    return this.prisma.userActivity.update({
      where: { id },
      data: { isRead: true },
    });
  }

  async markAllRead(userId: string) {
    const result = await this.prisma.userActivity.updateMany({
      where: { userId, isRead: false },
      data: { isRead: true },
    });
    return { updated: result.count };
  }
}
