import { Test, TestingModule } from '@nestjs/testing';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { CaseStatus, RestrictionType, Role } from '@prisma/client';
import { ReportCasesService } from './report-cases.service';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../audit/audit.service';
import { RestrictionService } from '../../enforcement/restriction.service';
import { ViolationStrikeService } from '../../enforcement/violation-strike.service';
import { SessionService } from '../../auth/session.service';
import { NotificationsService } from '../../notifications/notifications.service';
import { DecisionOutcome, ModerationDecisionActionType } from './dto/case-decision.dto';

describe('ReportCasesService', () => {
  let service: ReportCasesService;
  let prisma: any;
  let restrictions: { apply: jest.Mock };
  let violationStrikes: { confirmViolationInTx: jest.Mock };
  let sessions: { revokeAllForUser: jest.Mock };
  let notifications: {
    notifyAdminWarningInTx: jest.Mock;
    createInTx: jest.Mock;
    emitCreated: jest.Mock;
  };
  let audit: { logInTx: jest.Mock; log: jest.Mock };
  let events: { emit: jest.Mock };

  const actor = {
    id: 'admin-1',
    role: Role.ADMIN,
    permissions: ['REPORTS_VIEW', 'REPORTS_MODERATE', 'USERS_MANAGE', 'POSTS_REMOVE', 'USERS_BAN'] as any,
  };

  beforeEach(async () => {
    const txMock = {
      reportCase: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      post: { update: jest.fn() },
      userWarning: { create: jest.fn().mockResolvedValue({ id: 'warn-1' }) },
      moderationAction: { create: jest.fn() },
      userActivity: { create: jest.fn() },
    };

    prisma = {
      reportCase: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'case-1',
          targetKey: 'USER:user-1',
          targetType: 'USER',
          targetPostId: null,
          targetUserId: 'user-1',
          status: CaseStatus.PENDING,
          targetUser: { id: 'user-1', role: Role.USER },
          reports: [{ reporterId: 'rep-1' }],
        }),
      },
      $transaction: jest.fn((cb: any) => cb(txMock)),
      __tx: txMock,
    };

    restrictions = {
      apply: jest.fn().mockResolvedValue({ id: 'rest-1' }),
    };
    violationStrikes = {
      confirmViolationInTx: jest.fn().mockResolvedValue({
        violation: { id: 'v1' },
        strike: null,
        warning: { id: 'w1' },
        restrictions: [],
        resolvedAction: 'WARNING',
        shouldRevokeSessions: false,
        revokeReason: '',
      }),
    };
    sessions = {
      revokeAllForUser: jest.fn().mockResolvedValue(undefined),
    };
    notifications = {
      notifyAdminWarningInTx: jest.fn().mockResolvedValue({
        id: 'notif-warn-1',
        type: 'admin_warning',
        message: 'Account warning: Formal warning',
        isRead: false,
        createdAt: new Date().toISOString(),
        postId: null,
        actor: null,
      }),
      createInTx: jest.fn().mockResolvedValue({
        id: 'notif-1',
        type: 'report_update',
        message: 'Update',
        isRead: false,
        createdAt: new Date().toISOString(),
        postId: null,
        actor: null,
      }),
      emitCreated: jest.fn(),
    };
    audit = {
      logInTx: jest.fn().mockResolvedValue(undefined),
      log: jest.fn().mockResolvedValue(undefined),
    };
    events = { emit: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ReportCasesService,
        { provide: PrismaService, useValue: prisma },
        { provide: AuditService, useValue: audit },
        { provide: RestrictionService, useValue: restrictions },
        { provide: ViolationStrikeService, useValue: violationStrikes },
        { provide: SessionService, useValue: sessions },
        { provide: NotificationsService, useValue: notifications },
        { provide: EventEmitter2, useValue: events },
      ],
    }).compile();

    service = module.get<ReportCasesService>(ReportCasesService);
  });

  it('issues a warning to a reported user and triggers NotificationsService', async () => {
    const res = await service.makeDecision(actor, 'case-1', {
      outcome: DecisionOutcome.ACTION,
      note: 'User engaged in repeated harassment.',
      policyRef: 'HARASSMENT-POLICY-2',
      actions: [
        {
          type: ModerationDecisionActionType.WARN_USER,
          message: 'Please follow community guidelines.',
        },
      ],
    });

    expect(res.status).toBe(CaseStatus.ACTION_TAKEN);
    expect(prisma.__tx.userWarning.create).toHaveBeenCalled();
    expect(notifications.notifyAdminWarningInTx).toHaveBeenCalledWith(
      prisma.__tx,
      expect.objectContaining({
        userId: 'user-1',
        message: 'Please follow community guidelines.',
        policyRef: 'HARASSMENT-POLICY-2',
      }),
    );
    expect(notifications.emitCreated).toHaveBeenCalledWith(
      'user-1',
      expect.objectContaining({ type: 'admin_warning' }),
    );
  });

  it('deactivates a reported user account, revokes sessions, and sends notification', async () => {
    const res = await service.makeDecision(actor, 'case-1', {
      outcome: DecisionOutcome.ACTION,
      note: 'Account placed on administrative hold pending review.',
      policyRef: 'COMMUNITY-STANDARDS-V1',
      actions: [
        {
          type: ModerationDecisionActionType.DEACTIVATE_USER,
          publicReason: 'Account placed on hold.',
        },
      ],
    });

    expect(res.status).toBe(CaseStatus.ACTION_TAKEN);
    expect(restrictions.apply).toHaveBeenCalledWith(
      prisma.__tx,
      expect.objectContaining({
        userId: 'user-1',
        type: RestrictionType.DEACTIVATION,
      }),
    );
    expect(sessions.revokeAllForUser).toHaveBeenCalledWith('user-1', 'ACCOUNT_DEACTIVATED');
    expect(notifications.createInTx).toHaveBeenCalledWith(
      prisma.__tx,
      expect.objectContaining({
        userId: 'user-1',
        type: 'account_deactivated',
      }),
    );
  });

  it('prevents duplicate moderation actions on an already-reviewed post case', async () => {
    prisma.reportCase.findUnique.mockResolvedValue({
      id: 'case-post-1',
      targetKey: 'POST:post-1',
      targetType: 'POST',
      targetPostId: 'post-1',
      targetUserId: 'user-1',
      status: CaseStatus.PENDING,
      targetUser: { id: 'user-1', role: Role.USER },
      reports: [{ reporterId: 'rep-1' }],
    });
    prisma.__tx.reportCase.findFirst = jest.fn().mockResolvedValue({
      id: 'case-post-prev',
      status: CaseStatus.ACTION_TAKEN,
    });

    await expect(
      service.makeDecision(actor, 'case-post-1', {
        outcome: DecisionOutcome.ACTION,
        note: 'Trying duplicate moderation action on post.',
        actions: [{ type: ModerationDecisionActionType.WARN_USER, message: 'Warn' }],
      }),
    ).rejects.toThrow('This post has already been reviewed');
  });
});
