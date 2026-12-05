import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { MessagesService } from './messages.service';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { RestrictionService } from '../enforcement/restriction.service';
import { UserGateway } from '../admin/realtime/user.gateway';
import { EVENTS } from '../common/events/events';
import { MessageDeleteScope } from './dto/bulk-delete-messages.dto';

describe('MessagesService (Selection, Deletion & Forwarding)', () => {
  let service: MessagesService;
  let prisma: any;
  let tx: any;
  let storage: { generateSignedDownloadUrl: jest.Mock };
  let restrictions: { assertNoFeatureRestriction: jest.Mock };
  let events: { emit: jest.Mock };
  let userGateway: { isUserOnline: jest.Mock };

  beforeEach(async () => {
    tx = {
      directMessage: {
        updateMany: jest.fn().mockResolvedValue({ count: 2 }),
        update: jest.fn().mockResolvedValue({}),
        create: jest.fn(),
        findUniqueOrThrow: jest.fn(),
      },
      messageAttachment: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        create: jest.fn().mockResolvedValue({}),
      },
      messageReceipt: {
        create: jest.fn().mockResolvedValue({}),
      },
      conversation: {
        update: jest.fn().mockResolvedValue({}),
      },
      conversationParticipant: {
        upsert: jest.fn().mockResolvedValue({}),
      },
    };

    prisma = {
      conversation: {
        findUnique: jest.fn(),
      },
      user: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'u-target',
          profile: { id: 'u-target', username: 'bob', fullName: 'Bob' },
          privacyPreference: { dmPermission: 'EVERYONE' },
        }),
      },
      userBlock: {
        findFirst: jest.fn().mockResolvedValue(null),
      },
      directMessage: {
        findMany: jest.fn(),
      },
      notification: {
        create: jest.fn().mockResolvedValue({}),
      },
      $transaction: jest.fn((cb: any) => cb(tx)),
    };

    storage = {
      generateSignedDownloadUrl: jest.fn(
        (id: string) => `https://cdn.example.com/${id}`,
      ),
    };
    restrictions = {
      assertNoFeatureRestriction: jest.fn().mockResolvedValue(undefined),
    };
    events = { emit: jest.fn() };
    userGateway = { isUserOnline: jest.fn().mockReturnValue(true) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MessagesService,
        { provide: PrismaService, useValue: prisma },
        { provide: StorageService, useValue: storage },
        { provide: RestrictionService, useValue: restrictions },
        { provide: EventEmitter2, useValue: events },
        { provide: UserGateway, useValue: userGateway },
      ],
    }).compile();

    service = module.get<MessagesService>(MessagesService);
  });

  it('rejects bulkDeleteMessages for everyone if any selected message belongs to another user', async () => {
    prisma.directMessage.findMany.mockResolvedValue([
      {
        id: 'm1',
        senderId: 'u-me',
        recipientId: 'u-other',
        conversationId: 'c1',
        isDeleted: false,
        conversation: { user1Id: 'u-me', user2Id: 'u-other' },
        attachments: [],
      },
      {
        id: 'm2',
        senderId: 'u-other',
        recipientId: 'u-me',
        conversationId: 'c1',
        isDeleted: false,
        conversation: { user1Id: 'u-me', user2Id: 'u-other' },
        attachments: [],
      },
    ]);

    await expect(
      service.bulkDeleteMessages('u-me', {
        messageIds: ['m1', 'm2'],
        scope: MessageDeleteScope.EVERYONE,
      }),
    ).rejects.toThrow(ForbiddenException);
    expect(tx.directMessage.updateMany).not.toHaveBeenCalled();
  });

  it('bulk deletes own selected messages for everyone and emits realtime delete events', async () => {
    prisma.directMessage.findMany.mockResolvedValue([
      {
        id: 'm1',
        senderId: 'u-me',
        recipientId: 'u-other',
        conversationId: 'c1',
        isDeleted: false,
        conversation: { user1Id: 'u-me', user2Id: 'u-other' },
        attachments: [{ id: 'att-1' }],
      },
      {
        id: 'm2',
        senderId: 'u-me',
        recipientId: 'u-other',
        conversationId: 'c1',
        isDeleted: false,
        conversation: { user1Id: 'u-me', user2Id: 'u-other' },
        attachments: [],
      },
    ]);

    const res = await service.bulkDeleteMessages('u-me', {
      messageIds: ['m1', 'm2'],
      scope: MessageDeleteScope.EVERYONE,
    });

    expect(res.success).toBe(true);
    expect(tx.directMessage.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: { in: ['m1', 'm2'] }, senderId: 'u-me' },
        data: expect.objectContaining({ isDeleted: true, content: '[Message deleted]' }),
      }),
    );
    expect(tx.messageAttachment.updateMany).toHaveBeenCalled();
    expect(events.emit).toHaveBeenCalledWith(
      EVENTS.DIRECT_MESSAGE_DELETED,
      expect.objectContaining({ messageId: 'm1' }),
    );
    expect(events.emit).toHaveBeenCalledWith(
      EVENTS.DIRECT_MESSAGE_DELETED,
      expect.objectContaining({ messageId: 'm2' }),
    );
  });

  it('rejects forwarding messages from a conversation the user does not belong to', async () => {
    prisma.conversation.findUnique.mockResolvedValue({
      id: 'target-conv',
      user1Id: 'u-me',
      user2Id: 'u-target',
    });
    prisma.directMessage.findMany.mockResolvedValue([
      {
        id: 'm-secret',
        senderId: 'u-a',
        recipientId: 'u-b',
        conversationId: 'c-other',
        isDeleted: false,
        hiddenForUsers: [],
        conversation: { user1Id: 'u-a', user2Id: 'u-b' },
        attachments: [],
      },
    ]);

    await expect(
      service.forwardMessages('u-me', {
        messageIds: ['m-secret'],
        targetConversationId: 'target-conv',
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('rejects forwarding deleted messages', async () => {
    prisma.conversation.findUnique.mockResolvedValue({
      id: 'target-conv',
      user1Id: 'u-me',
      user2Id: 'u-target',
    });
    prisma.directMessage.findMany.mockResolvedValue([
      {
        id: 'm-del',
        senderId: 'u-me',
        recipientId: 'u-a',
        conversationId: 'c-src',
        isDeleted: true,
        hiddenForUsers: [],
        conversation: { user1Id: 'u-me', user2Id: 'u-a' },
        attachments: [],
      },
    ]);

    await expect(
      service.forwardMessages('u-me', {
        messageIds: ['m-del'],
        targetConversationId: 'target-conv',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('forwards messages preserving original sender attribution, timestamp, and attachments', async () => {
    const origTime = new Date('2026-12-01T10:15:00.000Z');
    prisma.conversation.findUnique.mockResolvedValue({
      id: 'target-conv',
      user1Id: 'u-me',
      user2Id: 'u-target',
    });
    prisma.directMessage.findMany.mockResolvedValue([
      {
        id: 'm-orig',
        senderId: 'u-alice',
        recipientId: 'u-me',
        conversationId: 'c-src',
        content: 'Breaking photo',
        messageType: 'IMAGE',
        isDeleted: false,
        isForwarded: false,
        hiddenForUsers: [],
        createdAt: origTime,
        conversation: { user1Id: 'u-alice', user2Id: 'u-me' },
        sender: {
          id: 'u-alice',
          profile: { username: 'alice', fullName: 'Alice News', avatarUrl: null },
        },
        attachments: [
          {
            cloudinaryPublicId: 'messages/c-src/img1',
            resourceType: 'image',
            deliveryType: 'authenticated',
            format: 'jpg',
            mimeType: 'image/jpeg',
            bytes: 12000,
            width: 800,
            height: 600,
            originalFilename: 'photo.jpg',
          },
        ],
      },
    ]);

    tx.directMessage.create.mockResolvedValue({ id: 'm-fwd-1' });
    tx.directMessage.findUniqueOrThrow.mockResolvedValue({
      id: 'm-fwd-1',
      conversationId: 'target-conv',
      senderId: 'u-me',
      recipientId: 'u-target',
      content: 'Breaking photo',
      messageType: 'IMAGE',
      isEdited: false,
      isDeleted: false,
      isForwarded: true,
      forwardedFromMessageId: 'm-orig',
      forwardedFromUserId: 'u-alice',
      forwardedFromName: 'Alice News',
      forwardedFromUsername: 'alice',
      forwardedFromCreatedAt: origTime,
      isRead: false,
      createdAt: new Date(),
      updatedAt: new Date(),
      sender: {
        id: 'u-me',
        profile: { username: 'me', fullName: 'Me', avatarUrl: null },
      },
      attachments: [
        {
          id: 'att-fwd-1',
          cloudinaryPublicId: 'messages/c-src/img1',
          resourceType: 'image',
          deliveryType: 'authenticated',
          mimeType: 'image/jpeg',
          status: 'confirmed',
        },
      ],
      receipts: [{ status: 'SENT' }],
    });

    const res = await service.forwardMessages('u-me', {
      messageIds: ['m-orig'],
      targetConversationId: 'target-conv',
    });

    expect(tx.directMessage.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          conversationId: 'target-conv',
          senderId: 'u-me',
          recipientId: 'u-target',
          content: 'Breaking photo',
          messageType: 'IMAGE',
          isForwarded: true,
          forwardedFromUserId: 'u-alice',
          forwardedFromName: 'Alice News',
          forwardedFromUsername: 'alice',
          forwardedFromCreatedAt: origTime,
        }),
      }),
    );
    expect(tx.messageAttachment.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          messageId: 'm-fwd-1',
          cloudinaryPublicId: 'messages/c-src/img1',
        }),
      }),
    );
    expect(res.messages).toHaveLength(1);
    expect(res.messages[0].isForwarded).toBe(true);
    expect(res.messages[0].forwardedFrom).toEqual(
      expect.objectContaining({
        fullName: 'Alice News',
        username: 'alice',
        originalCreatedAt: origTime,
      }),
    );
    expect(events.emit).toHaveBeenCalledWith(
      EVENTS.DIRECT_MESSAGE_CREATED,
      expect.objectContaining({ conversationId: 'target-conv' }),
    );
  });
});
