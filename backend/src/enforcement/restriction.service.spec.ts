import { ForbiddenException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { RestrictionStatus, RestrictionType, UserStatus } from '@prisma/client';
import { RestrictionService } from './restriction.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';

describe('RestrictionService', () => {
  let service: RestrictionService;
  let prisma: any;
  let tx: any;

  beforeEach(async () => {
    tx = {
      $executeRaw: jest.fn().mockResolvedValue(1),
      userRestriction: {
        findFirst: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn().mockImplementation(({ data }) => ({ id: 'r1', ...data })),
        update: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      user: { update: jest.fn() },
      userActivity: { create: jest.fn() },
    };

    prisma = {
      $transaction: jest.fn((cb: any) => cb(tx)),
      userRestriction: {
        findFirst: jest.fn(),
        findUnique: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RestrictionService,
        { provide: PrismaService, useValue: prisma },
        { provide: EventEmitter2, useValue: { emit: jest.fn() } },
        { provide: AuditService, useValue: { logInTx: jest.fn() } },
      ],
    }).compile();

    service = module.get<RestrictionService>(RestrictionService);
  });

  it('blocks restricted user when active feature restriction has not expired', async () => {
    prisma.userRestriction.findFirst.mockResolvedValue({
      id: 'r1',
      userId: 'u1',
      type: RestrictionType.POST_RESTRICTION,
      status: RestrictionStatus.ACTIVE,
      publicReason: 'Posting restricted',
      startsAt: new Date(Date.now() - 3600_000),
      expiresAt: new Date(Date.now() + 3600_000),
    });

    await expect(
      service.assertNoFeatureRestriction('u1', RestrictionType.POST_RESTRICTION),
    ).rejects.toThrow(ForbiddenException);
  });

  it('auto-expires past-due feature restriction and restores permission', async () => {
    const expired = {
      id: 'r-exp',
      userId: 'u1',
      type: RestrictionType.COMMENT_RESTRICTION,
      status: RestrictionStatus.ACTIVE,
      startsAt: new Date(Date.now() - 86_400_000),
      expiresAt: new Date(Date.now() - 1000),
    };
    prisma.userRestriction.findFirst.mockResolvedValue(expired);
    prisma.userRestriction.findUnique.mockResolvedValue(expired);
    tx.userRestriction.findMany.mockResolvedValue([expired]);

    await expect(
      service.assertNoFeatureRestriction('u1', RestrictionType.COMMENT_RESTRICTION),
    ).resolves.toBeUndefined();

    expect(tx.userRestriction.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: RestrictionStatus.EXPIRED }),
      }),
    );
    expect(tx.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: UserStatus.ACTIVE }),
      }),
    );
  });

  it('keeps User.status ACTIVE when applying feature-level restrictions', async () => {
    await service.apply(tx, {
      userId: 'u1',
      type: RestrictionType.MESSAGE_RESTRICTION,
      reason: 'Messaging abuse',
      imposedById: 'admin-1',
      expiresAt: new Date(Date.now() + 86_400_000),
    });

    expect(tx.user.update).not.toHaveBeenCalled();
  });
});
