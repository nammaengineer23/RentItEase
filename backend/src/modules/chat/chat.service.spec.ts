import { NotFoundException } from '@nestjs/common';
import { PropertyTransactionType } from '@prisma/client';
import { ChatService } from './chat.service';

describe('ChatService conversation visibility', () => {
  const prisma = {
    property: { findUnique: jest.fn() },
    conversation: { findFirst: jest.fn(), create: jest.fn() },
  } as any;
  const notifications = {} as any;
  const pushNotifications = {} as any;
  let service: ChatService;
  const originalMarketplaceFlag = process.env.PROPERTY_MARKETPLACE_ENABLED;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new ChatService(prisma, notifications, pushNotifications);
    process.env.PROPERTY_MARKETPLACE_ENABLED = 'true';
  });

  afterAll(() => {
    if (originalMarketplaceFlag === undefined) {
      delete process.env.PROPERTY_MARKETPLACE_ENABLED;
    } else {
      process.env.PROPERTY_MARKETPLACE_ENABLED = originalMarketplaceFlag;
    }
  });

  it('rejects unverified listings before looking up or creating a conversation', async () => {
    prisma.property.findUnique.mockResolvedValue({
      id: 'property-1',
      ownerId: 'owner-1',
      isVerified: false,
      isAvailable: true,
      transactionType: PropertyTransactionType.RENT,
    });

    await expect(service.createConversation('property-1', 'tenant-1'))
      .rejects.toBeInstanceOf(NotFoundException);

    expect(prisma.conversation.findFirst).not.toHaveBeenCalled();
    expect(prisma.conversation.create).not.toHaveBeenCalled();
  });

  it('rejects unavailable listings before creating a conversation', async () => {
    prisma.property.findUnique.mockResolvedValue({
      id: 'property-1',
      ownerId: 'owner-1',
      isVerified: true,
      isAvailable: false,
      transactionType: PropertyTransactionType.RENT,
    });

    await expect(service.createConversation('property-1', 'tenant-1'))
      .rejects.toBeInstanceOf(NotFoundException);

    expect(prisma.conversation.create).not.toHaveBeenCalled();
  });

  it('hides marketplace listings while the marketplace feature flag is disabled', async () => {
    process.env.PROPERTY_MARKETPLACE_ENABLED = 'false';
    prisma.property.findUnique.mockResolvedValue({
      id: 'property-1',
      ownerId: 'owner-1',
      isVerified: true,
      isAvailable: true,
      transactionType: PropertyTransactionType.SALE,
    });

    await expect(service.createConversation('property-1', 'tenant-1'))
      .rejects.toBeInstanceOf(NotFoundException);

    expect(prisma.conversation.create).not.toHaveBeenCalled();
  });
});
