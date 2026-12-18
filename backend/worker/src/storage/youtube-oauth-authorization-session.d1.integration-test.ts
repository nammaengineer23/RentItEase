import {
  createYoutubeOAuthAuthorizationSessionD1Repository,
  type YoutubeOAuthAuthorizationSessionDatabase,
} from './youtube-oauth-authorization-session.d1-repository';

export async function runYoutubeOAuthAuthorizationSessionD1IntegrationTests(
  db: YoutubeOAuthAuthorizationSessionDatabase,
): Promise<Record<string, boolean>> {
  const suffix = crypto.randomUUID();
  const ownerId = `oauth-session-race-owner-${suffix}`;
  const sessionId = `oauth-session-race-${suffix}`;
  const stateHash = crypto.randomUUID().replace(/-/g, '').padEnd(43, 'A').slice(0, 43);
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
  const repo = createYoutubeOAuthAuthorizationSessionD1Repository(db);
  const checks: Record<string, boolean> = {};
  try {
    const user = await db.prepare('INSERT INTO "User" ("id","fullName","email","updatedAt","passwordHash") VALUES (?,?,?,?,?)')
      .bind(ownerId, 'Synthetic OAuth race owner', `${ownerId}@example.invalid`, now, 'synthetic-only').run();
    if (!user.success || user.meta?.changes !== 1) throw new Error('Could not create synthetic OAuth session owner.');
    checks.sessionCreatedInD1 = await repo.create({
      id: sessionId, ownerId, stateHash,
      verifierEnvelope: { envelopeVersion: 1, keyVersion: 'integration-race-k1', iv: 'R'.repeat(16), ciphertext: 'C'.repeat(32) },
      createdAt: now, expiresAt,
    });
    checks.crossOwnerConsumeRejectedWithoutBurningSession =
      await repo.consume({ stateHash, ownerId: `different-owner-${suffix}`, now }) === null;
    const results = await Promise.all([
      repo.consumeForCallback({ stateHash, now }),
      repo.consumeForCallback({ stateHash, now }),
    ]);
    checks.concurrentD1ConsumeHasExactlyOneWinner =
      results.filter((result) => result !== null).length === 1 &&
      results.filter((result) => result === null).length === 1 &&
      results.find((result) => result !== null)?.ownerId === ownerId;
    checks.replayAfterConcurrentConsumeRejected =
      await repo.consumeForCallback({ stateHash, now: new Date(Date.now() + 1).toISOString() }) === null;
    const persisted = await db.prepare('SELECT "consumedAt" FROM "YouTubeOAuthAuthorizationSession" WHERE "id"=?')
      .bind(sessionId).first<{ consumedAt: string | null }>();
    checks.d1SessionMarkedConsumed = typeof persisted?.consumedAt === 'string';

    const expiredSessionId = `oauth-session-expired-${suffix}`;
    const expiredStateHash = crypto.randomUUID().replace(/-/g, '').padEnd(43, 'B').slice(0, 43);
    const nowMs = Date.parse(now);
    const expiredCreatedAt = new Date(nowMs - 20 * 60 * 1000).toISOString();
    const expiredAt = new Date(nowMs - 10 * 60 * 1000).toISOString();
    checks.expiredSessionCreatedInD1 = await repo.create({
      id: expiredSessionId, ownerId, stateHash: expiredStateHash,
      verifierEnvelope: { envelopeVersion: 1, keyVersion: 'integration-expired-k1', iv: 'E'.repeat(16), ciphertext: 'X'.repeat(32) },
      createdAt: expiredCreatedAt, expiresAt: expiredAt,
    });
    checks.expiredSessionCannotBeConsumed =
      await repo.consumeForCallback({ stateHash: expiredStateHash, now }) === null;
    const consumedExpiredSessionId = `oauth-session-consumed-expired-${suffix}`;
    const consumedExpiredStateHash = crypto.randomUUID().replace(/-/g, '').padEnd(43, 'D').slice(0, 43);
    checks.consumedSessionCreatedInD1 = await repo.create({
      id: consumedExpiredSessionId, ownerId, stateHash: consumedExpiredStateHash,
      verifierEnvelope: { envelopeVersion: 1, keyVersion: 'integration-consumed-k1', iv: 'K'.repeat(16), ciphertext: 'Y'.repeat(32) },
      createdAt: now, expiresAt,
    });
    checks.consumedSessionMarkedConsumed = await repo.consumeForCallback({ stateHash: consumedExpiredStateHash, now }) !== null;
    const cleanupNow = new Date(Date.parse(now) + 20 * 60 * 1000).toISOString();
    const cleanupCount = await repo.deleteExpired({ now: cleanupNow });
    checks.expiredSessionCleanupRemovesOnlyExpiredActiveRows = cleanupCount >= 1 &&
      await db.prepare('SELECT "id" FROM "YouTubeOAuthAuthorizationSession" WHERE "id"=?')
        .bind(expiredSessionId).first<{ id: string }>() === null &&
      await db.prepare('SELECT "id" FROM "YouTubeOAuthAuthorizationSession" WHERE "id"=?')
        .bind(consumedExpiredSessionId).first<{ id: string }>() !== null;
    return checks;
  } finally {
    await db.prepare('DELETE FROM "YouTubeOAuthAuthorizationSession" WHERE "ownerId"=?').bind(ownerId).run();
    await db.prepare('DELETE FROM "User" WHERE "id"=?').bind(ownerId).run();
  }
}
