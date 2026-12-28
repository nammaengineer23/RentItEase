import type { CreateD1NotificationInput } from '../notifications/d1-notification-outbox';
import type { PropertyVisitLifecycleStore } from './property-visit-lifecycle-route';

type PrismaVisitClient = {
  propertyVisit: {
    findUnique(args: unknown): Promise<any>;
    updateMany(args: unknown): Promise<{ count: number }>;
  };
};

/** Uses conditional updateMany as a compare-and-set to prevent stale status transitions. */
export class D1PropertyVisitLifecycleRepository implements PropertyVisitLifecycleStore {
  constructor(private readonly prisma: PrismaVisitClient, private readonly notifyOutbox?:(input:CreateD1NotificationInput)=>Promise<unknown>) {}
  async notify(input:CreateD1NotificationInput){if(this.notifyOutbox)await this.notifyOutbox(input);}
  async findVisit(id: string) {
    return this.prisma.propertyVisit.findUnique({
      where: { id },
      select: { id: true, tenantId: true, status: true, property: { select: { ownerId: true } } },
    });
  }
  async transition(id: string, expected: 'PENDING'|'APPROVED'|'REJECTED'|'CANCELLED'|'COMPLETED', next: 'PENDING'|'APPROVED'|'REJECTED'|'CANCELLED'|'COMPLETED') {
    const result = await this.prisma.propertyVisit.updateMany({
      where: { id, status: expected },
      data: { status: next },
    });
    return result.count === 1;
  }
  async getVisit(id: string) {
    return this.prisma.propertyVisit.findUnique({
      where: { id },
      select: {
        id: true, propertyId: true, tenantId: true, visitDate: true,
        status: true, notes: true, createdAt: true, updatedAt: true,
        property: { select: { id: true, title: true, ownerId: true } },
        tenant: { select: { id: true, fullName: true } },
      },
    });
  }
}
