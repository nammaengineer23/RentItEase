export type YoutubeOAuthAuditEventType =
  | 'CONNECTED' | 'REFRESHED' | 'REFRESH_CONFLICT' | 'ROTATED'
  | 'DISCONNECT_REMOTE_CONFIRMED' | 'DISCONNECT_REMOTE_REJECTED'
  | 'DISCONNECT_REMOTE_UNAVAILABLE' | 'LOCAL_REVOKED' | 'REFRESH_UNAVAILABLE' | 'ROTATION_CONFLICT' | 'LOCAL_REVOKE_CONFLICT';
export type YoutubeOAuthAuditOutcome = 'SUCCESS' | 'CONFLICT' | 'REJECTED' | 'UNAVAILABLE';
export type YoutubeOAuthAuditEvent = {
  id: string;
  ownerId: string;
  credentialId: string | null;
  eventType: YoutubeOAuthAuditEventType;
  outcome: YoutubeOAuthAuditOutcome;
  createdAt: string;
};
type Statement = {
  bind(...values: unknown[]): Statement;
  run(): Promise<{ success: boolean; meta?: { changes?: number } }>;
  all<T>(): Promise<{ success: boolean; results?: T[] }>;
};
export type YoutubeOAuthAuditD1Database = { prepare(sql: string): Statement };

const EVENT_TYPES = new Set<YoutubeOAuthAuditEventType>([
  'CONNECTED', 'REFRESHED', 'REFRESH_CONFLICT', 'ROTATED',
  'DISCONNECT_REMOTE_CONFIRMED', 'DISCONNECT_REMOTE_REJECTED',
  'DISCONNECT_REMOTE_UNAVAILABLE', 'LOCAL_REVOKED', 'REFRESH_UNAVAILABLE', 'ROTATION_CONFLICT', 'LOCAL_REVOKE_CONFLICT',
]);
const OUTCOMES = new Set<YoutubeOAuthAuditOutcome>(['SUCCESS', 'CONFLICT', 'REJECTED', 'UNAVAILABLE']);
const validId = (value: string) => typeof value === 'string' && value.length > 0 && value.length <= 256 && !/[\r\n]/.test(value);

/** Stores only allowlisted lifecycle labels and identifiers; arbitrary metadata is deliberately unsupported. */
export function createYoutubeOAuthAuditD1Repository(db: YoutubeOAuthAuditD1Database) {
  return {
    async record(input: {
      id: string; ownerId: string; credentialId?: string | null;
      eventType: YoutubeOAuthAuditEventType; outcome: YoutubeOAuthAuditOutcome; createdAt: string;
    }): Promise<boolean> {
      if (!validId(input.id) || !validId(input.ownerId) ||
          (input.credentialId != null && !validId(input.credentialId)) ||
          !EVENT_TYPES.has(input.eventType) || !OUTCOMES.has(input.outcome) ||
          !Number.isFinite(Date.parse(input.createdAt))) return false;
      const result = await db.prepare(`INSERT INTO "YouTubeOAuthAuditEvent"
        ("id","ownerId","credentialId","eventType","outcome","createdAt") VALUES (?,?,?,?,?,?)`)
        .bind(input.id, input.ownerId, input.credentialId ?? null, input.eventType, input.outcome, input.createdAt).run();
      return result.success === true && result.meta?.changes === 1;
    },
    async listForOwner(input: { ownerId: string; limit?: number }): Promise<YoutubeOAuthAuditEvent[]> {
      if (!validId(input.ownerId)) return [];
      const limit = Number.isInteger(input.limit) ? Math.min(100, Math.max(1, input.limit!)) : 25;
      const result = await db.prepare(`SELECT "id","ownerId","credentialId","eventType","outcome","createdAt"
        FROM "YouTubeOAuthAuditEvent" WHERE "ownerId"=? ORDER BY "createdAt" DESC LIMIT ?`)
        .bind(input.ownerId, limit).all<YoutubeOAuthAuditEvent>();
      return result.success === true && Array.isArray(result.results) ? result.results : [];
    },
  };
}
