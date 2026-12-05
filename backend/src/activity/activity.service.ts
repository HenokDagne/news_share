import { Injectable, NotFoundException } from '@nestjs/common';
import { ActivityType, CaseStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ViolationStrikeService } from '../enforcement/violation-strike.service';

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
  ) {
    const v = w.violation || null;
    const resolvedCaseId = w.caseId || v?.reportCaseId || null;
    const rc = resolvedCaseId ? caseMap.get(resolvedCaseId) : null;
    const livePost = v?.post || rc?.targetPost || null;
    const snapshot = (rc?.snapshot as Record<string, any> | null) || null;
    const postId = livePost?.id || v?.postId || rc?.targetPostId || null;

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

    return {
      id: w.id,
      message: w.message,
      policyRef: w.policyRef,
      level: w.level,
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
      postCanDelete: Boolean(livePost && livePost.status === 'ACTIVE'),
      post: postPreview,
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

    const caseMap = new Map<string, any>();
    if (caseIds.length > 0) {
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

    return warnings.map((w) => this.formatWarningDetail(w, caseMap));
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
