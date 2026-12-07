export type D1NotificationType =
  | 'VISIT_REQUEST' | 'VISIT_APPROVED' | 'VISIT_REJECTED' | 'VISIT_COMPLETED'
  | 'REVIEW_ADDED' | 'FAVORITE_ADDED' | 'PROPERTY_APPROVED' | 'PROPERTY_REJECTED'
  | 'GENERAL' | 'CHAT_MESSAGE' | 'VISIT_CANCELLED';
interface Prepared {
  bind(...values: unknown[]): Prepared;
}
interface D1 {
  prepare(sql: string): Prepared;
  batch(statements: Prepared[]): Promise<Array<{ success: boolean; meta: { changes: number } }>>;
}
export interface CreateD1NotificationInput {
  userId: string;
  title: string;
  message: string;
  type: D1NotificationType;
  relatedId?: string | null;
  pushBody?: string;
  data?: Record<string, string>;
}
/**
 * Atomically writes the in-app Notification and its delayed push outbox event.
 * D1 batch semantics keep both writes together; a failed batch never returns success.
 */
export async function createD1NotificationOutbox(db: D1, input: CreateD1NotificationInput) {
  if (!input.userId || !input.title.trim() || !input.message.trim() ||
      input.title.length > 200 || input.message.length > 4000) {
    throw new Error('Invalid notification input');
  }
  const notificationId = crypto.randomUUID();
  const eventId = crypto.randomUUID();
  const now = new Date();
  const createdAt = now.toISOString();
  const availableAt = new Date(now.getTime() + 5000).toISOString();
  const data = { ...(input.data ?? {}), type: input.type, notificationId };
  const statements = [
    db.prepare(
      'INSERT INTO "Notification" ("id","userId","title","message","isRead","createdAt","type","relatedId") VALUES (?,?,?,?,?,?,?,?)',
    ).bind(notificationId, input.userId, input.title, input.message, 0, createdAt, input.type, input.relatedId ?? null),
    db.prepare(
      'INSERT INTO "NotificationOutbox" ("id","userId","notificationId","idempotencyKey","title","body","data","availableAt","createdAt","updatedAt") VALUES (?,?,?,?,?,?,?,?,?,?)',
    ).bind(eventId, input.userId, notificationId, `notification:${notificationId}`, input.title, input.pushBody ?? input.message, JSON.stringify(data), availableAt, createdAt, createdAt),
  ];
  const results = await db.batch(statements);
  if (results.length !== 2 || results.some(result => !result.success || result.meta.changes !== 1)) {
    throw new Error('Notification and outbox writes were not committed together');
  }
  return {
    id: notificationId, userId: input.userId, title: input.title,
    message: input.message, isRead: false, createdAt, type: input.type,
    relatedId: input.relatedId ?? null,
  };
}
