import { runOnePropertyMediaOrphanCleanup } from './property-media-orphan-cleanup.executor';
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
    const recentExpiryIntentId = `recent-expiry-intent-${suffix}`;
    const registeredKey = `properties/${propertyId}/images/${finalizeWinsIntentId}.webp`;
    await intent(cleanupIntentId, 'IMAGE', `properties/${propertyId}/images/${cleanupIntentId}.webp`);
    await intent(retryIntentId, 'IMAGE', `properties/${propertyId}/images/${retryIntentId}.webp`, new Date(now.getTime() + 5 * 60_000).toISOString());
    await intent(finalizeWinsIntentId, 'IMAGE', registeredKey, new Date(now.getTime() + 5 * 60_000).toISOString());
    const alreadyRegisteredKey = `properties/${propertyId}/images/${registeredPendingIntentId}.webp`;
    await intent(registeredPendingIntentId, 'IMAGE', alreadyRegisteredKey);
    await intent(recentExpiryIntentId, 'IMAGE', `properties/${propertyId}/images/${recentExpiryIntentId}.webp`, new Date(now.getTime() - 5 * 60_000).toISOString());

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

    const enqueued = await repo.enqueueExpired({ now: nowIso, graceCutoff, limit: 1, ownerId });
    checks.expiredIntentsEnqueuedAtomically = enqueued === 1;
    checks.cleanupWaitsFullGraceAfterExpiry = await db.prepare('SELECT "id" FROM "PropertyMediaOrphanCleanupJob" WHERE "uploadIntentId"=?')
      .bind(recentExpiryIntentId).first<{ id: string }>() === null &&
      (await db.prepare('SELECT "status" FROM "PropertyMediaUploadIntent" WHERE "id"=?')
        .bind(recentExpiryIntentId).first<{ status: string }>())?.status === 'PENDING';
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

    const duplicateEnqueue = await repo.enqueueExpired({ now: nowIso, graceCutoff, limit: 20, ownerId });
    checks.duplicateEnqueueIsIdempotent = duplicateEnqueue === 0 &&
      await db.prepare('SELECT COUNT(*) AS count FROM "PropertyMediaOrphanCleanupJob" WHERE "uploadIntentId" IN (?,?)')
        .bind(cleanupIntentId, retryIntentId).first<{ count: number }>().then(row => row?.count === 1);

    const leaseOne = new Date(now.getTime() + 60_000).toISOString();
    const claims = await Promise.all([
      repo.claimNext({ workerId: 'cleanup-worker-a', now: nowIso, leaseExpiresAt: leaseOne, uploadIntentId: cleanupIntentId }),
      repo.claimNext({ workerId: 'cleanup-worker-b', now: nowIso, leaseExpiresAt: new Date(now.getTime() + 90_000).toISOString(), uploadIntentId: cleanupIntentId }),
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
    const secondEnqueue = await repo.enqueueExpired({ now: nowIso, graceCutoff, limit: 20, ownerId });
    checks.remainingExpiredIntentCanBeEnqueuedLater = secondEnqueue === 1;

    const retryClaim = await repo.claimNext({
      workerId: 'cleanup-worker-retry', now: nowIso,
      leaseExpiresAt: new Date(now.getTime() + 60_000).toISOString(), uploadIntentId: retryIntentId,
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
      leaseExpiresAt: new Date(now.getTime() + 4 * 60_000).toISOString(), uploadIntentId: retryIntentId,
    }) === null;
    const retryAgain = await repo.claimNext({
      workerId: 'cleanup-worker-after-backoff', now: retryAt,
      leaseExpiresAt: new Date(now.getTime() + 5 * 60_000).toISOString(), uploadIntentId: retryIntentId,
    });
    checks.retryCanResumeAfterBackoff = retryAgain?.id === retryClaim.id;

    // A property deletion cascades its upload intent and media references, but
    // must not erase the no-FK cleanup job or strand the private R2 object.
    const deletedPropertyId = `deleted-${suffix}`;
    const deletedIntentId = `deleted-intent-${suffix}`;
    const deletedObjectKey = `properties/${deletedPropertyId}/images/${deletedIntentId}.webp`;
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
    const deletedPropertyEnqueued = await repo.enqueueExpired({ now: nowIso, graceCutoff, limit: 20, ownerId });
    const deletedPropertyJob = await repo.claimNext({
      workerId: 'cleanup-worker-property-delete', now: nowIso,
      leaseExpiresAt: new Date(now.getTime() + 60_000).toISOString(), uploadIntentId: deletedIntentId,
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
    const earlyDeletedPropertyId = `early-delete-${suffix}`;
    const earlyDeletedIntentId = `early-intent-${suffix}`;
    const earlyDeletedKey = `properties/${earlyDeletedPropertyId}/images/${earlyDeletedIntentId}.webp`;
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
      leaseExpiresAt: new Date(now.getTime() + 60_000).toISOString(), uploadIntentId: earlyDeletedIntentId,
    }) === null;

    // Original owner videos are intentionally excluded until a dedicated,
    // publication-aware retention workflow can prove they are safe to remove.
    const protectedVideoIntentId = `protected-video-intent-${suffix}`;
    const protectedVideoKey = `properties/${propertyId}/original-videos/${protectedVideoIntentId}.mp4`;
    await intent(protectedVideoIntentId, 'ORIGINAL_VIDEO', protectedVideoKey);
    await repo.enqueueExpired({ now: nowIso, graceCutoff, limit: 20, ownerId });
    const protectedVideoIntent = await db.prepare('SELECT "status" FROM "PropertyMediaUploadIntent" WHERE "id"=?')
      .bind(protectedVideoIntentId).first<{ status: string }>();
    const protectedVideoJob = await db.prepare('SELECT "id" FROM "PropertyMediaOrphanCleanupJob" WHERE "uploadIntentId"=?')
      .bind(protectedVideoIntentId).first<{ id: string }>();
    checks.originalVideosAreExcludedFromExpiryCleanup =
      protectedVideoIntent?.status === 'PENDING' && protectedVideoJob === null;

    // Exercise the real executor against local D1 and a mocked R2 bucket only.
    const executorIntentId = `executor-intent-${suffix}`;
    const executorKey = `properties/${propertyId}/images/${executorIntentId}.webp`;
    await intent(executorIntentId, 'IMAGE', executorKey);
    const executorEnqueued = await repo.enqueueExpired({ now: nowIso, graceCutoff, limit: 20, ownerId });
    const deletedKeys: string[] = [];
    const executorResult = await runOnePropertyMediaOrphanCleanup({
      db, workerId: 'cleanup-executor-success', uploadIntentId: executorIntentId, now,
      clock: () => now,
      bucket: { delete: async (key) => { deletedKeys.push(key); } },
    });
    const executorState = await db.prepare('SELECT "status" FROM "PropertyMediaOrphanCleanupJob" WHERE "uploadIntentId"=?')
      .bind(executorIntentId).first<{ status: string }>();
    checks.executorDeletesOnlyExactValidatedKey = executorEnqueued === 1 &&
      executorResult.status === 'completed' && deletedKeys.length === 1 &&
      deletedKeys[0] === executorKey && executorState?.status === 'COMPLETED';

    const failedDeleteIntentId = `executor-fail-intent-${suffix}`;
    const failedDeleteKey = `properties/${propertyId}/images/${failedDeleteIntentId}.webp`;
    await intent(failedDeleteIntentId, 'IMAGE', failedDeleteKey);
    await repo.enqueueExpired({ now: nowIso, graceCutoff, limit: 20, ownerId });
    const failedDeleteResult = await runOnePropertyMediaOrphanCleanup({
      db, workerId: 'cleanup-executor-failure', uploadIntentId: failedDeleteIntentId, now,
      clock: () => now,
      bucket: { delete: async () => { throw new Error('synthetic R2 outage'); } },
    });
    const failedDeleteState = await db.prepare('SELECT "status","lastErrorCode" FROM "PropertyMediaOrphanCleanupJob" WHERE "uploadIntentId"=?')
      .bind(failedDeleteIntentId).first<{ status: string; lastErrorCode: string | null }>();
    checks.executorPersistsRetryOnR2Failure = failedDeleteResult.status === 'retry_scheduled' &&
      failedDeleteState?.status === 'RETRY' && failedDeleteState.lastErrorCode === 'R2_DELETE_UNAVAILABLE';

    const restartIntentId = `executor-restart-intent-${suffix}`;
    const restartKey = `properties/${propertyId}/images/${restartIntentId}.webp`;
    await intent(restartIntentId, 'IMAGE', restartKey);
    await repo.enqueueExpired({ now: nowIso, graceCutoff, limit: 20, ownerId });
    let failCompletionOnce = true;
    const wrapStatement = (statement: ReturnType<PropertyMediaOrphanCleanupDatabase['prepare']>, sql: string) => ({
      bind: (...values: unknown[]) => wrapStatement(statement.bind(...values), sql),
      first: <T>() => statement.first<T>(),
      run: async () => {
        if (failCompletionOnce && sql.includes(`SET "status"='COMPLETED'`)) {
          failCompletionOnce = false;
          throw new Error('synthetic D1 completion outage after R2 delete');
        }
        return statement.run();
      },
    });
    const failCompletionDb: PropertyMediaOrphanCleanupDatabase = {
      prepare: (sql) => wrapStatement(db.prepare(sql), sql),
      batch: (statements) => db.batch(statements),
    };
    const physicallyPresent = new Set<string>([restartKey]);
    let deleteCalls = 0;
    let firstCompletionFailed = false;
    try {
      await runOnePropertyMediaOrphanCleanup({
        db: failCompletionDb, workerId: 'cleanup-executor-restart-a',
        uploadIntentId: restartIntentId, now, clock: () => now,
        bucket: { delete: async (key) => { deleteCalls += 1; physicallyPresent.delete(key); } },
      });
    } catch {
      firstCompletionFailed = true;
    }
    const afterFirstAttempt = await db.prepare('SELECT "status" FROM "PropertyMediaOrphanCleanupJob" WHERE "uploadIntentId"=?')
      .bind(restartIntentId).first<{ status: string }>();
    const restartNow = new Date(now.getTime() + 61_000);
    const resumed = await runOnePropertyMediaOrphanCleanup({
      db, workerId: 'cleanup-executor-restart-b',
      uploadIntentId: restartIntentId, now: restartNow, clock: () => restartNow,
      bucket: { delete: async (key) => { deleteCalls += 1; physicallyPresent.delete(key); } },
    });
    const afterResume = await db.prepare('SELECT "status","attempts" FROM "PropertyMediaOrphanCleanupJob" WHERE "uploadIntentId"=?')
      .bind(restartIntentId).first<{ status: string; attempts: number }>();
    checks.executorRecoversAfterDeleteBeforeD1Completion = firstCompletionFailed &&
      afterFirstAttempt?.status === 'CLAIMED' && resumed.status === 'completed' &&
      afterResume?.status === 'COMPLETED' && afterResume.attempts === 2 &&
      deleteCalls === 2 && !physicallyPresent.has(restartKey);

    const expiredLeaseIntentId = `executor-expired-lease-intent-${suffix}`;
    const expiredLeaseKey = `properties/${propertyId}/images/${expiredLeaseIntentId}.webp`;
    await intent(expiredLeaseIntentId, 'IMAGE', expiredLeaseKey);
    await repo.enqueueExpired({ now: nowIso, graceCutoff, limit: 20, ownerId });
    let cleanupClock = new Date(now);
    let expiredLeaseBeforeDeleteReached = false;
    const expiredLeaseDeletes: string[] = [];
    const expiredLeaseResult = await runOnePropertyMediaOrphanCleanup({
      db, workerId: 'cleanup-executor-expired-lease', uploadIntentId: expiredLeaseIntentId, now,
      clock: () => cleanupClock,
      beforeDelete: async () => {
        expiredLeaseBeforeDeleteReached = true;
        cleanupClock = new Date(now.getTime() + 61_000);
      },
      bucket: { delete: async (key) => { expiredLeaseDeletes.push(key); } },
    });
    checks.expiredLeaseBeforeDeleteHookReached = expiredLeaseBeforeDeleteReached;
    checks.executorRevalidatesLeaseAfterPreDeleteWait = expiredLeaseResult.status === 'lease_lost' &&
      expiredLeaseDeletes.length === 0;

    const reclaimedDuringWaitIntentId = `executor-reclaimed-during-wait-${suffix}`;
    const reclaimedDuringWaitKey = `properties/${propertyId}/images/${reclaimedDuringWaitIntentId}.webp`;
    await intent(reclaimedDuringWaitIntentId, 'IMAGE', reclaimedDuringWaitKey);
    await repo.enqueueExpired({ now: nowIso, graceCutoff, limit: 20, ownerId });
    let reclaimDuringWaitClock = new Date(now);
    let competingClaim: Awaited<ReturnType<typeof repo.claimNext>> = null;
    let reclaimedDuringWaitHookReached = false;
    const reclaimedDuringWaitDeletes: string[] = [];
    const reclaimedDuringWaitResult = await runOnePropertyMediaOrphanCleanup({
      db, workerId: 'cleanup-executor-stale-worker', uploadIntentId: reclaimedDuringWaitIntentId, now,
      clock: () => reclaimDuringWaitClock,
      beforeDelete: async () => {
        reclaimedDuringWaitHookReached = true;
        reclaimDuringWaitClock = new Date(now.getTime() + 61_000);
        competingClaim = await repo.claimNext({
          workerId: 'cleanup-executor-replacement-worker',
          now: reclaimDuringWaitClock.toISOString(),
          leaseExpiresAt: new Date(now.getTime() + 3 * 60_000).toISOString(),
          uploadIntentId: reclaimedDuringWaitIntentId,
        });
      },
      bucket: { delete: async (key) => { reclaimedDuringWaitDeletes.push(key); } },
    });
    checks.reclaimedDuringWaitHookReached = reclaimedDuringWaitHookReached;
    checks.competingWorkerReclaimedLease = competingClaim !== null;
    checks.executorRejectsLeaseReclaimedByAnotherWorker = reclaimedDuringWaitResult.status === 'lease_lost' &&
      competingClaim !== null && reclaimedDuringWaitDeletes.length === 0;

    const referencedIntentId = `executor-referenced-intent-${suffix}`;
    const referencedKey = `properties/${propertyId}/images/${referencedIntentId}.webp`;
    await intent(referencedIntentId, 'IMAGE', referencedKey);
    await repo.enqueueExpired({ now: nowIso, graceCutoff, limit: 20, ownerId });
    await db.prepare('INSERT INTO "PropertyImage" ("id","objectKey","propertyId") VALUES (?,?,?)')
      .bind(`executor-referenced-image-${suffix}`, referencedKey, propertyId).run();
    const shouldNotDelete: string[] = [];
    const referencedResult = await runOnePropertyMediaOrphanCleanup({
      db, workerId: 'cleanup-executor-reference-check', uploadIntentId: referencedIntentId, now,
      clock: () => now,
      bucket: { delete: async (key) => { shouldNotDelete.push(key); } },
    });
    checks.executorRechecksReferencesImmediatelyBeforeDelete = referencedResult.status === 'retry_scheduled' &&
      shouldNotDelete.length === 0;

    if (Object.values(checks).some(value => value !== true)) {
      throw new Error(`Property media orphan cleanup D1 checks failed: ${Object.entries(checks).filter(([, value]) => value !== true).map(([key]) => key).join(', ')}`);
    }
    return checks;
  } finally {
    await db.prepare('DELETE FROM "PropertyMediaOrphanCleanupJob" WHERE "ownerId"=?').bind(ownerId).run().catch(() => undefined);
    await db.prepare('DELETE FROM "User" WHERE "id"=?').bind(ownerId).run().catch(() => undefined);
  }
}
