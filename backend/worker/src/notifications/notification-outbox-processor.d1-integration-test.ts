import type { FcmSender } from './firebase-fcm-http-v1';
import { processD1NotificationOutboxBatch, type NotificationOutboxD1 } from './notification-outbox-processor';

interface PrismaFixtureClient {
  user: { create(args: unknown): Promise<{ id: string }>; delete(args: unknown): Promise<unknown> };
  userSettings: { create(args: unknown): Promise<unknown>; update(args: unknown): Promise<unknown> };
  userDevice: { create(args: unknown): Promise<{ id: string }>; count(args: unknown): Promise<number> };
  notificationOutbox: {
    create(args: unknown): Promise<{ id: string }>;
    findUnique(args: unknown): Promise<{ status: string; attemptCount: number } | null>;
  };
  notificationOutboxDelivery: {
    findMany(args: unknown): Promise<Array<{ status: string; attemptCount: number }>>;
  };
}
function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
}
export async function runNotificationOutboxProcessorD1IntegrationTests(
  db: NotificationOutboxD1,
  prisma: PrismaFixtureClient,
): Promise<Record<string, boolean>> {
  const userIds: string[] = [];
  const now = Date.now();
  async function user(label: string, pushNotifications = true): Promise<string> {
    const created = await prisma.user.create({
      data: { fullName: 'Outbox processor fixture', email: `outbox-${label}-${crypto.randomUUID()}@example.invalid`, passwordHash: 'synthetic-only' },
    });
    userIds.push(created.id);
    await prisma.userSettings.create({ data: { userId: created.id, pushNotifications } });
    return created.id;
  }
  async function device(userId: string, label: string): Promise<void> {
    await prisma.userDevice.create({ data: { userId, token: `synthetic-${label}-${crypto.randomUUID()}`, platform: 'test' } });
  }
  async function event(userId: string, label: string, at = now - 10_000): Promise<string> {
    const created = await prisma.notificationOutbox.create({
      data: {
        userId, idempotencyKey: `processor-${label}-${crypto.randomUUID()}`,
        title: `Title ${label}`, body: `Body ${label}`, data: { type: 'GENERAL', label },
        availableAt: new Date(at),
      },
    });
    return created.id;
  }
  const sent: string[] = [];
  const successSender: FcmSender = {
    async sendToDevice(_token, title) { sent.push(title); return 'synthetic-fcm-message-id'; },
  };
  try {
    const successUser = await user('success');
    await device(successUser, 'success');
    const successEvent = await event(successUser, 'success');
    const successResult = await processD1NotificationOutboxBatch({ db, sender: successSender, now: () => now });
    const successRow = await prisma.notificationOutbox.findUnique({ where: { id: successEvent }, select: { status: true, attemptCount: true } });
    const successDeliveries = await prisma.notificationOutboxDelivery.findMany({ where: { eventId: successEvent } });
    const oneDeviceSent = successRow?.status === 'COMPLETED' && successDeliveries.length === 1 &&
      successDeliveries[0].status === 'SENT' && successDeliveries[0].attemptCount === 1 && sent.includes('Title success');

    const disabledUser = await user('disabled', false);
    await device(disabledUser, 'disabled');
    const disabledEvent = await event(disabledUser, 'disabled');
    await processD1NotificationOutboxBatch({ db, sender: successSender, now: () => now });
    const disabledRow = await prisma.notificationOutbox.findUnique({ where: { id: disabledEvent }, select: { status: true, attemptCount: true } });
    const disabledSkipped = disabledRow?.status === 'SKIPPED';

    const retryUser = await user('retry');
    await device(retryUser, 'retry');
    const retryEvent = await event(retryUser, 'retry');
    let failOnce = true;
    const retrySender: FcmSender = {
      async sendToDevice() {
        if (failOnce) { failOnce = false; throw new Error('synthetic transient FCM outage'); }
        return 'synthetic-retry-message-id';
      },
    };
    await processD1NotificationOutboxBatch({ db, sender: retrySender, now: () => now });
    const firstRetry = await prisma.notificationOutbox.findUnique({ where: { id: retryEvent }, select: { status: true } });
    const retryDelivery = await prisma.notificationOutboxDelivery.findMany({ where: { eventId: retryEvent } });
    const retryRecorded = firstRetry?.status === 'RETRY' && retryDelivery[0]?.status === 'RETRY' && retryDelivery[0]?.attemptCount === 1;
    await processD1NotificationOutboxBatch({ db, sender: retrySender, now: () => now + 2_000 });
    const retriedRow = await prisma.notificationOutbox.findUnique({ where: { id: retryEvent }, select: { status: true } });
    const retryRecovered = retriedRow?.status === 'COMPLETED';

    const invalidUser = await user('invalid-token');
    await device(invalidUser, 'invalid-token');
    const invalidEvent = await event(invalidUser, 'invalid-token');
    const invalidSender: FcmSender = {
      async sendToDevice() {
        throw Object.assign(new Error('synthetic unregistered token'), { code: 'messaging/registration-token-not-registered' });
      },
    };
    await processD1NotificationOutboxBatch({ db, sender: invalidSender, now: () => now });
    const invalidRow = await prisma.notificationOutbox.findUnique({ where: { id: invalidEvent }, select: { status: true } });
    const invalidDeviceCount = await prisma.userDevice.count({ where: { userId: invalidUser } });
    const invalidTokenRemoved = invalidRow?.status === 'COMPLETED' && invalidDeviceCount === 0;

    const concurrentUser = await user('concurrent');
    await device(concurrentUser, 'concurrent');
    const concurrentA = await event(concurrentUser, 'concurrent-a');
    const concurrentB = await event(concurrentUser, 'concurrent-b');
    const concurrentResults = await Promise.all([
      processD1NotificationOutboxBatch({ db, sender: successSender, now: () => now, batchSize: 1 }),
      processD1NotificationOutboxBatch({ db, sender: successSender, now: () => now, batchSize: 1 }),
    ]);
    const concurrentRows = await Promise.all([
      prisma.notificationOutbox.findUnique({ where: { id: concurrentA }, select: { status: true } }),
      prisma.notificationOutbox.findUnique({ where: { id: concurrentB }, select: { status: true } }),
    ]);
    const concurrentClaimsUnique = concurrentResults.reduce((sum, result) => sum + result.claimed, 0) === 2 &&
      concurrentRows.every(row => row?.status === 'COMPLETED') &&
      sent.filter(title => title === 'Title concurrent-a' || title === 'Title concurrent-b').length === 2;

    const checks = {
      realD1EventClaimAndDeviceDelivery: oneDeviceSent,
      userDisabledPushIsSkipped: disabledSkipped,
      transientFailureIsRetriedAndRecovered: retryRecorded && retryRecovered,
      unregisteredFcmTokenIsRemoved: invalidTokenRemoved,
      concurrentEventClaimsAreUnique: concurrentClaimsUnique,
    };
    for (const [key, value] of Object.entries(checks)) assert(value, key + ' failed');
    return checks;
  } finally {
    for (const id of userIds) await prisma.user.delete({ where: { id } }).catch(() => undefined);
  }
}
