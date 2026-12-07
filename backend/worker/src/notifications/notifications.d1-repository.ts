import type { NotificationsStore } from './notifications-route';
type PrismaNotificationClient = {
  notification: {
    findMany(args: unknown): Promise<any[]>;
    count(args: unknown): Promise<number>;
    findFirst(args: unknown): Promise<any>;
    update(args: unknown): Promise<any>;
    updateMany(args: unknown): Promise<{ count: number }>;
    delete(args: unknown): Promise<any>;
  };
};
export class D1NotificationsRepository implements NotificationsStore {
  constructor(private readonly prisma: PrismaNotificationClient) {}
  async list(userId: string, skip: number, take: number) {
    return this.prisma.notification.findMany({
      where: { userId }, orderBy: { createdAt: 'desc' }, skip, take,
    });
  }
  async count(userId: string) {
    return this.prisma.notification.count({ where: { userId } });
  }
  async countUnread(userId: string) {
    return this.prisma.notification.count({ where: { userId, isRead: false } });
  }
  async findForUser(id: string, userId: string) {
    return this.prisma.notification.findFirst({ where: { id, userId } });
  }
  async markRead(id: string) {
    return this.prisma.notification.update({ where: { id }, data: { isRead: true } });
  }
  async markAllRead(userId: string) {
    await this.prisma.notification.updateMany({ where: { userId, isRead: false }, data: { isRead: true } });
  }
  async delete(id: string) {
    await this.prisma.notification.delete({ where: { id } });
  }
}
