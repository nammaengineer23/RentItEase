import { BadRequestException, NotFoundException } from '@nestjs/common';
import { PropertyTransactionType, UserRole } from '@prisma/client';
import { PropertyVisitsService } from './property-visits.service';

describe('PropertyVisitsService rental eligibility', () => {
  const prisma = {
    property: { findUnique: jest.fn() },
    propertyVisit: {
      count: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
    },
  };
  const notifications = { createNotification: jest.fn() };
  const push = { sendToUser: jest.fn() };
  let service: PropertyVisitsService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new PropertyVisitsService(prisma as any, notifications as any, push as any);
  });

  it.each([
    PropertyTransactionType.LEASE,
    PropertyTransactionType.SALE,
    PropertyTransactionType.SITE_RENT,
    PropertyTransactionType.SITE_LEASE,
    PropertyTransactionType.SITE_SALE,
  ])('rejects visit booking for %s listings', async (transactionType) => {
    prisma.property.findUnique.mockResolvedValue({
      id: 'property-1',
      ownerId: 'owner-1',
      transactionType,
      isVerified: true,
      isAvailable: true,
    });

    await expect(service.create(
      { propertyId: 'property-1', visitDate: '2030-01-01T10:00:00.000Z' },
      { id: 'tenant-1', role: UserRole.USER },
    )).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.propertyVisit.count).not.toHaveBeenCalled();
    expect(prisma.propertyVisit.create).not.toHaveBeenCalled();
  });

  it('returns not found for an unknown property', async () => {
    prisma.property.findUnique.mockResolvedValue(null);

    await expect(service.create(
      { propertyId: 'missing', visitDate: '2030-01-01T10:00:00.000Z' },
      { id: 'tenant-1', role: UserRole.USER },
    )).rejects.toBeInstanceOf(NotFoundException);

    expect(prisma.propertyVisit.create).not.toHaveBeenCalled();
  });

  it('rejects unverified or unavailable rental listings', async () => {
    prisma.property.findUnique.mockResolvedValue({
      id: 'property-1',
      ownerId: 'owner-1',
      transactionType: PropertyTransactionType.RENT,
      isVerified: true,
      isAvailable: false,
    });

    await expect(service.create(
      { propertyId: 'property-1', visitDate: '2030-01-01T10:00:00.000Z' },
      { id: 'tenant-1', role: UserRole.USER },
    )).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.propertyVisit.create).not.toHaveBeenCalled();
  });
});
