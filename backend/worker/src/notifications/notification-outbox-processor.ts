import type { FcmSender } from './firebase-fcm-http-v1';

interface D1Result<T> { results?: T[]; success?: boolean; meta?: { changes?: number }; }
interface D1Statement {
  bind(...values: unknown[]): D1Statement;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<D1Result<T>>;
  run(): Promise<D1Result<unknown>>;
}
export interface NotificationOutboxD1 {
  prepare(sql: string): D1Statement;
  batch(statements: D1Statement[]): Promise<D1Result<unknown>[]>;
}
interface OutboxEvent {
  id: string; userId: string; title: string; body: string; data: string | null;
  status: string; attemptCount: number; maxAttempts: number; lockToken: string | null;
}
interface Device { id: string; token: string; userId: string; }
interface Delivery { id: string; deviceId: string; attemptCount: number; nextAttemptAt: string; }
const ACTIVE_DELIVERY = "'PENDING','RETRY','PROCESSING'";
const LEASE_MS = 2 * 60 * 1000;
const MAX_BATCH = 25;

function safeError(error: unknown): string {
  const message = error instanceof Error ? error.message : 'Unknown FCM delivery error';
  return message.replace(/token[=: ]+[^\s,]+/gi, 'token=[redacted]').slice(0, 400);
}
function errorCode(error: unknown): string | undefined {
  if (!error || typeof error !== 'object' || !('code' in error)) return undefined;
  return String((error as { code?: unknown }).code ?? '');
}
function fcmData(value: string | null): Record<string, string> | undefined {
  if (!value) return undefined;
  try {
    const parsed: unknown = JSON.parse(value);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return undefined;
    return Object.fromEntries(Object.entries(parsed).map(([key, item]) => [
      key, typeof item === 'string' ? item : JSON.stringify(item),
    ]));
  } catch { return undefined; }
}
function retryDelay(attempt: number): number {
  return Math.min(60 * 60 * 1000, 1000 * 2 ** Math.min(Math.max(0, attempt - 1), 12));
}
function changed(result: D1Result<unknown>): number { return Number(result.meta?.changes ?? 0); }

export interface ProcessOutboxOptions {
  db: NotificationOutboxD1;
  sender: FcmSender;
  now?: () => number;
  batchSize?: number;
}
export interface ProcessOutboxResult {
  claimed: number;
  completed: number;
  retried: number;
  failed: number;
  skipped: number;
}

/** Atomically claims due events, then delivers through a per-device D1 ledger. */
export async function processD1NotificationOutboxBatch(options: ProcessOutboxOptions): Promise<ProcessOutboxResult> {
  const now = options.now ?? Date.now;
  const timestamp = new Date(now()).toISOString();
  const limit = Math.max(1, Math.min(MAX_BATCH, Math.floor(options.batchSize ?? 10)));
  const lockToken = crypto.randomUUID();
  const leaseExpiredBefore = new Date(now() - LEASE_MS).toISOString();
  const claimed = await options.db.prepare(
    `UPDATE "NotificationOutbox"
     SET "status"='PROCESSING',"lockedAt"=?,"lockToken"=?,
         "attemptCount"="attemptCount"+1,"updatedAt"=?
     WHERE "id" IN (
       SELECT "id" FROM "NotificationOutbox"
       WHERE (("status" IN ('PENDING','RETRY') AND "availableAt"<=?)
         OR ("status"='PROCESSING' AND "lockedAt"<?))
       ORDER BY "availableAt" ASC,"createdAt" ASC LIMIT ?
     )
     RETURNING "id","userId","title","body","data","status","attemptCount","maxAttempts","lockToken"`,
  ).bind(timestamp, lockToken, timestamp, timestamp, leaseExpiredBefore, limit).all<OutboxEvent>();
  const events = claimed.results ?? [];
  const summary: ProcessOutboxResult = { claimed: events.length, completed: 0, retried: 0, failed: 0, skipped: 0 };
  for (const event of events) {
    try {
      const state = await processEvent(options.db, options.sender, event, now);
      summary[state]++;
    } catch (error) {
      const attempt = event.attemptCount;
      const terminal = attempt >= event.maxAttempts;
      const delay = retryDelay(attempt);
      const next = new Date(now() + delay).toISOString();
      await options.db.prepare(
        `UPDATE "NotificationOutbox"
         SET "status"=?,"availableAt"=?,"lastError"=?,"lockedAt"=NULL,"lockToken"=NULL,"updatedAt"=?
         WHERE "id"=? AND "status"='PROCESSING' AND "lockToken"=?`,
      ).bind(terminal ? 'FAILED' : 'RETRY', next, safeError(error), new Date(now()).toISOString(), event.id, lockToken).run();
      summary[terminal ? 'failed' : 'retried']++;
    }
  }
  return summary;
}

