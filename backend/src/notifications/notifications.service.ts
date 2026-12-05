import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PostStatus, Prisma, UserStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ListNotificationsDto } from './dto/list-notifications.dto';
import { NotificationResponseDto } from './dto/notification-response.dto';
import { toAuthor } from '../users/users.mapper';
import { cursorArgs, toPage } from '../common/utils/pagination.util';
import { EVENTS, NotificationCreatedEvent } from '../common/events/events';

const AUTHOR_SELECT = {
  id: true,
  username: true,
  fullName: true,
  avatarUrl: true,
};

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface CreateNotificationInput {
  userId: string;
  type: string;
  message?: string | null;
  actorId?: string | null;
  postId?: string | null;
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventEmitter2,
  ) {}

  private validateUuid(id: string) {
    if (!UUID_REGEX.test(id)) {
      throw new BadRequestException('Invalid UUID');
    }
  }

  private toResponse(item: any): NotificationResponseDto {
    return {
      id: item.id,
      type: item.type,
      message: item.message ?? null,
      isRead: item.isRead,
      createdAt: item.createdAt.toISOString(),
      postId: item.postId ?? null,
      actor: item.actor ? toAuthor(item.actor) : null,
    };
  }

  /**
   * Returns all user IDs that have a block relationship (in either direction) with userId.
   */
  async getBlockedPeerIds(userId: string): Promise<string[]> {
    const blocks = await this.prisma.userBlock.findMany({
      where: {
        OR: [{ blockerId: userId }, { blockedId: userId }],
      },
      select: { blockerId: true, blockedId: true },
    });
    const set = new Set<string>();
    for (const b of blocks) {
      if (b.blockerId === userId) set.add(b.blockedId);
      if (b.blockedId === userId) set.add(b.blockerId);
    }
    return Array.from(set);
  }

  async isBlockedBetween(userA: string, userB: string): Promise<boolean> {
    const block = await this.prisma.userBlock.findFirst({
      where: {
        OR: [
          { blockerId: userA, blockedId: userB },
          { blockerId: userB, blockedId: userA },
        ],
      },
      select: { blockerId: true },
    });
    return Boolean(block);
  }

  private formatActorDisplay(
    profile: { username: string; fullName: string | null } | null,
    fallback = 'Someone',
  ): string {
    if (!profile) return fallback;
    return profile.fullName
      ? `${profile.fullName} (@${profile.username})`
      : `@${profile.username}`;
  }

  emitCreated(userId: string, notification: NotificationResponseDto) {
    this.events.emit(
      EVENTS.NOTIFICATION_CREATED,
      new NotificationCreatedEvent(userId, notification),
    );
  }

  /**
   * Central helper to create a notification inside an existing Prisma transaction.
   * Callers should invoke emitCreated(...) after the transaction commits.
   */
  async createInTx(
    tx: Prisma.TransactionClient,
    input: CreateNotificationInput,
  ): Promise<NotificationResponseDto> {
    const created = await tx.notification.create({
      data: {
        userId: input.userId,
        actorId: input.actorId ?? null,
        type: input.type,
        postId: input.postId ?? null,
        message: input.message ?? null,
      },
      include: {
        actor: { select: AUTHOR_SELECT },
      },
    });
    return this.toResponse(created);
  }

  /**
   * Central helper to create and broadcast a notification outside a transaction.
   */
  async createAndDispatch(input: CreateNotificationInput): Promise<NotificationResponseDto | null> {
    if (input.actorId && input.actorId === input.userId) {
      return null;
    }
    if (input.actorId && (await this.isBlockedBetween(input.userId, input.actorId))) {
      return null;
    }

    const created = await this.prisma.notification.create({
      data: {
        userId: input.userId,
        actorId: input.actorId ?? null,
        type: input.type,
        postId: input.postId ?? null,
        message: input.message ?? null,
      },
      include: {
        actor: { select: AUTHOR_SELECT },
      },
    });

    const dto = this.toResponse(created);
    this.emitCreated(input.userId, dto);
    return dto;
  }

  /**
   * TikTok-style follow notification. Deduplicates prior follow notifications
   * from the same actor and respects block rules.
   */
  async notifyUserFollowed(followerId: string, followingId: string) {
    if (followerId === followingId) return;
    if (await this.isBlockedBetween(followerId, followingId)) {
      return;
    }

    const followerProfile = await this.prisma.profile.findUnique({
      where: { id: followerId },
      select: { username: true, fullName: true },
    });
    const actorDisplay = this.formatActorDisplay(followerProfile, 'Someone');

    await this.prisma.notification.deleteMany({
      where: {
        userId: followingId,
        actorId: followerId,
        type: 'follow',
      },
    });

    await this.createAndDispatch({
      userId: followingId,
      actorId: followerId,
      type: 'follow',
      message: `${actorDisplay} started following you`,
    });
  }

  /**
   * Unfollow must not generate a notification, and cleans up stale follow
   * notifications from that actor so phantom alerts do not remain.
   */
  async handleUserUnfollowed(followerId: string, followingId: string) {
    await this.prisma.notification.deleteMany({
      where: {
        userId: followingId,
        actorId: followerId,
        type: 'follow',
      },
    });
  }

  /**
   * Block must not notify the blocked user, and purges cross-user notifications
   * in both directions to respect privacy and notification rules.
   */
  async handleUserBlocked(blockerId: string, blockedId: string) {
    await this.prisma.notification.deleteMany({
      where: {
        OR: [
          { userId: blockerId, actorId: blockedId },
          { userId: blockedId, actorId: blockerId },
        ],
      },
    });
  }

  /**
   * Notifies active, non-blocked followers when a followed user publishes a post.
   */
  async notifyNewPost(postId: string, authorId: string) {
    const post = await this.prisma.post.findUnique({
      where: { id: postId },
      select: { id: true, status: true },
    });
    if (!post || post.status !== PostStatus.ACTIVE) {
      return;
    }

    const [authorProfile, followers, blockedIds] = await Promise.all([
      this.prisma.profile.findUnique({
        where: { id: authorId },
        select: { username: true, fullName: true },
      }),
      this.prisma.follow.findMany({
        where: { followingId: authorId },
        select: {
          followerId: true,
          follower: {
            select: {
              user: { select: { status: true } },
            },
          },
        },
      }),
      this.getBlockedPeerIds(authorId),
    ]);

    const blockedSet = new Set(blockedIds);
    const eligibleFollowers = followers.filter(
      (f) =>
        f.followerId !== authorId &&
        !blockedSet.has(f.followerId) &&
        f.follower?.user?.status === UserStatus.ACTIVE,
    );

    if (!eligibleFollowers.length) return;

    const authorDisplay = this.formatActorDisplay(authorProfile, 'Someone you follow');
    const message = `${authorDisplay} published a new post`;

    await this.prisma.notification.createMany({
      data: eligibleFollowers.map((f) => ({
        userId: f.followerId,
        actorId: authorId,
        type: 'new_post',
        postId,
        message,
      })),
    });

    for (const f of eligibleFollowers) {
      this.events.emit(
        EVENTS.NOTIFICATION_CREATED,
        new NotificationCreatedEvent(f.followerId, {
          type: 'new_post',
          postId,
          actorId: authorId,
          message,
          isRead: false,
          createdAt: new Date().toISOString(),
        }),
      );
    }
  }

  /**
   * Dispatches an administrative warning notification inside a transaction.
   */
  async notifyAdminWarningInTx(
    tx: Prisma.TransactionClient,
    params: {
      userId: string;
      message: string;
      policyRef?: string | null;
      postId?: string | null;
    },
  ): Promise<NotificationResponseDto> {
    const suffix = params.policyRef ? ` (${params.policyRef})` : '';
    return this.createInTx(tx, {
      userId: params.userId,
      actorId: null,
      type: 'admin_warning',
      postId: params.postId ?? null,
      message: `Account warning${suffix}: ${params.message}`,
    });
  }

  /**
   * Dispatches an administrative warning notification outside a transaction.
   */
  async notifyAdminWarning(params: {
    userId: string;
    message: string;
    policyRef?: string | null;
    postId?: string | null;
  }) {
    const suffix = params.policyRef ? ` (${params.policyRef})` : '';
    return this.createAndDispatch({
      userId: params.userId,
      actorId: null,
      type: 'admin_warning',
      postId: params.postId ?? null,
      message: `Account warning${suffix}: ${params.message}`,
    });
  }

  /**
   * Notifies a post author when another user likes their post (deduplicated).
   */
  async notifyPostLiked(actorId: string, postAuthorId: string, postId: string) {
    if (actorId === postAuthorId) return;
    if (await this.isBlockedBetween(actorId, postAuthorId)) {
      return;
    }

    const actorProfile = await this.prisma.profile.findUnique({
      where: { id: actorId },
      select: { username: true, fullName: true },
    });
    const actorDisplay = this.formatActorDisplay(actorProfile, 'Someone');

    await this.prisma.notification.deleteMany({
      where: {
        userId: postAuthorId,
        actorId,
        postId,
        type: 'like',
      },
    });

    await this.createAndDispatch({
      userId: postAuthorId,
      actorId,
      postId,
      type: 'like',
      message: `${actorDisplay} liked your post`,
    });
  }

  /**
   * Notifies a post author when someone comments, and notifies any @mentioned users.
   */
  async notifyPostCommented(
    actorId: string,
    postAuthorId: string,
    postId: string,
    commentText: string,
  ) {
    const actorProfile = await this.prisma.profile.findUnique({
      where: { id: actorId },
      select: { username: true, fullName: true },
    });
    const actorDisplay = this.formatActorDisplay(actorProfile, 'Someone');
    const clean = commentText.trim();
    const snippet = clean.length > 60 ? `${clean.slice(0, 57)}...` : clean;

    if (actorId !== postAuthorId) {
      await this.createAndDispatch({
        userId: postAuthorId,
        actorId,
        postId,
        type: 'comment',
        message: `${actorDisplay} commented: ${snippet}`,
      });
    }

    const mentionMatches = Array.from(clean.matchAll(/@([a-zA-Z0-9_.]+)/g)).map((m) =>
      m[1].toLowerCase(),
    );
    const uniqueUsernames = Array.from(new Set(mentionMatches));
    if (uniqueUsernames.length === 0) return;

    const mentionedProfiles = await this.prisma.profile.findMany({
      where: {
        username: { in: uniqueUsernames, mode: 'insensitive' },
        user: { status: UserStatus.ACTIVE },
      },
      select: { id: true },
    });

    for (const target of mentionedProfiles) {
      if (target.id === actorId || target.id === postAuthorId) continue;
      await this.createAndDispatch({
        userId: target.id,
        actorId,
        postId,
        type: 'mention',
        message: `${actorDisplay} mentioned you in a comment: ${snippet}`,
      });
    }
  }

  async findAll(userId: string, dto: ListNotificationsDto) {
    const { unread, limit = 20, cursor } = dto;
    const blockedIds = await this.getBlockedPeerIds(userId);

    const where: any = { userId };
    if (unread) {
      where.isRead = false;
    }
    if (blockedIds.length > 0) {
      where.OR = [{ actorId: null }, { actorId: { notIn: blockedIds } }];
    }

    const rows = await this.prisma.notification.findMany({
      where,
      take: limit + 1,
      ...cursorArgs(cursor),
      orderBy: { createdAt: 'desc' },
      include: {
        actor: { select: AUTHOR_SELECT },
      },
    });

    return toPage(rows, limit, (row) => this.toResponse(row));
  }

  async unreadCount(userId: string) {
    const blockedIds = await this.getBlockedPeerIds(userId);
    const where: any = {
      userId,
      isRead: false,
    };
    if (blockedIds.length > 0) {
      where.OR = [{ actorId: null }, { actorId: { notIn: blockedIds } }];
    }

    const count = await this.prisma.notification.count({ where });
    return { count };
  }

  async markRead(userId: string, id: string) {
    this.validateUuid(id);

    const res = await this.prisma.notification.updateMany({
      where: { id, userId },
      data: { isRead: true },
    });

    if (res.count === 0) {
      throw new NotFoundException('Notification not found');
    }

    return { id, isRead: true };
  }

  async readAll(userId: string) {
    const res = await this.prisma.notification.updateMany({
      where: { userId, isRead: false },
      data: { isRead: true },
    });

    return { updated: res.count };
  }

  async remove(userId: string, id: string) {
    this.validateUuid(id);

    const res = await this.prisma.notification.deleteMany({
      where: { id, userId },
    });

    if (res.count === 0) {
      throw new NotFoundException('Notification not found');
    }
  }
}
