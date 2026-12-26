import {
  createPropertyMediaOrphanCleanupD1Repository,
  type PropertyMediaOrphanCleanupDatabase,
} from './property-media-orphan-cleanup.d1-repository';

/** Isolated local D1 fixtures only; this suite never calls R2 or deletes stored objects. */
export async function runPropertyMediaOrphanCleanupD1IntegrationTests(
  db: PropertyMediaOrphanCleanupDatabase,
): Promise<Record<string, boolean>> {
  const suffix = crypto.randomUUID();
  const ownerId = `media-cleanup-owner-${suffix}`;
  const propertyId = `media-cleanup-property-${suffix}`;
  const now = new Date('2027-01-05T12:00:00.000Z');
  const nowIso = now.toISOString();
  const oldCreatedAt = new Date(now.getTime() - 60 * 60 * 1000).toISOString();
  const expiredAt = new Date(now.getTime() - 30 * 60 * 1000).toISOString();
  const graceCutoff = new Date(now.getTime() - 10 * 60 * 1000).toISOString();
  const repo = createPropertyMediaOrphanCleanupD1Repository(db);
  const checks: Record<string, boolean> = {};
  const intent = async (id: string, kind: 'IMAGE' | 'ORIGINAL_VIDEO', key: string, expiresAt = expiredAt) => {
    await db.prepare(`INSERT INTO "PropertyMediaUploadIntent"
      ("id","propertyId","ownerId","objectKey","mediaKind","contentType","status","expiresAt","createdAt")
      VALUES (?,?,?,?,?,?,'PENDING',?,?)`)
      .bind(id, propertyId, ownerId, key, kind,
        kind === 'IMAGE' ? 'image/webp' : 'video/mp4', expiresAt, oldCreatedAt).run();
  };
  try {
    const user = await db.prepare('INSERT INTO "User" ("id","fullName","email","updatedAt","passwordHash") VALUES (?,?,?,?,?)')
      .bind(ownerId, 'Synthetic media cleanup owner', `${ownerId}@example.invalid`, nowIso, 'synthetic-only').run();
    if (!user.success || user.meta?.changes !== 1) throw new Error('Could not create synthetic cleanup owner.');
    await db.prepare(`INSERT INTO "Property"
      ("id","title","description","pricePaise","transactionType","address","city","state","country","pincode",
       "bedrooms","bathrooms","area","propertyType","furnishing","securityDepositPaise","ownerId","updatedAt")
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .bind(propertyId, 'Synthetic cleanup fixture', 'No real property data', 100000, 'RENT',
        'Test Road', 'Bengaluru', 'Karnataka', 'India', '560001', 1, 1, 40,
        'HOUSE', 'UNFURNISHED', 0, ownerId, nowIso).run();

    const cleanupIntentId = `cleanup-intent-${suffix}`;
    const retryIntentId = `retry-intent-${suffix}`;
    const finalizeWinsIntentId = `finalize-wins-intent-${suffix}`;
    const registeredPendingIntentId = `registered-pending-intent-${suffix}`;
    const registeredKey = `properties/${propertyId}/images/registered-${suffix}.webp`;
    await intent(cleanupIntentId, 'IMAGE', `properties/${propertyId}/images/orphan-${suffix}.webp`);
    await intent(retryIntentId, 'ORIGINAL_VIDEO', `properties/${propertyId}/original-videos/orphan-${suffix}.mp4`, new Date(now.getTime() + 5 * 60_000).toISOString());
    await intent(finalizeWinsIntentId, 'IMAGE', registeredKey, new Date(now.getTime() + 5 * 60_000).toISOString());
    const alreadyRegisteredKey = `properties/${propertyId}/images/already-registered-${suffix}.webp`;
    await intent(registeredPendingIntentId, 'IMAGE', alreadyRegisteredKey);

    // Model the same atomic finalization outcome as the production D1 batch.
    const finalize = await db.batch([
      db.prepare(`UPDATE "PropertyMediaUploadIntent" SET "status"='COMPLETED',"completedAt"=?
        WHERE "id"=? AND "status"='PENDING' AND julianday("expiresAt")>julianday(?)`)
        .bind(nowIso, finalizeWinsIntentId, nowIso),
      db.prepare(`INSERT INTO "PropertyImage" ("id","objectKey","propertyId") 
        SELECT ?,?,? WHERE EXISTS (
          SELECT 1 FROM "PropertyMediaUploadIntent" WHERE "id"=? AND "status"='COMPLETED'
        )`).bind(`registered-image-${suffix}`, registeredKey, propertyId, finalizeWinsIntentId),
    ]);
    checks.finalizationCanWinBeforeCleanup = finalize.every(x => x.success) &&
      finalize[0].meta?.changes === 1 && finalize[1].meta?.changes === 1;
    await db.prepare('INSERT INTO "PropertyImage" ("id","objectKey","propertyId") VALUES (?,?,?)')
      .bind(`already-registered-image-${suffix}`, alreadyRegisteredKey, propertyId).run();

    const enqueued = await repo.enqueueExpired({ now: nowIso, graceCutoff, limit: 1 });
    checks.expiredIntentsEnqueuedAtomically = enqueued === 1;
    const statusAfterExpiry = await db.prepare('SELECT "status" FROM "PropertyMediaUploadIntent" WHERE "id"=?')
      .bind(cleanupIntentId).first<{ status: string }>();
    checks.cleanupWinnerMakesFinalizationLose = statusAfterExpiry?.status === 'EXPIRED' &&
      (await db.prepare(`UPDATE "PropertyMediaUploadIntent" SET "status"='COMPLETED'
        WHERE "id"=? AND "status"='PENDING'`).bind(cleanupIntentId).run()).meta?.changes === 0;
    checks.registeredMediaNeverQueued = await db.prepare(
      'SELECT "id" FROM "PropertyMediaOrphanCleanupJob" WHERE "uploadIntentId"=?'
    ).bind(registeredPendingIntentId).first<{ id: string }>() === null &&
      (await db.prepare('SELECT "status" FROM "PropertyMediaUploadIntent" WHERE "id"=?')
        .bind(registeredPendingIntentId).first<{ status: string }>())?.status === 'PENDING';

    const duplicateEnqueue = await repo.enqueueExpired({ now: nowIso, graceCutoff, limit: 20 });
    checks.duplicateEnqueueIsIdempotent = duplicateEnqueue === 0 &&
      await db.prepare('SELECT COUNT(*) AS count FROM "PropertyMediaOrphanCleanupJob" WHERE "uploadIntentId" IN (?,?)')
        .bind(cleanupIntentId, retryIntentId).first<{ count: number }>().then(row => row?.count === 1);

    const leaseOne = new Date(now.getTime() + 60_000).toISOString();
    const claims = await Promise.all([
      repo.claimNext({ workerId: 'cleanup-worker-a', now: nowIso, leaseExpiresAt: leaseOne }),
      repo.claimNext({ workerId: 'cleanup-worker-b', now: nowIso, leaseExpiresAt: new Date(now.getTime() + 90_000).toISOString() }),
    ]);
    checks.concurrentClaimHasSingleWinner = claims.filter(Boolean).length === 1;
    const first = claims.find((claim) => claim !== null);
    if (!first) throw new Error('No cleanup job was claimed.');
    checks.claimedJobHasExactUnreferencedIdentity = first.uploadIntentId === cleanupIntentId &&
      await repo.isStillUnreferenced({ job: first, now: nowIso });
    checks.nonCanonicalObjectKeyRejected = !(await repo.isStillUnreferenced({
      job: { ...first, objectKey: `properties/${propertyId}/images/unrelated-object.webp` }, now: nowIso,
    }));

    const reclaimNow = new Date(now.getTime() + 2 * 60_000).toISOString();
    const leaseTwo = new Date(now.getTime() + 5 * 60_000).toISOString();
    const reclaimed = await repo.claimNext({ workerId: 'cleanup-worker-a', now: reclaimNow, leaseExpiresAt: leaseTwo });
    checks.expiredLeaseCanBeReclaimed = reclaimed?.id === first.id && reclaimed.attempts === first.attempts + 1;
    checks.oldWorkerLeaseCannotCompleteNewClaim = !(await repo.markCompleted({
      jobId: first.id, workerId: first.leaseOwner, leaseExpiresAt: first.leaseExpiresAt, now: reclaimNow,
    }));
    checks.newLeaseCanComplete = reclaimed !== null && await repo.markCompleted({
      jobId: reclaimed.id, workerId: reclaimed.leaseOwner, leaseExpiresAt: reclaimed.leaseExpiresAt, now: reclaimNow,
    });
    const completed = await db.prepare('SELECT "status","attempts" FROM "PropertyMediaOrphanCleanupJob" WHERE "id"=?')
      .bind(first.id).first<{ status: string; attempts: number }>();
    checks.completionIsDurableAndAttemptCounted = completed?.status === 'COMPLETED' && completed.attempts === 2;

    await db.prepare(`UPDATE "PropertyMediaUploadIntent" SET "expiresAt"=? WHERE "id"=? AND "status"='PENDING'`)
      .bind(expiredAt, retryIntentId).run();
    const secondEnqueue = await repo.enqueueExpired({ now: nowIso, graceCutoff, limit: 20 });
    checks.remainingExpiredIntentCanBeEnqueuedLater = secondEnqueue === 1;

    const retryClaim = await repo.claimNext({
      workerId: 'cleanup-worker-retry', now: nowIso,
      leaseExpiresAt: new Date(now.getTime() + 60_000).toISOString(),
    });
    if (!retryClaim) throw new Error('Retry fixture was not claimable.');
    const retryAt = new Date(now.getTime() + 3 * 60_000).toISOString();
    checks.retryPersistsWithoutCompleting = await repo.scheduleRetry({
      jobId: retryClaim.id, workerId: retryClaim.leaseOwner, leaseExpiresAt: retryClaim.leaseExpiresAt,
      now: nowIso, availableAt: retryAt, errorCode: 'R2_DELETE_UNAVAILABLE',
    });
    const retryRow = await db.prepare('SELECT "status","lastErrorCode","leaseOwner" FROM "PropertyMediaOrphanCleanupJob" WHERE "id"=?')
      .bind(retryClaim.id).first<{ status: string; lastErrorCode: string | null; leaseOwner: string | null }>();
    checks.retryStateIsDurableAndLeaseReleased = retryRow?.status === 'RETRY' &&
      retryRow.lastErrorCode === 'R2_DELETE_UNAVAILABLE' && retryRow.leaseOwner === null;
    checks.retryCannotBeClaimedBeforeBackoff = await repo.claimNext({
      workerId: 'cleanup-worker-too-early', now: new Date(now.getTime() + 2 * 60_000).toISOString(),
      leaseExpiresAt: new Date(now.getTime() + 4 * 60_000).toISOString(),
    }) === null;
    const retryAgain = await repo.claimNext({
      workerId: 'cleanup-worker-after-backoff', now: retryAt,
      leaseExpiresAt: new Date(now.getTime() + 5 * 60_000).toISOString(),
    });
    checks.retryCanResumeAfterBackoff = retryAgain?.id === retryClaim.id;

    // A property deletion cascades its upload intent and media references, but
    // must not erase the no-FK cleanup job or strand the private R2 object.
    const deletedPropertyId = `media-cleanup-deleted-property-${suffix}`;
    const deletedIntentId = `media-cleanup-deleted-intent-${suffix}`;
    const deletedObjectKey = `properties/${deletedPropertyId}/images/deleted-property-${suffix}.webp`;
    await db.prepare(`INSERT INTO "Property"
      ("id","title","description","pricePaise","transactionType","address","city","state","country","pincode",
       "bedrooms","bathrooms","area","propertyType","furnishing","securityDepositPaise","ownerId","updatedAt")
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .bind(deletedPropertyId, 'Synthetic property deletion fixture', 'No real property data', 100000, 'RENT',
        'Test Road', 'Bengaluru', 'Karnataka', 'India', '560001', 1, 1, 40,
        'HOUSE', 'UNFURNISHED', 0, ownerId, nowIso).run();
    await db.prepare(`INSERT INTO "PropertyMediaUploadIntent"
      ("id","propertyId","ownerId","objectKey","mediaKind","contentType","status","expiresAt","createdAt")
      VALUES (?,?,?,?,?,'image/webp','PENDING',?,?)`)
      .bind(deletedIntentId, deletedPropertyId, ownerId, deletedObjectKey, 'IMAGE', expiredAt, oldCreatedAt).run();
    const deletedPropertyEnqueued = await repo.enqueueExpired({ now: nowIso, graceCutoff, limit: 20 });
    const deletedPropertyJob = await repo.claimNext({
      workerId: 'cleanup-worker-property-delete', now: nowIso,
      leaseExpiresAt: new Date(now.getTime() + 60_000).toISOString(),
    });
    await db.prepare('DELETE FROM "Property" WHERE "id"=?').bind(deletedPropertyId).run();
    checks.propertyCascadePreservesCleanupJob = deletedPropertyEnqueued === 1 &&
      deletedPropertyJob?.uploadIntentId === deletedIntentId &&
      await db.prepare('SELECT "id" FROM "PropertyMediaOrphanCleanupJob" WHERE "uploadIntentId"=?')
        .bind(deletedIntentId).first<{ id: string }>() !== null;
    checks.deletedPropertyIntentCanStillBeSafelyCleaned = deletedPropertyJob !== null &&
      await repo.isStillUnreferenced({ job: deletedPropertyJob, now: nowIso });

    // A property may be deleted before a pending presigned PUT expires and before
    // the scheduled expiry sweep sees its intent. The DELETE trigger must preserve
    // a durable job but delay it until expiry plus the grace window.
    const earlyDeletedPropertyId = `media-cleanup-early-delete-property-${suffix}`;
    const earlyDeletedIntentId = `media-cleanup-early-delete-intent-${suffix}`;
    const earlyDeletedKey = `properties/${earlyDeletedPropertyId}/images/pending-delete-${suffix}.webp`;
    const stillValidExpiry = new Date(now.getTime() + 5 * 60_000).toISOString();
    await db.prepare(`INSERT INTO "Property"
      ("id","title","description","pricePaise","transactionType","address","city","state","country","pincode",
       "bedrooms","bathrooms","area","propertyType","furnishing","securityDepositPaise","ownerId","updatedAt")
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .bind(earlyDeletedPropertyId, 'Synthetic early deletion fixture', 'No real property data', 100000, 'RENT',
        'Test Road', 'Bengaluru', 'Karnataka', 'India', '560001', 1, 1, 40,
        'HOUSE', 'UNFURNISHED', 0, ownerId, nowIso).run();
    await db.prepare(`INSERT INTO "PropertyMediaUploadIntent"
      ("id","propertyId","ownerId","objectKey","mediaKind","contentType","status","expiresAt","createdAt")
      VALUES (?,?,?,?,?,'image/webp','PENDING',?,?)`)
      .bind(earlyDeletedIntentId, earlyDeletedPropertyId, ownerId, earlyDeletedKey, 'IMAGE', stillValidExpiry, nowIso).run();
    await db.prepare('DELETE FROM "Property" WHERE "id"=?').bind(earlyDeletedPropertyId).run();
    const earlyDeleteJob = await db.prepare(`SELECT "status","availableAt" FROM "PropertyMediaOrphanCleanupJob"
      WHERE "uploadIntentId"=?`).bind(earlyDeletedIntentId)
      .first<{ status: string; availableAt: string }>();
    checks.pendingIntentDeleteCreatesDurableCleanupJob = earlyDeleteJob?.status === 'PENDING';
    checks.pendingDeleteCleanupWaitsUntilExpiryGrace = earlyDeleteJob !== null &&
      Date.parse(earlyDeleteJob.availableAt) >= Date.parse(stillValidExpiry) + 10 * 60_000;
    checks.pendingDeleteJobCannotBeClaimedEarly = await repo.claimNext({
      workerId: 'cleanup-worker-early-delete', now: nowIso,
      leaseExpiresAt: new Date(now.getTime() + 60_000).toISOString(),
    }) === null;

    if (Object.values(checks).some(value => value !== true)) {
      throw new Error(`Property media orphan cleanup D1 checks failed: ${Object.entries(checks).filter(([, value]) => value !== true).map(([key]) => key).join(', ')}`);
    }
    return checks;
  } finally {
    await db.prepare('DELETE FROM "PropertyMediaOrphanCleanupJob" WHERE "ownerId"=?').bind(ownerId).run().catch(() => undefined);
    await db.prepare('DELETE FROM "User" WHERE "id"=?').bind(ownerId).run().catch(() => undefined);
  }
}
