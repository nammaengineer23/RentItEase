import type { PropertyEnquiriesStore } from './property-enquiries-route';

type PrismaEnquiryClient = {
  property: { findUnique(args: unknown): Promise<any> };
  propertyEnquiry: {
    create(args: unknown): Promise<any>;
    findMany(args: unknown): Promise<any[]>;
    findUnique(args: unknown): Promise<any>;
    update(args: unknown): Promise<any>;
  };
};

/** PrismaD1 repository; selections intentionally match the NestJS response contract. */
export class D1PropertyEnquiriesRepository implements PropertyEnquiriesStore {
  constructor(private readonly prisma: PrismaEnquiryClient) {}

  async findEnquiryProperty(id: string) {
    return this.prisma.property.findUnique({
      where: { id },
      select: { id: true, ownerId: true, transactionType: true, isVerified: true, isAvailable: true },
    });
  }

  async createEnquiry(input: { propertyId: string; senderId: string; message: string }) {
    return this.prisma.propertyEnquiry.create({
      data: input,
      select: { id: true, propertyId: true, senderId: true, message: true, status: true, createdAt: true },
    });
  }

  async listMine(senderId: string) {
    return this.prisma.propertyEnquiry.findMany({
      where: { senderId },
      select: {
        id: true, propertyId: true, message: true, status: true, createdAt: true, updatedAt: true,
        property: { select: { id: true, title: true, city: true, transactionType: true, askingPrice: true, price: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  async listForOwner(ownerId: string) {
    return this.prisma.propertyEnquiry.findMany({
      where: { property: { ownerId } },
      select: {
        id: true, propertyId: true, senderId: true, message: true, status: true, createdAt: true, updatedAt: true,
        property: { select: { id: true, title: true, city: true, transactionType: true } },
        sender: { select: { id: true, fullName: true, email: true, phone: true } },
      },
      orderBy: { createdAt: 'asc' },
      take: 100,
    });
  }

  async findForStatus(id: string) {
    return this.prisma.propertyEnquiry.findUnique({
      where: { id },
      select: { id: true, status: true, property: { select: { ownerId: true } } },
    });
  }

  async updateStatus(id: string, status: 'OPEN' | 'CONTACTED' | 'CLOSED') {
    return this.prisma.propertyEnquiry.update({
      where: { id },
      data: { status },
      select: { id: true, propertyId: true, senderId: true, message: true, status: true, updatedAt: true },
    });
  }
}