async function processEvent(
  db: NotificationOutboxD1,
  sender: FcmSender,
  event: OutboxEvent,
  now: () => number,
): Promise<'completed' | 'retried' | 'failed' | 'skipped'> {
  const settings = await db.prepare('SELECT "pushNotifications" FROM "UserSettings" WHERE "userId"=?')
    .bind(event.userId).first<{ pushNotifications: number | boolean }>();
  if (settings?.pushNotifications === false || settings?.pushNotifications === 0) {
    await finishEvent(db, event, 'SKIPPED', 'Push notifications disabled by user', now);
    return 'skipped';
  }
  const devicesResult = await db.prepare('SELECT "id","token","userId" FROM "UserDevice" WHERE "userId"=?')
    .bind(event.userId).all<Device>();
  const devices = devicesResult.results ?? [];
  if (!devices.length) {
    await finishEvent(db, event, 'SKIPPED', 'No registered devices', now);
    return 'skipped';
  }
  const createdAt = new Date(now()).toISOString();
  await db.batch(devices.map(device => db.prepare(
    `INSERT OR IGNORE INTO "NotificationOutboxDelivery"
     ("id","eventId","deviceId","status","attemptCount","nextAttemptAt","createdAt","updatedAt")
     VALUES (?,?,?,'PENDING',0,?,?,?)`,
  ).bind(crypto.randomUUID(), event.id, device.id, createdAt, createdAt, createdAt)));

  const due = await db.prepare(
    `SELECT "id","deviceId","attemptCount","nextAttemptAt"
     FROM "NotificationOutboxDelivery"
     WHERE "eventId"=? AND "status" IN (${ACTIVE_DELIVERY}) AND "nextAttemptAt"<=?
     ORDER BY "createdAt" ASC`,
  ).bind(event.id, new Date(now()).toISOString()).all<Delivery>();

  for (const delivery of due.results ?? []) {
    const heartbeat = await db.prepare(
      `UPDATE "NotificationOutbox" SET "lockedAt"=?,"updatedAt"=?
       WHERE "id"=? AND "status"='PROCESSING' AND "lockToken"=?`,
    ).bind(new Date(now()).toISOString(), new Date(now()).toISOString(), event.id, event.lockToken).run();
    if (changed(heartbeat) !== 1) return 'retried';

    const device = await db.prepare('SELECT "id","token","userId" FROM "UserDevice" WHERE "id"=?')
      .bind(delivery.deviceId).first<Device>();
    if (!device) continue;
    if (device.userId !== event.userId) {
      await db.prepare(
        `UPDATE "NotificationOutboxDelivery" SET "status"='SKIPPED',"lastError"=?,"updatedAt"=? WHERE "id"=? AND "eventId"=?`,
      ).bind('Device is no longer registered to the event recipient', new Date(now()).toISOString(), delivery.id, event.id).run();
      continue;
    }
    const attempt = delivery.attemptCount + 1;
    if (attempt > event.maxAttempts) {
      await db.prepare(
        `UPDATE "NotificationOutboxDelivery" SET "status"='FAILED',"lastError"=?,"updatedAt"=? WHERE "id"=? AND "eventId"=?`,
      ).bind('Maximum delivery attempts exceeded', new Date(now()).toISOString(), delivery.id, event.id).run();
      continue;
    }
    const claimedDelivery = await db.prepare(
      `UPDATE "NotificationOutboxDelivery"
       SET "status"='PROCESSING',"attemptCount"="attemptCount"+1,"updatedAt"=?
       WHERE "id"=? AND "eventId"=? AND "status" IN (${ACTIVE_DELIVERY}) AND "nextAttemptAt"<=?`,
    ).bind(new Date(now()).toISOString(), delivery.id, event.id, new Date(now()).toISOString()).run();
    if (changed(claimedDelivery) !== 1) continue;
    try {
      await sender.sendToDevice(device.token, event.title, event.body, fcmData(event.data));
      await db.prepare(
        `UPDATE "NotificationOutboxDelivery" SET "status"='SENT',"sentAt"=?,"lastError"=NULL,"updatedAt"=? WHERE "id"=? AND "eventId"=? AND "status"='PROCESSING'`,
      ).bind(new Date(now()).toISOString(), new Date(now()).toISOString(), delivery.id, event.id).run();
    } catch (error) {
      const code = errorCode(error);
      if (code === 'messaging/registration-token-not-registered') {
        await db.prepare('DELETE FROM "UserDevice" WHERE "id"=? AND "userId"=?').bind(device.id, event.userId).run();
        continue;
      }
      const terminal = attempt >= event.maxAttempts;
      const next = new Date(now() + retryDelay(attempt)).toISOString();
      await db.prepare(
        `UPDATE "NotificationOutboxDelivery"
         SET "status"=?,"nextAttemptAt"=?,"lastError"=?,"updatedAt"=?
         WHERE "id"=? AND "eventId"=? AND "status"='PROCESSING'`,
      ).bind(terminal ? 'FAILED' : 'RETRY', next, safeError(error), new Date(now()).toISOString(), delivery.id, event.id).run();
    }
  }

  const counts = await db.prepare(
    `SELECT
       SUM(CASE WHEN "status" IN (${ACTIVE_DELIVERY}) THEN 1 ELSE 0 END) AS "activeCount",
       SUM(CASE WHEN "status"='FAILED' THEN 1 ELSE 0 END) AS "failedCount",
       MIN(CASE WHEN "status" IN (${ACTIVE_DELIVERY}) THEN "nextAttemptAt" END) AS "nextAttemptAt"
     FROM "NotificationOutboxDelivery" WHERE "eventId"=?`,
  ).bind(event.id).first<{ activeCount: number | null; failedCount: number | null; nextAttemptAt: string | null }>();
  if ((counts?.activeCount ?? 0) > 0) {
    await db.prepare(
      `UPDATE "NotificationOutbox" SET "status"='RETRY',"availableAt"=?,"lockedAt"=NULL,"lockToken"=NULL,"updatedAt"=?
       WHERE "id"=? AND "status"='PROCESSING' AND "lockToken"=?`,
    ).bind(counts?.nextAttemptAt ?? new Date(now() + 30_000).toISOString(), new Date(now()).toISOString(), event.id, event.lockToken).run();
    return 'retried';
  }
  const status = (counts?.failedCount ?? 0) > 0 ? 'PARTIAL_FAILURE' : 'COMPLETED';
  await finishEvent(db, event, status, undefined, now);
  return status === 'COMPLETED' ? 'completed' : 'failed';
}

async function finishEvent(
  db: NotificationOutboxD1,
  event: OutboxEvent,
  status: 'SKIPPED' | 'COMPLETED' | 'PARTIAL_FAILURE',
  reason: string | undefined,
  now: () => number,
): Promise<void> {
  await db.prepare(
    `UPDATE "NotificationOutbox"
     SET "status"=?,"lastError"=?,"completedAt"=?,"lockedAt"=NULL,"lockToken"=NULL,"updatedAt"=?
     WHERE "id"=? AND "status"='PROCESSING' AND "lockToken"=?`,
  ).bind(status, reason ?? null, new Date(now()).toISOString(), new Date(now()).toISOString(), event.id, event.lockToken).run();
}
