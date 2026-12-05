import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { NotificationsService } from '../notifications.service';
import {
  EVENTS,
  PostCreatedEvent,
  UserBlockedEvent,
  UserFollowedEvent,
  UserUnfollowedEvent,
  UserWarnedEvent,
} from '../../common/events/events';

@Injectable()
export class NotificationListener {
  private readonly logger = new Logger(NotificationListener.name);

  constructor(private readonly notifications: NotificationsService) {}

  @OnEvent(EVENTS.USER_FOLLOWED, { async: true })
  async onUserFollowed(e: UserFollowedEvent) {
    try {
      await this.notifications.notifyUserFollowed(e.followerId, e.followingId);
    } catch (err) {
      this.logger.error(`follow notification failed: ${(err as Error).message}`);
    }
  }

  @OnEvent(EVENTS.USER_UNFOLLOWED, { async: true })
  async onUserUnfollowed(e: UserUnfollowedEvent) {
    try {
      await this.notifications.handleUserUnfollowed(e.followerId, e.followingId);
    } catch (err) {
      this.logger.error(`unfollow handling failed: ${(err as Error).message}`);
    }
  }

  @OnEvent(EVENTS.USER_BLOCKED, { async: true })
  async onUserBlocked(e: UserBlockedEvent) {
    try {
      await this.notifications.handleUserBlocked(e.blockerId, e.blockedId);
    } catch (err) {
      this.logger.error(`block handling failed: ${(err as Error).message}`);
    }
  }

  @OnEvent(EVENTS.POST_CREATED, { async: true })
  async onPostCreated(e: PostCreatedEvent) {
    try {
      await this.notifications.notifyNewPost(e.postId, e.authorId);
    } catch (err) {
      this.logger.error(`new_post notifications failed: ${(err as Error).message}`);
    }
  }

  @OnEvent(EVENTS.USER_WARNED, { async: true })
  async onUserWarned(e: UserWarnedEvent) {
    try {
      await this.notifications.notifyAdminWarning({
        userId: e.userId,
        message: e.message,
        policyRef: e.policyRef,
      });
    } catch (err) {
      this.logger.error(`admin_warning notification failed: ${(err as Error).message}`);
    }
  }
}
