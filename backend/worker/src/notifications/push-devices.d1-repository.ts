import type { PushDevicesStore } from './push-devices-route';
type PrismaDeviceClient = {
  userDevice: {
    upsert(args: unknown): Promise<any>;
    deleteMany(args: unknown): Promise<{ count: number }>;
  };
};
export class D1PushDevicesRepository implements PushDevicesStore {
  constructor(private readonly prisma: PrismaDeviceClient) {}
  async register(token: string, platform: string | null, userId: string) {
    return this.prisma.userDevice.upsert({
      where: { token },
      update: { platform, userId },
      create: { token, platform, userId },
      select: { id: true, userId: true, platform: true, createdAt: true, updatedAt: true },
    });
  }
  async unregister(token: string, userId: string) {
    await this.prisma.userDevice.deleteMany({ where: { token, userId } });
  }
}
