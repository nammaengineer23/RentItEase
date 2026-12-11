import { createYoutubeOAuthAuditD1Repository, type YoutubeOAuthAuditD1Database, type YoutubeOAuthAuditEventType, type YoutubeOAuthAuditOutcome } from './youtube-oauth-audit.d1';

/** Audit failures are surfaced to callers; never silently report an audited lifecycle operation as complete. */
export async function recordYoutubeOAuthAuditEvent(input: {
  db: YoutubeOAuthAuditD1Database;
  ownerId: string;
  credentialId?: string | null;
  eventType: YoutubeOAuthAuditEventType;
  outcome: YoutubeOAuthAuditOutcome;
  createdAt: string;
}): Promise<void> {
  const saved = await createYoutubeOAuthAuditD1Repository(input.db).record({
    id: crypto.randomUUID(),
    ownerId: input.ownerId,
    credentialId: input.credentialId ?? null,
    eventType: input.eventType,
    outcome: input.outcome,
    createdAt: input.createdAt,
  });
  if (!saved) throw new Error('YouTube OAuth lifecycle audit could not be persisted.');
}
