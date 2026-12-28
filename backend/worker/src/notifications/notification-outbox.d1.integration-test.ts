interface Statement {
  bind(...values: unknown[]): Statement;
  first<T>(): Promise<T | null>;
  run(): Promise<{ success: boolean; meta: { changes: number } }>;
}
interface D1 {
  prepare(sql: string): Statement;
}

/** Exercises the real D1 migration with synthetic User, Notification and device fixtures only. */
export async function runNotificationOutboxD1IntegrationTests(db: D1): Promise<Record<string, boolean>> {
  const suffix = crypto.randomUUID();
  const userId = crypto.randomUUID();
  const notificationId = `notification-${suffix}`;
  const deviceId = `device-${suffix}`;
  const eventId = `outbox-${suffix}`;
  const deliveryId = `delivery-${suffix}`;
  const now = new Date().toISOString();
  const checks: Record<string, boolean> = {};
  try {
    const user = await db.prepare(
      'INSERT INTO "User" ("id","fullName","email","phone","role","passwordHash","isActive","updatedAt","photoUrl") VALUES (?,?,?,?,?,?,?,?,?)',
    ).bind(userId, 'Outbox D1 Fixture', `outbox-${suffix}@example.invalid`, null, 'USER', 'synthetic-not-a-login-hash', 1, now, null).run();
    if (!user.success || user.meta.changes !== 1) throw new Error('Could not create outbox User fixture');

    await db.prepare(
      'INSERT INTO "Notification" ("id","userId","title","message","isRead","createdAt","type","relatedId") VALUES (?,?,?,?,?,?,?,?)',
    ).bind(notificationId, userId, 'New Visit Request', 'A synthetic visit was requested.', 0, now, 'VISIT_REQUEST', `property-${suffix}`).run();

    const event = await db.prepare(
      'INSERT INTO "NotificationOutbox" ("id","userId","notificationId","idempotencyKey","title","body","data","createdAt","updatedAt") VALUES (?,?,?,?,?,?,?,?,?)',
    ).bind(eventId, userId, notificationId, `notification:${notificationId}`, 'New Visit Request', 'A synthetic visit was requested.', JSON.stringify({ type: 'VISIT_REQUEST', notificationId }), now, now).run();
    const eventRow = await db.prepare(
      'SELECT "status","attemptCount","maxAttempts","notificationId","data" FROM "NotificationOutbox" WHERE "id" = ?',
    ).bind(eventId).first<{ status: string; attemptCount: number; maxAttempts: number; notificationId: string; data: string }>();
    checks.realD1OutboxCreatedWithPendingDefaults = event.success && event.meta.changes === 1 &&
      eventRow?.status === 'PENDING' && eventRow.attemptCount === 0 && eventRow.maxAttempts === 8;
    checks.realD1OutboxLinksInAppNotification = eventRow?.notificationId === notificationId &&
      JSON.parse(eventRow.data).type === 'VISIT_REQUEST';

    await db.prepare(
      'INSERT INTO "UserDevice" ("id","userId","token","platform","createdAt","updatedAt") VALUES (?,?,?,?,?,?)',
    ).bind(deviceId, userId, `synthetic-fcm-token-${suffix}`, 'android', now, now).run();
    const delivery = await db.prepare(
      'INSERT INTO "NotificationOutboxDelivery" ("id","eventId","deviceId","createdAt","updatedAt") VALUES (?,?,?,?,?)',
    ).bind(deliveryId, eventId, deviceId, now, now).run();
    const deliveryRow = await db.prepare(
      'SELECT "status","attemptCount","eventId","deviceId" FROM "NotificationOutboxDelivery" WHERE "id" = ?',
    ).bind(deliveryId).first<{ status: string; attemptCount: number; eventId: string; deviceId: string }>();
    checks.realD1PerDeviceDeliveryDefaults = delivery.success && delivery.meta.changes === 1 &&
      deliveryRow?.status === 'PENDING' && deliveryRow.attemptCount === 0 &&
      deliveryRow.eventId === eventId && deliveryRow.deviceId === deviceId;

    let duplicateIdempotencyRejected = false;
    try {
      await db.prepare(
        'INSERT INTO "NotificationOutbox" ("id","userId","idempotencyKey","title","body","createdAt","updatedAt") VALUES (?,?,?,?,?,?,?)',
      ).bind(`duplicate-${suffix}`, userId, `notification:${notificationId}`, 'Duplicate', 'Duplicate', now, now).run();
    } catch { duplicateIdempotencyRejected = true; }
    checks.realD1IdempotencyKeyUnique = duplicateIdempotencyRejected;

    let duplicateDeliveryRejected = false;
    try {
      await db.prepare(
        'INSERT INTO "NotificationOutboxDelivery" ("id","eventId","deviceId","createdAt","updatedAt") VALUES (?,?,?,?,?)',
      ).bind(`duplicate-delivery-${suffix}`, eventId, deviceId, now, now).run();
    } catch { duplicateDeliveryRejected = true; }
    checks.realD1OneDeliveryPerDevice = duplicateDeliveryRejected;

    const invalidStatusRejected = await db.prepare(
      'INSERT INTO "NotificationOutbox" ("id","userId","idempotencyKey","title","body","status","createdAt","updatedAt") VALUES (?,?,?,?,?,?,?,?)',
    ).bind(`invalid-${suffix}`, userId, `invalid:${suffix}`, 'Invalid', 'Invalid', 'UNKNOWN', now, now).run().then(() => false).catch(() => true);
    checks.realD1OutboxStatusCheck = invalidStatusRejected;

    await db.prepare('DELETE FROM "User" WHERE "id" = ?').bind(userId).run();
    const remaining = await db.prepare(
      'SELECT (SELECT COUNT(*) FROM "NotificationOutbox" WHERE "id" = ?) AS events, (SELECT COUNT(*) FROM "NotificationOutboxDelivery" WHERE "id" = ?) AS deliveries, (SELECT COUNT(*) FROM "Notification" WHERE "id" = ?) AS notifications, (SELECT COUNT(*) FROM "UserDevice" WHERE "id" = ?) AS devices',
    ).bind(eventId, deliveryId, notificationId, deviceId).first<{ events: number; deliveries: number; notifications: number; devices: number }>();
    checks.realD1UserDeleteCascadesOutboxAndDelivery = remaining?.events === 0 &&
      remaining.deliveries === 0 && remaining.notifications === 0 && remaining.devices === 0;

    if (Object.values(checks).some(value => value !== true)) {
      throw new Error(`Notification outbox D1 checks failed: ${Object.entries(checks).filter(([, value]) => value !== true).map(([key]) => key).join(', ')}`);
    }
    return checks;
  } finally {
    await db.prepare('DELETE FROM "User" WHERE "id" = ?').bind(userId).run().catch(() => undefined);
  }
}
