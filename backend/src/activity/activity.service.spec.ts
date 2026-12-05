import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { ActivityType, WarningStatus } from '@prisma/client';
import { ActivityService } from './activity.service';

describe('ActivityService (Warning Post Removal)', () => {
  const userId = 'user-1';
  const warningId = 'warn-1';
  const postId = 'post-1';

  let service: ActivityService;
  let prisma: any;
  let tx: any;
  let violationStrikes: any;
  let storage: any;

  beforeEach(() => {
    tx = {
      post: {
        findUnique: jest.fn().mockResolvedValue({
          id: postId,
          userId,
          imagePublicId: 'cloud-img-1',
        }),
        delete: jest.fn().mockResolvedValue({ id: postId }),
      },
      notification: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      userWarning: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      userActivity: {
        create: jest.fn().mockResolvedValue({ id: 'act-1' }),
      },
    };

    prisma = {
      $transaction: jest.fn(async (cb: any) => cb(tx)),
      userWarning: {
        findFirst: jest.fn().mockResolvedValue({
          id: warningId,
          userId,
          postId,
          caseId: 'case-1',
          violationId: 'viol-1',
          status: WarningStatus.ACTIVE,
          violation: { id: 'viol-1', postId, reportCaseId: 'case-1' },
        }),
        findMany: jest.fn().mockResolvedValue([
          {
            id: warningId,
            userId,
            postId,
            caseId: 'case-1',
            violationId: 'viol-1',
            level: 1,
            message: 'Inappropriate post',
            policyRef: 'INAPPROPRIATE_CONTENT',
            status: WarningStatus.RESOLVED,
            resolvedAt: new Date('2026-12-05T18:00:00Z'),
            resolutionReason: 'USER_REMOVED_POST',
            createdAt: new Date('2026-12-05T17:00:00Z'),
            readAt: new Date('2026-12-05T18:00:00Z'),
            violation: null,
          },
        ]),
        update: jest.fn(),
      },
      reportCase: {
        findUnique: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
      },
      moderationAppeal: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      enforcementPolicy: {
        findFirst: jest.fn().mockResolvedValue({ allowAppealResubmission: false }),
      },
    };

    violationStrikes = {
      getUserEnforcementSummary: jest.fn().mockResolvedValue({
        standing: 'GOOD',
        accountStatus: 'ACTIVE',
        warningCount: 0,
        totalWarningsCount: 1,
        activeStrikesCount: 0,
      }),
    };

    storage = {
      safeDelete: jest.fn().mockResolvedValue(undefined),
    };

    service = new ActivityService(prisma, violationStrikes, storage);
  });

  it('deletes the warned post, resolves only the linked warning, updates notification, and preserves history', async () => {
    const result = await service.removeWarnedPost(userId, warningId);

    expect(result.postRemoved).toBe(true);
    expect(tx.post.delete).toHaveBeenCalledWith({ where: { id: postId } });
    expect(storage.safeDelete).toHaveBeenCalledWith('cloud-img-1');
    expect(tx.notification.updateMany).toHaveBeenCalledWith({
      where: { userId, postId, type: 'admin_warning' },
      data: { postId: null, isRead: true },
    });
    expect(tx.userWarning.updateMany).toHaveBeenCalledWith({
      where: { id: warningId, userId, status: WarningStatus.ACTIVE },
      data: expect.objectContaining({
        status: WarningStatus.RESOLVED,
        resolutionReason: 'USER_REMOVED_POST',
        postId,
      }),
    });
    expect(tx.userActivity.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId,
          type: ActivityType.POST_REMOVED,
          refType: 'warning',
          refId: warningId,
        }),
      }),
    );
    expect(result.warning.status).toBe(WarningStatus.RESOLVED);
    expect(result.warning.canAppeal).toBe(false);
    expect(result.warning.postCanDelete).toBe(false);
    expect(result.accountStatus.warningCount).toBe(0);
    expect(result.accountStatus.standing).toBe('GOOD');
  });

  it('throws NotFoundException when warning does not belong to user', async () => {
    prisma.userWarning.findFirst.mockResolvedValue(null);
    await expect(service.removeWarnedPost(userId, 'missing-warn')).rejects.toThrow(
      NotFoundException,
    );
  });

  it('throws ForbiddenException if linked post is owned by another user', async () => {
    tx.post.findUnique.mockResolvedValue({
      id: postId,
      userId: 'other-user',
      imagePublicId: null,
    });
    await expect(service.removeWarnedPost(userId, warningId)).rejects.toThrow(
      ForbiddenException,
    );
    expect(tx.post.delete).not.toHaveBeenCalled();
    expect(tx.userWarning.updateMany).not.toHaveBeenCalled();
  });
});
