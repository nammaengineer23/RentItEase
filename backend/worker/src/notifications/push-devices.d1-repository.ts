import type { PushDevicesStore } from './push-devices-route';

type PrismaDevice = {
  id: string;
  token: string;
  userId: string;
  platform: string | null;
};
type PrismaDeviceClient = {
  userDevice: {
    findUnique(args: unknown): Promise<PrismaDevice | null>;
    create(args: unknown): Promise<any>;
    update(args: unknown): Promise<any>;
    deleteMany(args: unknown): Promise<{ count: number }>;
  };
};

function isUniqueConstraintError(error: unknown): boolean {
  return !!error && typeof error === 'object' &&
    'code' in error && (error as { code?: unknown }).code === 'P2002';
}

export class D1PushDevicesRepository implements PushDevicesStore {
  constructor(private readonly prisma: PrismaDeviceClient) {}

  async register(token: string, platform: string | null, userId: string) {
    const select = { id: true, userId: true, platform: true, createdAt: true, updatedAt: true };
    const existing = await this.prisma.userDevice.findUnique({ where: { token } });
    if (existing) {
      return this.prisma.userDevice.update({
        where: { id: existing.id },
        data: { platform, userId },
        select,
      });
    }

    try {
      return await this.prisma.userDevice.create({
        data: { token, platform, userId },
        select,
      });
    } catch (error) {
      // D1's Prisma adapter implements upsert as separate reads/writes. If
      // another request registers the same token concurrently, recover from
      // the unique-token race by reading the canonical row and updating it.
      if (!isUniqueConstraintError(error)) throw error;
      const raced = await this.prisma.userDevice.findUnique({ where: { token } });
      if (!raced) throw error;
      return this.prisma.userDevice.update({
        where: { id: raced.id },
        data: { platform, userId },
        select,
      });
    }
  }

  async unregister(token: string, userId: string) {
    await this.prisma.userDevice.deleteMany({ where: { token, userId } });
  }
}
