import { createYoutubePublishD1Store, type YoutubePublishD1Database } from './youtube-publish.d1-store';

/** Uses an isolated local D1 database and synthetic User/Property/reel fixtures only. */
export async function runYoutubePublishD1IntegrationTests(db: YoutubePublishD1Database): Promise<Record<string, boolean>> {
  const suffix = crypto.randomUUID();
  const ownerId = `youtube-publish-owner-${suffix}`;
  const otherOwnerId = `youtube-publish-other-${suffix}`;
  const propertyId = `youtube-publish-property-${suffix}`;
  const assetId = `youtube-publish-reel-${suffix}`;
  const now = new Date().toISOString();
  const store = createYoutubePublishD1Store(db);
  const checks: Record<string, boolean> = {};
  try {
    for (const [id, label] of [[ownerId, 'YouTube publish owner'], [otherOwnerId, 'YouTube publish other owner']] as const) {
      const inserted = await db.prepare(
        'INSERT INTO "User" ("id","fullName","email","updatedAt","passwordHash") VALUES (?,?,?,?,?)'
      ).bind(id, label, `${id}@example.invalid`, now, 'synthetic-only').run();
      if (!inserted.success || inserted.meta?.changes !== 1) throw new Error('Could not seed synthetic publication owner.');
    }
    await db.prepare(`INSERT INTO "Property"
      ("id","title","description","pricePaise","transactionType","address","city","state","country","pincode",
       "bedrooms","bathrooms","area","propertyType","furnishing","securityDepositPaise","ownerId","updatedAt")
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .bind(propertyId, 'Synthetic YouTube publication fixture', 'No real property data',
        150000, 'RENT', 'Test Road', 'Bengaluru', 'Karnataka', 'India', '560001',
        1, 1, 50, 'HOUSE', 'UNFURNISHED', 0, ownerId, now).run();

    await db.prepare(`INSERT INTO "SocialMarketingConsent"
      ("id","propertyId","ownerId","approved","consentVersion","consentedAt","createdAt","updatedAt")
      VALUES (?,?,?,?,?,?,?,?)`)
      .bind(`consent-${suffix}`, propertyId, ownerId, 1, '1.0', now, now, now).run();

    await db.prepare(`INSERT INTO "PropertyGeneratedReel"
      ("id","propertyId","ownerId","objectKey","contentType","byteSize","status","createdAt","updatedAt")
      VALUES (?,?,?,?,?,?,?,?,?)`)
      .bind(assetId, propertyId, ownerId, `generated/${assetId}.mp4`, 'video/mp4', 1024, 'AVAILABLE', now, now).run();

    const asset = await store.findGeneratedReel({ assetId, ownerId });
    checks.ownerCanLoadRegisteredGeneratedReel = asset?.ownerId === ownerId &&
      asset.objectKey === `generated/${assetId}.mp4` && asset.marketingConsentActive;
    checks.otherOwnerCannotLoadGeneratedReel =
      await store.findGeneratedReel({ assetId, ownerId: otherOwnerId }) === null;

    const claims = await Promise.all([
      store.claimAttempt({ assetId, ownerId, attemptId: `attempt-a-${suffix}` }),
      store.claimAttempt({ assetId, ownerId, attemptId: `attempt-b-${suffix}` }),
    ]);
    checks.concurrentClaimsHaveExactlyOneWinner = claims.filter(Boolean).length === 1;

    const winningAttempt = claims[0] ? `attempt-a-${suffix}` : `attempt-b-${suffix}`;
    const losingAttempt = claims[0] ? `attempt-b-${suffix}` : `attempt-a-${suffix}`;
    await store.releasePreUploadAttempt({ assetId, attemptId: losingAttempt });
    const claimRow = await db.prepare(
      'SELECT "id","status" FROM "YoutubePublicationAttempt" WHERE "assetId" = ?'
    ).bind(assetId).first<{ id: string; status: string }>();
    checks.preUploadReleaseCannotDeleteWinningClaim =
      claimRow?.id === winningAttempt && claimRow.status === 'CLAIMED';

    checks.uploadStartedTransitionIsDurable =
      await store.markUploadStarted({ assetId, attemptId: winningAttempt });
    const uploadingAttempt = await db.prepare(
      'SELECT "status" FROM "YoutubePublicationAttempt" WHERE "assetId" = ?'
    ).bind(assetId).first<{ status: string }>();
    checks.uploadStartedStatePersisted = uploadingAttempt?.status === 'UPLOADING';

    checks.providerVideoIdSaved = await store.recordProviderVideoId({
      assetId, attemptId: winningAttempt, videoId: `youtube-${suffix}`,
    });
    const recovery = await store.findReconciliation({ assetId, ownerId, attemptId: winningAttempt });
    checks.ownerScopedRecoveryReturnsProviderId = recovery?.providerVideoId === `youtube-${suffix}`;
    await store.markReconciliationRequired({ assetId, attemptId: winningAttempt });
    const reconciliationRow = await db.prepare(
      'SELECT "status","providerVideoId" FROM "YoutubePublicationAttempt" WHERE "assetId" = ?'
    ).bind(assetId).first<{ status: string; providerVideoId: string | null }>();
    checks.reconciliationStateAndProviderIdPersisted =
      reconciliationRow?.status === 'RECONCILIATION_REQUIRED' &&
      reconciliationRow.providerVideoId === `youtube-${suffix}`;

    // Consent can be revoked while YouTube is processing. The final atomic
    // publication transaction must re-check it rather than trust the earlier read.
    await db.prepare('UPDATE "SocialMarketingConsent" SET "revokedAt" = ? WHERE "propertyId" = ? AND "ownerId" = ?')
      .bind(now, propertyId, ownerId).run();
    checks.revokedConsentDuringUploadBlocksPublication = !(await store.recordConfirmedPublication({
      assetId,
      attemptId: winningAttempt,
      publicationId: `youtube-${suffix}`,
      url: `https://www.youtube.com/watch?v=youtube-${suffix}`,
      publishedAt: new Date(now),
    }));
    await db.prepare('UPDATE "SocialMarketingConsent" SET "revokedAt" = NULL WHERE "propertyId" = ? AND "ownerId" = ?')
      .bind(propertyId, ownerId).run();

    const publicationSaved = await store.recordConfirmedPublication({
      assetId,
      attemptId: winningAttempt,
      publicationId: `youtube-${suffix}`,
      url: `https://www.youtube.com/watch?v=youtube-${suffix}`,
      publishedAt: new Date(now),
    });
    const persisted = await db.prepare(
      'SELECT "youtubePublicationId","youtubeUrl" FROM "PropertyGeneratedReel" WHERE "id" = ?'
    ).bind(assetId).first<{ youtubePublicationId: string | null; youtubeUrl: string | null }>();
    const attempt = await db.prepare(
      'SELECT "status" FROM "YoutubePublicationAttempt" WHERE "assetId" = ?'
    ).bind(assetId).first<{ status: string }>();
    checks.publicationAndAttemptPersistTogether = publicationSaved &&
      persisted?.youtubePublicationId === `youtube-${suffix}` &&
      persisted.youtubeUrl === `https://www.youtube.com/watch?v=youtube-${suffix}` &&
      attempt?.status === 'PUBLISHED';
    checks.ambiguousAttemptCanBeMarkedForReconciliation = reconciliationRow?.status === 'RECONCILIATION_REQUIRED';
    checks.duplicateClaimAfterPublicationRejected =
      !(await store.claimAttempt({ assetId, ownerId, attemptId: `attempt-c-${suffix}` }));

    if (Object.values(checks).some(value => value !== true)) {
      throw new Error(`YouTube publish D1 integration checks failed: ${Object.entries(checks).filter(([, value]) => value !== true).map(([key]) => key).join(', ')}`);
    }
    return checks;
  } finally {
    await db.prepare('DELETE FROM "User" WHERE "id" IN (?,?)').bind(ownerId, otherOwnerId).run().catch(() => undefined);
  }
}
