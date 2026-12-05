import { ConflictException, ForbiddenException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  RestrictionType,
  Role,
  StrikeStatus,
  UserStatus,
  ViolationSeverity,
  ViolationStatus,
} from '@prisma/client';
import { ViolationStrikeService } from './violation-strike.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { RestrictionService } from './restriction.service';
import { EnforcementPolicyService } from './enforcement-policy.service';
import { NotificationsService } from '../notifications/notifications.service';
import { EnforcementActionOverride } from './dto/enforcement.dto';

describe('ViolationStrikeService', () => {
  let service: ViolationStrikeService;
  let prisma: any;
  let tx: any;
  let restrictions: { apply: jest.Mock; getActiveRestrictionsForUser: jest.Mock };
  let policyService: { getActivePolicy: jest.Mock };
  let notifications: {
    notifyAdminWarningInTx: jest.Mock;
    createInTx: jest.Mock;
    emitCreated: jest.Mock;
  };
  let audit: { logInTx: jest.Mock };
  let events: { emit: jest.Mock };

  const adminActor = {
    id: 'admin-1',
    role: Role.ADMIN,
    permissions: ['REPORTS_MODERATE', 'USERS_MANAGE', 'USERS_BAN'] as any,
  };

  const moderatorActor = {
    id: 'mod-1',
    role: Role.MODERATOR,
    permissions: ['REPORTS_MODERATE', 'USERS_MANAGE'] as any,
  };

  const defaultPolicy = {
    id: 'pol-1',
    strikeExpirationDays: 90,
    warningThreshold: 1,
    featureRestrictionThreshold: 2,
    suspensionThreshold: 3,
    permanentBanThreshold: 5,
    defaultRestrictionDays: 3,
    defaultSuspensionDays: 7,
    defaultRestrictionTypes: [RestrictionType.POST_RESTRICTION, RestrictionType.COMMENT_RESTRICTION],
    severityRules: {
      LOW: { strikeWeight: 1, firstViolationWarningOnly: true, skipWarning: false, immediateAction: null },
      MEDIUM: { strikeWeight: 1, firstViolationWarningOnly: true, skipWarning: false, immediateAction: null },
      HIGH: { strikeWeight: 2, firstViolationWarningOnly: false, skipWarning: true, immediateAction: 'FEATURE_RESTRICTION' },
      CRITICAL: { strikeWeight: 5, firstViolationWarningOnly: false, skipWarning: true, immediateAction: 'PERMANENT_BAN' },
    },
    permanentBanConditions: { criticalSeverityAutoBan: true, maxActiveStrikes: 5 },
    allowAppealResubmission: false,
  };

  beforeEach(async () => {
    tx = {
      $executeRaw: jest.fn().mockResolvedValue(1),
      user: {
        findUnique: jest.fn().mockResolvedValue({ id: 'u1', role: Role.USER, status: UserStatus.ACTIVE }),
        update: jest.fn().mockResolvedValue({ id: 'u1', status: UserStatus.ACTIVE }),
      },
      violation: {
        findUnique: jest.fn().mockResolvedValue(null),
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn().mockImplementation(({ data }) => ({ id: 'viol-1', ...data })),
      },
      userStrike: {
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn().mockImplementation(({ data }) => ({ id: 'strike-1', ...data })),
      },
      userWarning: {
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn().mockImplementation(({ data }) => ({ id: 'warn-1', ...data })),
      },
      userRestriction: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn().mockResolvedValue(null),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      moderationAction: { create: jest.fn() },
      userActivity: { create: jest.fn() },
    };

    prisma = {
      $transaction: jest.fn((cb: any) => cb(tx)),
      session: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      userStrike: { updateMany: jest.fn().mockResolvedValue({ count: 0 }), findMany: jest.fn().mockResolvedValue([]) },
      user: { findUnique: jest.fn().mockResolvedValue({ id: 'u1', status: UserStatus.ACTIVE }) },
      userWarning: { findMany: jest.fn().mockResolvedValue([]) },
      violation: { findMany: jest.fn().mockResolvedValue([]) },
      moderationAppeal: { findMany: jest.fn().mockResolvedValue([]) },
    };

    restrictions = {
      apply: jest.fn().mockImplementation((_tx, p) => ({ id: `rest-${p.type}`, ...p })),
      getActiveRestrictionsForUser: jest.fn().mockResolvedValue([]),
    };
    policyService = {
      getActivePolicy: jest.fn().mockResolvedValue(defaultPolicy),
    };
    notifications = {
      notifyAdminWarningInTx: jest.fn().mockResolvedValue({
        id: 'notif-w',
        type: 'admin_warning',
        message: 'Account warning',
        isRead: false,
        createdAt: new Date().toISOString(),
        postId: null,
        actor: null,
      }),
      createInTx: jest.fn().mockImplementation((_tx, input) => ({
        id: `notif-${input.type}`,
        type: input.type,
        message: input.message,
        isRead: false,
        createdAt: new Date().toISOString(),
        postId: input.postId || null,
        actor: null,
      })),
      emitCreated: jest.fn(),
    };
    audit = { logInTx: jest.fn().mockResolvedValue(undefined) };
    events = { emit: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ViolationStrikeService,
        { provide: PrismaService, useValue: prisma },
        { provide: AuditService, useValue: audit },
        { provide: RestrictionService, useValue: restrictions },
        { provide: EnforcementPolicyService, useValue: policyService },
        { provide: NotificationsService, useValue: notifications },
        { provide: EventEmitter2, useValue: events },
      ],
    }).compile();

    service = module.get<ViolationStrikeService>(ViolationStrikeService);
  });

  it('issues a warning without strike on first eligible LOW/MEDIUM violation and omits internalNotes from notifications', async () => {
    const res = await service.confirmViolation(adminActor, {
      userId: 'u1',
      category: 'SPAM',
      severity: ViolationSeverity.LOW,
      reason: 'Repetitive spam posting',
      internalNotes: 'SECRET_REVIEWER_NOTE',
      policyRef: 'SPAM-1',
    });

    expect(res.actionTaken).toBe(EnforcementActionOverride.WARNING);
    expect(res.warning).toBeDefined();
    expect(res.strike).toBeNull();
    expect(tx.userStrike.create).not.toHaveBeenCalled();
    expect(notifications.notifyAdminWarningInTx).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ userId: 'u1', message: 'Repetitive spam posting' }),
    );
    expect(JSON.stringify(notifications.emitCreated.mock.calls)).not.toContain('SECRET_REVIEWER_NOTE');
  });

  it('accumulates a strike with 90-day expiration on repeated violation', async () => {
    tx.violation.count.mockResolvedValue(1);
    tx.userWarning.count.mockResolvedValue(1);

    const res = await service.confirmViolation(adminActor, {
      userId: 'u1',
      category: 'HARASSMENT',
      severity: ViolationSeverity.MEDIUM,
      reason: 'Second harassment incident',
    });

    expect(res.actionTaken).toBe(EnforcementActionOverride.STRIKE);
    expect(tx.userStrike.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: 'u1',
          category: 'HARASSMENT',
          weight: 1,
          status: StrikeStatus.ACTIVE,
        }),
      }),
    );
    const createdStrikeData = tx.userStrike.create.mock.calls[0][0].data;
    const diffDays = Math.round(
      (createdStrikeData.expiresAt.getTime() - createdStrikeData.issuedAt.getTime()) / 86_400_000,
    );
    expect(diffDays).toBe(90);
    expect(notifications.createInTx).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ type: 'strike_issued' }),
    );
  });

  it('escalates to feature restrictions at featureRestrictionThreshold', async () => {
    tx.violation.count.mockResolvedValue(1);
    tx.userStrike.findMany.mockResolvedValue([{ id: 's1', weight: 1 }]);

    const res = await service.confirmViolation(adminActor, {
      userId: 'u1',
      category: 'HARASSMENT',
      severity: ViolationSeverity.MEDIUM,
      reason: 'Continued harassment',
    });

    expect(res.actionTaken).toBe(EnforcementActionOverride.FEATURE_RESTRICTION);
    expect(restrictions.apply).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ type: RestrictionType.POST_RESTRICTION }),
    );
    expect(restrictions.apply).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ type: RestrictionType.COMMENT_RESTRICTION }),
    );
  });

  it('escalates to temporary suspension at suspensionThreshold and revokes sessions', async () => {
    tx.violation.count.mockResolvedValue(2);
    tx.userStrike.findMany.mockResolvedValue([
      { id: 's1', weight: 1 },
      { id: 's2', weight: 1 },
    ]);

    const res = await service.confirmViolation(adminActor, {
      userId: 'u1',
      category: 'MISINFORMATION',
      severity: ViolationSeverity.MEDIUM,
      reason: 'Third strike triggers suspension',
    });

    expect(res.actionTaken).toBe(EnforcementActionOverride.SUSPENSION);
    expect(restrictions.apply).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ type: RestrictionType.SUSPENSION }),
    );
    expect(prisma.session.updateMany).toHaveBeenCalled();
    expect(events.emit).toHaveBeenCalled();
  });

  it('triggers permanent ban on CRITICAL severity violation when authorized', async () => {
    const res = await service.confirmViolation(adminActor, {
      userId: 'u1',
      category: 'VIOLENCE',
      severity: ViolationSeverity.CRITICAL,
      reason: 'Credible threat of violence',
    });

    expect(res.actionTaken).toBe(EnforcementActionOverride.PERMANENT_BAN);
    expect(restrictions.apply).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ type: RestrictionType.BAN, expiresAt: null }),
    );
    expect(prisma.session.updateMany).toHaveBeenCalled();
  });

  it('prevents unauthorized moderator without USERS_BAN from applying permanent ban', async () => {
    await expect(
      service.confirmViolation(moderatorActor, {
        userId: 'u1',
        category: 'VIOLENCE',
        severity: ViolationSeverity.CRITICAL,
        reason: 'Critical violation',
      }),
    ).rejects.toThrow(ForbiddenException);

    expect(tx.violation.create).not.toHaveBeenCalled();
  });

  it('prevents duplicate strikes/violations for the same report/case under concurrent execution', async () => {
    // Serialize $transaction calls to mirror PostgreSQL pg_advisory_xact_lock behavior
    let lockChain = Promise.resolve();
    prisma.$transaction.mockImplementation((cb: any) => {
      const next = lockChain.then(() => cb(tx));
      lockChain = next.catch(() => undefined);
      return next;
    });

    let created = false;
    tx.violation.findUnique.mockImplementation(async () => {
      if (created) {
        return { id: 'viol-1', status: ViolationStatus.CONFIRMED };
      }
      return null;
    });
    tx.violation.create.mockImplementation(async ({ data }: any) => {
      created = true;
      return { id: 'viol-1', ...data };
    });

    const results = await Promise.allSettled([
      service.confirmViolation(adminActor, {
        userId: 'u1',
        reportCaseId: 'case-99',
        category: 'SPAM',
        severity: ViolationSeverity.LOW,
        reason: 'Spam report',
      }),
      service.confirmViolation(adminActor, {
        userId: 'u1',
        reportCaseId: 'case-99',
        category: 'SPAM',
        severity: ViolationSeverity.LOW,
        reason: 'Spam report',
      }),
    ]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toBeInstanceOf(ConflictException);
  });

  it('lazily expires strikes and excludes internalNotes in getUserEnforcementSummary(false)', async () => {
    prisma.violation.findMany.mockResolvedValue([
      {
        id: 'v1',
        category: 'SPAM',
        severity: ViolationSeverity.LOW,
        status: ViolationStatus.CONFIRMED,
        title: 'Spam',
        reason: 'User-facing reason',
        actionTaken: 'WARNING',
        confirmedAt: new Date(),
      },
    ]);

    const summary = await service.getUserEnforcementSummary('u1', false);

    expect(prisma.userStrike.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          userId: 'u1',
          status: StrikeStatus.ACTIVE,
        }),
        data: { status: StrikeStatus.EXPIRED },
      }),
    );
    expect(summary.violations[0]).not.toHaveProperty('internalNotes');
    expect(prisma.violation.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        select: expect.not.objectContaining({ internalNotes: true }),
      }),
    );
  });

  it('blocks duplicate confirmed violations and warnings on the same post', async () => {
    tx.violation.findFirst = jest.fn().mockResolvedValue({
      id: 'existing-v',
      category: 'HARASSMENT',
    });

    await expect(
      service.confirmViolation(adminActor, {
        userId: 'u1',
        postId: 'post-123',
        category: 'HARASSMENT',
        severity: ViolationSeverity.MEDIUM,
        reason: 'Duplicate violation attempt',
      }),
    ).rejects.toThrow(ConflictException);
  });
});
