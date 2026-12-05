import { Test, TestingModule } from '@nestjs/testing';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PostStatus, UserStatus } from '@prisma/client';
import { NotificationsService } from './notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { EVENTS } from '../common/events/events';

describe('NotificationsService', () => {
  let service: NotificationsService;
  let prisma: any;
  let events: { emit: jest.Mock };

  beforeEach(async () => {
    prisma = {
      userBlock: {
        findFirst: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
      },
      profile: {
        findUnique: jest.fn(),
      },
      post: {
        findUnique: jest.fn(),
      },
      follow: {
        findMany: jest.fn(),
      },
      notification: {
        create: jest.fn(),
        createMany: jest.fn(),
        deleteMany: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        updateMany: jest.fn(),
      },
    };
    events = { emit: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        NotificationsService,
        { provide: PrismaService, useValue: prisma },
        { provide: EventEmitter2, useValue: events },
      ],
    }).compile();

    service = module.get<NotificationsService>(NotificationsService);
  });

  it('notifies followed user on follow when not blocked', async () => {
    prisma.profile.findUnique.mockResolvedValue({
      username: 'alice',
      fullName: 'Alice Doe',
    });
    const now = new Date('2026-12-05T12:00:00.000Z');
    prisma.notification.create.mockResolvedValue({
      id: 'notif-1',
      type: 'follow',
      message: 'Alice Doe (@alice) started following you',
      isRead: false,
      createdAt: now,
      postId: null,
      actor: { id: 'u1', username: 'alice', fullName: 'Alice Doe', avatarUrl: null },
    });

    await service.notifyUserFollowed('u1', 'u2');

    expect(prisma.notification.deleteMany).toHaveBeenCalledWith({
      where: { userId: 'u2', actorId: 'u1', type: 'follow' },
    });
    expect(prisma.notification.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: 'u2',
          actorId: 'u1',
          type: 'follow',
        }),
      }),
    );
    expect(events.emit).toHaveBeenCalledWith(
      EVENTS.NOTIFICATION_CREATED,
      expect.objectContaining({ userId: 'u2' }),
    );
  });

  it('does not notify on follow when a block exists', async () => {
    prisma.userBlock.findFirst.mockResolvedValue({ blockerId: 'u2' });

    await service.notifyUserFollowed('u1', 'u2');

    expect(prisma.notification.create).not.toHaveBeenCalled();
  });

  it('handles unfollow without generating notifications and removes stale follow notification', async () => {
    await service.handleUserUnfollowed('u1', 'u2');

    expect(prisma.notification.create).not.toHaveBeenCalled();
    expect(prisma.notification.createMany).not.toHaveBeenCalled();
    expect(prisma.notification.deleteMany).toHaveBeenCalledWith({
      where: { userId: 'u2', actorId: 'u1', type: 'follow' },
    });
  });

  it('handles block without notifying the blocked user and purges cross-notifications', async () => {
    await service.handleUserBlocked('u1', 'u2');

    expect(prisma.notification.create).not.toHaveBeenCalled();
    expect(prisma.notification.deleteMany).toHaveBeenCalledWith({
      where: {
        OR: [
          { userId: 'u1', actorId: 'u2' },
          { userId: 'u2', actorId: 'u1' },
        ],
      },
    });
  });

  it('notifies only active, non-blocked followers on new post', async () => {
    prisma.post.findUnique.mockResolvedValue({ id: 'post-1', status: PostStatus.ACTIVE });
    prisma.profile.findUnique.mockResolvedValue({ username: 'bob', fullName: 'Bob' });
    prisma.follow.findMany.mockResolvedValue([
      { followerId: 'u-active', follower: { user: { status: UserStatus.ACTIVE } } },
      { followerId: 'u-blocked', follower: { user: { status: UserStatus.ACTIVE } } },
      { followerId: 'u-suspended', follower: { user: { status: UserStatus.SUSPENDED } } },
    ]);
    prisma.userBlock.findMany.mockResolvedValue([
      { blockerId: 'bob-id', blockedId: 'u-blocked' },
    ]);

    await service.notifyNewPost('post-1', 'bob-id');

    expect(prisma.notification.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          userId: 'u-active',
          actorId: 'bob-id',
          type: 'new_post',
          postId: 'post-1',
        }),
      ],
    });
  });

  it('creates admin_warning notification via notifyAdminWarningInTx', async () => {
    const now = new Date('2026-12-05T12:00:00.000Z');
    const tx = {
      notification: {
        create: jest.fn().mockResolvedValue({
          id: 'notif-w1',
          type: 'admin_warning',
          message: 'Account warning (HARASS-2): Respect community guidelines',
          isRead: false,
          createdAt: now,
          postId: null,
          actor: null,
        }),
      },
    } as any;

    const dto = await service.notifyAdminWarningInTx(tx, {
      userId: 'u-target',
      message: 'Respect community guidelines',
      policyRef: 'HARASS-2',
    });

    expect(tx.notification.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: 'u-target',
          actorId: null,
          type: 'admin_warning',
        }),
      }),
    );
    expect(dto.type).toBe('admin_warning');
    expect(dto.actor).toBeNull();
  });

  it('notifies post author on like when not self or blocked', async () => {
    prisma.profile.findUnique.mockResolvedValue({
      username: 'alice',
      fullName: 'Alice Doe',
    });
    prisma.notification.create.mockResolvedValue({
      id: 'notif-like-1',
      type: 'like',
      message: 'Alice Doe (@alice) liked your post',
      isRead: false,
      createdAt: new Date(),
      postId: 'post-1',
      actor: { id: 'u1', username: 'alice', fullName: 'Alice Doe', avatarUrl: null },
    });

    await service.notifyPostLiked('u1', 'u2', 'post-1');

    expect(prisma.notification.deleteMany).toHaveBeenCalledWith({
      where: { userId: 'u2', actorId: 'u1', postId: 'post-1', type: 'like' },
    });
    expect(prisma.notification.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: 'u2',
          actorId: 'u1',
          postId: 'post-1',
          type: 'like',
        }),
      }),
    );
  });

  it('notifies post author on comment and @mentioned users', async () => {
    prisma.profile.findUnique.mockResolvedValue({
      username: 'alice',
      fullName: 'Alice Doe',
    });
    prisma.profile.findMany = jest.fn().mockResolvedValue([{ id: 'u-mentioned' }]);
    prisma.notification.create
      .mockResolvedValueOnce({
        id: 'notif-c1',
        type: 'comment',
        message: 'Alice Doe (@alice) commented: Great update @bob!',
        isRead: false,
        createdAt: new Date(),
        postId: 'post-1',
        actor: { id: 'u1', username: 'alice', fullName: 'Alice Doe', avatarUrl: null },
      })
      .mockResolvedValueOnce({
        id: 'notif-m1',
        type: 'mention',
        message: 'Alice Doe (@alice) mentioned you in a comment: Great update @bob!',
        isRead: false,
        createdAt: new Date(),
        postId: 'post-1',
        actor: { id: 'u1', username: 'alice', fullName: 'Alice Doe', avatarUrl: null },
      });

    await service.notifyPostCommented('u1', 'u-author', 'post-1', 'Great update @bob!');

    expect(prisma.notification.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: 'u-author',
          type: 'comment',
          postId: 'post-1',
        }),
      }),
    );
    expect(prisma.notification.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: 'u-mentioned',
          type: 'mention',
          postId: 'post-1',
        }),
      }),
    );
  });
});
