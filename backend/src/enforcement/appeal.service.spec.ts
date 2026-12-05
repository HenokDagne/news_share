import { ConflictException, ForbiddenException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import {
  AppealStatus,
  AppealTargetType,
  RestrictionType,
  Role,
  StrikeStatus,
  ViolationStatus,
} from '@prisma/client';
import { AppealService } from './appeal.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { EnforcementPolicyService } from './enforcement-policy.service';
import { ViolationStrikeService } from './violation-strike.service';
import { NotificationsService } from '../notifications/notifications.service';

describe('AppealService', () => {
  let service: AppealService;
  let prisma: any;
  let tx: any;
  let violationStrikes: { recalculateUserEnforcementStateInTx: jest.Mock };
  let notifications: { createInTx: jest.Mock; emitCreated: jest.Mock };
  let policyService: { getActivePolicy: jest.Mock };

  const adminActor = {
    id: 'admin-1',
    role: Role.ADMIN,
    permissions: ['REPORTS_MODERATE', 'USERS_BAN'] as any,
  };

  const moderatorActor = {
    id: 'mod-1',
    role: Role.MODERATOR,
    permissions: ['REPORTS_MODERATE'] as any,
  };

  beforeEach(async () => {
    tx = {
      $executeRaw: jest.fn().mockResolvedValue(1),
      violation: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'v1',
          userId: 'u1',
          status: ViolationStatus.CONFIRMED,
        }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      userStrike: {
        findUnique: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      userWarning: { findUnique: jest.fn() },
      userRestriction: {
        findUnique: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      moderationAppeal: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockImplementation(({ data }) => ({ id: 'app-1', ...data })),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findUnique: jest.fn().mockResolvedValue({ id: 'app-1', status: AppealStatus.APPROVED }),
      },
      moderationAction: { create: jest.fn() },
      userActivity: { create: jest.fn() },
    };

    prisma = {
      $transaction: jest.fn((cb: any) => cb(tx)),
      moderationAppeal: {
        findUnique: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
      },
    };

    violationStrikes = {
      recalculateUserEnforcementStateInTx: jest.fn().mockResolvedValue({
        remainingActiveStrikes: 0,
        remainingWeight: 0,
        liftedRestrictionIds: ['rest-1'],
      }),
    };
    notifications = {
      createInTx: jest.fn().mockResolvedValue({
        id: 'notif-1',
        type: 'appeal_approved',
        message: 'Appeal approved',
        isRead: false,
        createdAt: new Date().toISOString(),
        postId: null,
        actor: null,
      }),
      emitCreated: jest.fn(),
    };
    policyService = {
      getActivePolicy: jest.fn().mockResolvedValue({ allowAppealResubmission: false }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AppealService,
        { provide: PrismaService, useValue: prisma },
        { provide: AuditService, useValue: { logInTx: jest.fn() } },
        { provide: EnforcementPolicyService, useValue: policyService },
        { provide: ViolationStrikeService, useValue: violationStrikes },
        { provide: NotificationsService, useValue: notifications },
      ],
    }).compile();

    service = module.get<AppealService>(AppealService);
  });

  it('submits an appeal and prevents duplicate appeals for the same target', async () => {
    const first = await service.submitAppeal('u1', {
      targetType: AppealTargetType.VIOLATION,
      targetId: 'v1',
      reason: 'This was news reporting context, not harassment.',
    });
    expect(first.id).toBe('app-1');

    tx.moderationAppeal.findFirst.mockResolvedValue({
      id: 'app-1',
      status: AppealStatus.PENDING,
      resubmissionAllowed: false,
    });

    await expect(
      service.submitAppeal('u1', {
        targetType: AppealTargetType.VIOLATION,
        targetId: 'v1',
        reason: 'Submitting duplicate appeal again.',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('prevents resubmission after rejection unless explicitly permitted', async () => {
    tx.moderationAppeal.findFirst.mockResolvedValue({
      id: 'app-1',
      status: AppealStatus.REJECTED,
      resubmissionAllowed: false,
    });

    await expect(
      service.submitAppeal('u1', {
        targetType: AppealTargetType.VIOLATION,
        targetId: 'v1',
        reason: 'Trying to appeal again after rejection.',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('approving an appeal reverses violation and strike and recalculates enforcement state', async () => {
    prisma.moderationAppeal.findUnique.mockResolvedValue({
      id: 'app-1',
      userId: 'u1',
      targetType: AppealTargetType.STRIKE,
      violationId: 'v1',
      strikeId: 's1',
      status: AppealStatus.PENDING,
      restriction: null,
      violation: { id: 'v1', actionTaken: 'SUSPENSION' },
      strike: { id: 's1', violationId: 'v1' },
    });

    await service.reviewAppeal(adminActor, 'app-1', {
      decision: 'APPROVED',
      decisionReason: 'Reviewed context; no guideline breach.',
      internalNotes: 'INTERNAL_STAFF_NOTE',
    });

    expect(tx.violation.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'v1', status: ViolationStatus.CONFIRMED },
        data: expect.objectContaining({ status: ViolationStatus.REVERSED }),
      }),
    );
    expect(tx.userStrike.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 's1', status: StrikeStatus.ACTIVE },
        data: expect.objectContaining({ status: StrikeStatus.APPEALED_REVERSED }),
      }),
    );
    expect(violationStrikes.recalculateUserEnforcementStateInTx).toHaveBeenCalledWith(
      tx,
      'u1',
      'admin-1',
      expect.stringContaining('Appeal app-1 approved'),
      'v1',
    );
    expect(JSON.stringify(notifications.emitCreated.mock.calls)).not.toContain('INTERNAL_STAFF_NOTE');
  });

  it('blocks unauthorized reviewer from reversing a permanent ban appeal', async () => {
    prisma.moderationAppeal.findUnique.mockResolvedValue({
      id: 'app-ban',
      userId: 'u1',
      targetType: AppealTargetType.RESTRICTION,
      restrictionId: 'r-ban',
      status: AppealStatus.PENDING,
      restriction: { id: 'r-ban', type: RestrictionType.BAN },
      violation: null,
      strike: null,
    });

    await expect(
      service.reviewAppeal(moderatorActor, 'app-ban', {
        decision: 'APPROVED',
        decisionReason: 'Want to lift permanent ban',
      }),
    ).rejects.toThrow(ForbiddenException);
  });
});
