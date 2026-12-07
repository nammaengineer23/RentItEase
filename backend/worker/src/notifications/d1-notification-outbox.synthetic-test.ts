import { createD1NotificationOutbox } from './d1-notification-outbox';
export async function runD1NotificationOutboxSyntheticTests(): Promise<Record<string, boolean>> {
  const statements: Array<{ sql: string; values: unknown[] }> = [];
  let failBatch = false;
  let batchCalls = 0;
  const db: any = {
    prepare(sql: string) {
      const item = { sql, values: [] as unknown[] };
      return { bind(...values: unknown[]) { item.values = values; return item; } };
    },
    async batch(items: Array<{ sql: string; values: unknown[] }>) {
      batchCalls++; statements.push(...items);
      return items.map(() => ({ success: !failBatch, meta: { changes: failBatch ? 0 : 1 } }));
    },
  };
  const before = Date.now();
  const notification = await createD1NotificationOutbox(db, {
    userId: 'synthetic-owner', title: 'New Visit Request',
    message: 'Tenant requested a visit.', pushBody: 'Tenant requested a visit for "Home".',
    type: 'VISIT_REQUEST', data: { propertyId: 'property-1', visitId: 'visit-1' },
  });
  const after = Date.now();
  const notificationSql = statements[0]?.sql || '';
  const outboxSql = statements[1]?.sql || '';
  const outboxValues = statements[1]?.values || [];
  const payload = JSON.parse(String(outboxValues[6] || '{}'));
  const availableAt = Date.parse(String(outboxValues[7]));
  const createdAt = Date.parse(String(outboxValues[8]));
  let failedBatchRejected = false;
  failBatch = true;
  try {
    await createD1NotificationOutbox(db, {
      userId: 'synthetic-owner', title: 'Visit Approved',
      message: 'Visit approved.', type: 'VISIT_APPROVED',
    });
  } catch { failedBatchRejected = true; }
  const callsBeforeInvalid = batchCalls;
  let invalidInputRejected = false;
  try {
    await createD1NotificationOutbox(db, {
      userId: '', title: '', message: '', type: 'GENERAL',
    });
  } catch { invalidInputRejected = true; }
  return {
    inAppAndOutboxUseOneAtomicBatch: notification.id.length > 0 && statements.length === 4 && batchCalls === 2 && notificationSql.includes('INSERT INTO "Notification"') && outboxSql.includes('INSERT INTO "NotificationOutbox"'),
    outboxUsesStableNotificationIdempotencyKey: outboxValues[2] === notification.id && outboxValues[3] === `notification:${notification.id}`,
    pushPayloadIncludesBusinessContext: outboxValues[5] === 'Tenant requested a visit for "Home".' && payload.type === 'VISIT_REQUEST' && payload.notificationId === notification.id && payload.visitId === 'visit-1',
    outboxDeliveryDelayedFiveSeconds: availableAt - createdAt >= 5000 && availableAt - createdAt <= 5005 && createdAt >= before && createdAt <= after,
    failedAtomicBatchIsSurfaced: failedBatchRejected,
    invalidInputRejectedBeforeDatabaseWrite: invalidInputRejected && callsBeforeInvalid === batchCalls,
  };
}
