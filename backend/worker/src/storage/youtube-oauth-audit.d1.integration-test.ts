import { createYoutubeOAuthAuditD1Repository, type YoutubeOAuthAuditD1Database } from './youtube-oauth-audit.d1';

export async function runYoutubeOAuthAuditD1IntegrationTests(db: YoutubeOAuthAuditD1Database): Promise<Record<string, boolean>> {
  const suffix = crypto.randomUUID();
  const ownerId = `yt-audit-owner-${suffix}`;
  const otherOwnerId = `yt-audit-other-${suffix}`;
  const now = new Date().toISOString();
  const repo = createYoutubeOAuthAuditD1Repository(db);
  const checks: Record<string, boolean> = {};
  try {
    for (const [id, label] of [[ownerId, 'YouTube audit owner'], [otherOwnerId, 'YouTube audit other owner']] as const) {
      const inserted = await db.prepare('INSERT INTO "User" ("id","fullName","email","updatedAt","passwordHash") VALUES (?,?,?,?,?)')
        .bind(id, label, `${id}@example.invalid`, now, 'synthetic-only').run();
      if (!inserted.success || inserted.meta?.changes !== 1) throw new Error('Could not seed synthetic YouTube audit owner.');
    }
    checks.ownerEventPersisted = await repo.record({
      id: `yt-audit-event-${suffix}`, ownerId, eventType: 'DISCONNECT_REMOTE_UNAVAILABLE',
      outcome: 'UNAVAILABLE', createdAt: now,
    });
    const ownerEvents = await repo.listForOwner({ ownerId });
    const otherEvents = await repo.listForOwner({ ownerId: otherOwnerId });
    checks.ownerCanReadOwnAuditEvent = ownerEvents.length === 1 &&
      ownerEvents[0].ownerId === ownerId &&
      ownerEvents[0].eventType === 'DISCONNECT_REMOTE_UNAVAILABLE' &&
      ownerEvents[0].outcome === 'UNAVAILABLE';
    checks.otherOwnerCannotReadAuditEvent = otherEvents.length === 0;
    checks.auditRowContainsOnlySafeFields = ownerEvents.length === 1 &&
      Object.keys(ownerEvents[0]).sort().join(',') === 'createdAt,credentialId,eventType,id,outcome,ownerId';
    checks.ownerHistoryLimitApplied = (await repo.listForOwner({ ownerId, limit: 1000 })).length <= 100;
    if (Object.values(checks).some((value) => value !== true)) {
      throw new Error(`YouTube OAuth audit D1 integration checks failed: ${Object.entries(checks).filter(([, value]) => !value).map(([key]) => key).join(', ')}`);
    }
    return checks;
  } finally {
    await db.prepare('DELETE FROM "User" WHERE "id" IN (?,?)').bind(ownerId, otherOwnerId).run().catch(() => undefined);
  }
}
