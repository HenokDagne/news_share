import { ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Permission, RestrictionType, Role } from '@prisma/client';
import { PermissionsGuard } from '../permissions/permissions.guard';
import { PostsService } from '../posts/posts.service';
import { FollowsService } from '../follows/follows.service';
import { MessagesService } from '../messages/messages.service';

describe('Enforcement & Reviewer Authorization Integration', () => {
  it('PermissionsGuard blocks MODERATOR from modifying enforcement policy (ENFORCEMENT_POLICY_MANAGE)', () => {
    const reflector = {
      getAllAndOverride: jest.fn().mockReturnValue(['ENFORCEMENT_POLICY_MANAGE' as Permission]),
    } as unknown as Reflector;
    const guard = new PermissionsGuard(reflector);

    const ctx: any = {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => ({
          user: {
            id: 'mod-1',
            role: Role.MODERATOR,
            permissions: ['REPORTS_VIEW', 'REPORTS_MODERATE', 'USERS_MANAGE'],
          },
        }),
      }),
    };

    expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
  });

  it('PermissionsGuard allows ADMIN with ENFORCEMENT_POLICY_MANAGE', () => {
    const reflector = {
      getAllAndOverride: jest.fn().mockReturnValue(['ENFORCEMENT_POLICY_MANAGE' as Permission]),
    } as unknown as Reflector;
    const guard = new PermissionsGuard(reflector);

    const ctx: any = {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => ({
          user: {
            id: 'admin-1',
            role: Role.ADMIN,
            permissions: ['ENFORCEMENT_POLICY_MANAGE'],
          },
        }),
      }),
    };

    expect(guard.canActivate(ctx)).toBe(true);
  });

  it('PostsService, FollowsService, and MessagesService enforce backend feature restrictions', async () => {
    const restrictions = {
      assertNoFeatureRestriction: jest
        .fn()
        .mockRejectedValue(new ForbiddenException('Restricted')),
    } as any;

    const postsService = new PostsService({} as any, {} as any, restrictions, {} as any, {} as any);
    const followsService = new FollowsService({} as any, restrictions, {} as any);
    const messagesService = new MessagesService({} as any, {} as any, restrictions, {} as any, {} as any);

    await expect(postsService.create('u1', { title: 'Test' })).rejects.toThrow(ForbiddenException);
    expect(restrictions.assertNoFeatureRestriction).toHaveBeenCalledWith('u1', RestrictionType.POST_RESTRICTION);

    await expect(postsService.addComment('u1', 'post-1', { content: 'Hi' })).rejects.toThrow(ForbiddenException);
    expect(restrictions.assertNoFeatureRestriction).toHaveBeenCalledWith('u1', RestrictionType.COMMENT_RESTRICTION);

    await expect(followsService.follow('u1', 'u2')).rejects.toThrow(ForbiddenException);
    expect(restrictions.assertNoFeatureRestriction).toHaveBeenCalledWith('u1', RestrictionType.INTERACTION_RESTRICTION);

    await expect(messagesService.assertCanMessage('u1', 'u2')).rejects.toThrow(ForbiddenException);
    expect(restrictions.assertNoFeatureRestriction).toHaveBeenCalledWith('u1', RestrictionType.MESSAGE_RESTRICTION);
  });
});
