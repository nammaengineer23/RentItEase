import {
  createPropertyMediaMultipartD1Repository,
  type PropertyMediaMultipartD1Database,
} from './property-media-multipart.d1-repository';

/** Uses only isolated D1 rows. It never creates an R2 multipart upload or contacts R2. */
export async function runPropertyMediaMultipartD1IntegrationTests(
  db: PropertyMediaMultipartD1Database,
): Promise<Record<string, boolean>> {
  const suffix = crypto.randomUUID();
  const now = new Date('2027-01-10T12:00:00.000Z');
  const nowIso = now.toISOString();
  const future = new Date(now.getTime() + 60 * 60_000).toISOString();
  const lease = new Date(now.getTime() + 60_000).toISOString();
  const repo = createPropertyMediaMultipartD1Repository(db);
  const checks: Record<string, boolean> = {};
  let stage = 'fixture setup';
  const ownerId = 'multipart-owner-' + suffix;
  const propertyId = 'multipart-property-' + suffix;
  const create = async (name: string) => {
    const id = name + '-' + suffix;
    await repo.create({
      id, uploadIntentId: 'intent-' + id, r2UploadId: 'r2-' + id,
      propertyId: 'property-' + suffix, ownerId: 'owner-' + suffix,
      mediaKind: 'ORIGINAL_VIDEO', objectKey: 'properties/property-' + suffix + '/original-videos/' + id + '.mp4',
      contentType: 'video/mp4', partSize: 32 * 1024 * 1024, maxBytes: 500 * 1024 * 1024,
      expectedBytes: 500 * 1024 * 1024, expectedPartCount: 16, expiresAt: future, now: nowIso,
    });
    return id;
  };
  try {
    const user = await db.prepare('INSERT INTO "User" ("id","fullName","email","updatedAt","passwordHash") VALUES (?,?,?,?,?)')
      .bind(ownerId, 'Synthetic multipart owner', ownerId + '@example.invalid', nowIso, 'synthetic-only').run();
    if (!user.success || user.meta?.changes !== 1) throw new Error('Could not create synthetic multipart owner.');
    await db.prepare(`INSERT INTO "Property"
      ("id","title","description","pricePaise","transactionType","address","city","state","country","pincode",
       "bedrooms","bathrooms","area","propertyType","furnishing","securityDepositPaise","ownerId","updatedAt")
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .bind(propertyId, 'Synthetic multipart fixture', 'No real property data', 100000, 'RENT',
        'Test Road', 'Bengaluru', 'Karnataka', 'India', '560001', 1, 1, 40,
        'HOUSE', 'UNFURNISHED', 0, ownerId, nowIso).run();

    const createCompletionFixture = async (kind: 'IMAGE' | 'ORIGINAL_VIDEO', label: string) => {
      const id = 'commit-' + label + '-' + suffix;
      const contentType = kind === 'IMAGE' ? 'image/webp' : 'video/mp4';
      const objectKey = kind === 'IMAGE'
        ? `properties/${propertyId}/images/${id}.webp`
        : `properties/${propertyId}/original-videos/${id}.mp4`;
      await db.prepare(`INSERT INTO "PropertyMediaUploadIntent"
        ("id","propertyId","ownerId","objectKey","mediaKind","contentType","status","expiresAt","createdAt")
        VALUES (?,?,?,?,?,?,'PENDING',?,?)`)
        .bind('intent-' + id, propertyId, ownerId, objectKey, kind, contentType, future, nowIso).run();
      await repo.create({
        id, uploadIntentId: 'intent-' + id, r2UploadId: 'r2-' + id,
        propertyId, ownerId, mediaKind: kind, objectKey, contentType,
        partSize: 5 * 1024 * 1024, maxBytes: kind === 'IMAGE' ? 10 * 1024 * 1024 : 500 * 1024 * 1024,
        expectedBytes: 1024, expectedPartCount: 1, expiresAt: future, now: nowIso,
      });
      await repo.transition({ sessionId: id, ownerId, from: ['UPLOADING'], to: 'COMPLETING', now: nowIso });
      const claim = await repo.claimDue({ workerId: 'commit-worker-' + label, now: nowIso, leaseExpiresAt: lease, sessionId: id });
      if (!claim) throw new Error('Could not claim synthetic completion fixture.');
      return { id, workerId: 'commit-worker-' + label, session: claim, objectKey, contentType };
    };

    stage = 'create image completion fixture';
    const completeImage = await createCompletionFixture('IMAGE', 'image');
    stage = 'commit image completion';
    checks.imageAssetIntentAndSessionCommitTogether = await repo.commitCompleted({
      session: completeImage.session, workerId: completeImage.workerId, now: nowIso,
      byteSize: 1024, contentType: completeImage.contentType,
    }) &&
      (await db.prepare('SELECT "id" FROM "PropertyImage" WHERE "objectKey"=?').bind(completeImage.objectKey).first()) !== null &&
      (await db.prepare('SELECT "status" FROM "PropertyMediaUploadIntent" WHERE "id"=?').bind(completeImage.session.uploadIntentId).first<{status:string}>())?.status === 'COMPLETED' &&
      (await repo.findOwned(completeImage.id, ownerId))?.status === 'COMPLETED';

    stage = 'create original-video completion fixture';
    const completeVideo = await createCompletionFixture('ORIGINAL_VIDEO', 'video');
    stage = 'commit original-video completion';
    checks.originalVideoAssetIntentAndSessionCommitTogether = await repo.commitCompleted({
      session: completeVideo.session, workerId: completeVideo.workerId, now: nowIso,
      byteSize: 1024, contentType: completeVideo.contentType,
    }) &&
      (await db.prepare('SELECT "id" FROM "PropertyOriginalVideoAsset" WHERE "uploadIntentId"=?')
        .bind(completeVideo.session.uploadIntentId).first()) !== null &&
      (await db.prepare('SELECT "status" FROM "PropertyMediaUploadIntent" WHERE "id"=?')
        .bind(completeVideo.session.uploadIntentId).first<{status:string}>())?.status === 'COMPLETED' &&
      (await repo.findOwned(completeVideo.id, ownerId))?.status === 'COMPLETED';

    stage = 'create expired-lease fixture';
    const staleFixture = await createCompletionFixture('IMAGE', 'stale');
    await db.prepare('UPDATE "PropertyMediaMultipartSession" SET "leaseExpiresAt"=? WHERE "id"=?')
      .bind(new Date(now.getTime() - 1_000).toISOString(), staleFixture.id).run();
    stage = 'reject expired-lease completion';
    checks.expiredLeaseCannotPartiallyPersistAssetOrIntent = !(await repo.commitCompleted({
      session: staleFixture.session, workerId: staleFixture.workerId, now: nowIso,
      byteSize: 1024, contentType: staleFixture.contentType,
    })) &&
      (await db.prepare('SELECT "id" FROM "PropertyImage" WHERE "objectKey"=?').bind(staleFixture.objectKey).first()) === null &&
      (await db.prepare('SELECT "status" FROM "PropertyMediaUploadIntent" WHERE "id"=?')
        .bind(staleFixture.session.uploadIntentId).first<{status:string}>())?.status === 'PENDING' &&
      (await repo.findOwned(staleFixture.id, ownerId))?.status === 'COMPLETING';

    stage = 'legacy multipart session tests';
    stage = 'legacy create complete session';
    const completeId = await create('complete');
    stage = 'legacy find owned session';
    const owned = await repo.findOwned(completeId, 'owner-' + suffix);
    checks.sessionPersistsAllServerControlledFields = owned?.r2UploadId === 'r2-' + completeId &&
      owned.objectKey.endsWith('/' + completeId + '.mp4') && owned.maxBytes === 500 * 1024 * 1024 &&
      owned.expectedBytes === 500 * 1024 * 1024 && owned.expectedPartCount === 16 && owned.status === 'UPLOADING';
    checks.sessionLookupIsOwnerScoped = await repo.findOwned(completeId, 'different-owner') === null;
    checks.sessionCanBeFoundByUploadIntent = (await repo.findByIntent('intent-' + completeId))?.id === completeId;
    stage = 'legacy owner transition';
    checks.ownerScopedTransitionToCompleting = await repo.transition({
      sessionId: completeId, ownerId: 'owner-' + suffix, from: ['UPLOADING'], to: 'COMPLETING', now: nowIso,
    });
    checks.wrongOwnerCannotTransition = !(await repo.transition({
      sessionId: completeId, ownerId: 'different-owner', from: ['COMPLETING'], to: 'COMPLETED', now: nowIso,
    }));

    stage = 'legacy competing session claims';
    const claims = await Promise.all([
      repo.claimDue({ workerId: 'multipart-worker-a', now: nowIso, leaseExpiresAt: lease, sessionId: completeId }),
      repo.claimDue({ workerId: 'multipart-worker-b', now: nowIso, leaseExpiresAt: lease, sessionId: completeId }),
    ]);
    const claimed = claims.filter(Boolean);
    checks.concurrentRecoveryClaimHasSingleWinner = claimed.length === 1 &&
      claimed[0]?.leaseOwner === 'multipart-worker-a' || claimed.length === 1 && claimed[0]?.leaseOwner === 'multipart-worker-b';
    checks.claimIncrementsAttemptCounter = claimed[0]?.attempts === 1;
    stage = 'legacy mark completed';
    checks.currentLeaseCanComplete = await repo.markCompleted({
      sessionId: completeId, workerId: claimed[0]?.leaseOwner ?? '', now: nowIso,
    });
    checks.completedSessionIsTerminal = (await repo.findOwned(completeId, 'owner-' + suffix))?.status === 'COMPLETED' &&
      !(await repo.markCompleted({ sessionId: completeId, workerId: claimed[0]?.leaseOwner ?? '', now: nowIso }));

    stage = 'legacy stale completion lease';
    const staleCompleteId = await create('stale-complete');
    await repo.transition({ sessionId: staleCompleteId, ownerId: 'owner-' + suffix, from: ['UPLOADING'], to: 'COMPLETING', now: nowIso });
    await repo.claimDue({ workerId: 'stale-complete-worker', now: nowIso, leaseExpiresAt: lease, sessionId: staleCompleteId });
    await db.prepare('UPDATE "PropertyMediaMultipartSession" SET "leaseExpiresAt"=? WHERE "id"=?')
      .bind(new Date(now.getTime() - 1_000).toISOString(), staleCompleteId).run();
    checks.expiredCompletionLeaseCannotCommit = !(await repo.markCompleted({
      sessionId: staleCompleteId, workerId: 'stale-complete-worker', now: nowIso,
    }));

    stage = 'legacy stale abort lease';
    const staleAbortId = await create('stale-abort');
    await repo.transition({ sessionId: staleAbortId, ownerId: 'owner-' + suffix, from: ['UPLOADING'], to: 'ABORTING', now: nowIso });
    await repo.claimDue({ workerId: 'stale-abort-worker', now: nowIso, leaseExpiresAt: lease, sessionId: staleAbortId });
    await db.prepare('UPDATE "PropertyMediaMultipartSession" SET "leaseExpiresAt"=? WHERE "id"=?')
      .bind(new Date(now.getTime() - 1_000).toISOString(), staleAbortId).run();
    checks.expiredAbortLeaseCannotCommit = !(await repo.markAborted({
      sessionId: staleAbortId, workerId: 'stale-abort-worker', now: nowIso,
    }));

    stage = 'legacy stale retry lease';
    const staleRetryId = await create('stale-retry');
    await repo.transition({ sessionId: staleRetryId, ownerId: 'owner-' + suffix, from: ['UPLOADING'], to: 'COMPLETING', now: nowIso });
    await repo.claimDue({ workerId: 'stale-retry-worker', now: nowIso, leaseExpiresAt: lease, sessionId: staleRetryId });
    await db.prepare('UPDATE "PropertyMediaMultipartSession" SET "leaseExpiresAt"=? WHERE "id"=?')
      .bind(new Date(now.getTime() - 1_000).toISOString(), staleRetryId).run();
    checks.expiredLeaseCannotScheduleRetry = !(await repo.scheduleRetry({
      sessionId: staleRetryId, workerId: 'stale-retry-worker', now: nowIso,
      nextAttemptAt: future, errorCode: 'R2_COMPLETE_UNAVAILABLE',
    }));

    stage = 'durable recovery action tests';
    const completeRetryId = await create('complete-retry');
    await repo.transition({ sessionId: completeRetryId, ownerId: 'owner-' + suffix, from: ['UPLOADING'], to: 'COMPLETING', now: nowIso });
    await repo.claimDue({ workerId: 'complete-retry-worker', now: nowIso, leaseExpiresAt: lease, sessionId: completeRetryId });
    checks.completionRetryPersistsExplicitAction = await repo.scheduleRetry({
      sessionId: completeRetryId, workerId: 'complete-retry-worker', now: nowIso,
      nextAttemptAt: future, errorCode: 'R2_COMPLETE_UNAVAILABLE',
    }) && (await db.prepare('SELECT "recoveryAction" FROM "PropertyMediaMultipartSession" WHERE "id"=?')
      .bind(completeRetryId).first<{ recoveryAction: string | null }>())?.recoveryAction === 'COMPLETE';
    await db.prepare('UPDATE "PropertyMediaMultipartSession" SET "nextAttemptAt"=? WHERE "id"=?')
      .bind(nowIso, completeRetryId).run();
    const completionRetryClaim = await repo.claimDue({
      workerId: 'complete-retry-reclaimer', now: nowIso, leaseExpiresAt: lease, sessionId: completeRetryId,
    });
    checks.completionRetryClaimRetainsAction = completionRetryClaim?.recoveryAction === 'COMPLETE';

    const preparedCompletion = completionRetryClaim && await repo.prepareClaimedRecovery({
      sessionId: completeRetryId, workerId: 'complete-retry-reclaimer', now: nowIso,
    });
    checks.claimedCompletionRetryPromotesToCompleting = preparedCompletion?.status === 'COMPLETING' &&
      preparedCompletion.recoveryAction === null;

    const abortRetryId = await create('abort-retry');
    await repo.transition({ sessionId: abortRetryId, ownerId: 'owner-' + suffix, from: ['UPLOADING'], to: 'ABORTING', now: nowIso });
    await repo.claimDue({ workerId: 'abort-retry-worker', now: nowIso, leaseExpiresAt: lease, sessionId: abortRetryId });
    checks.abortRetryPersistsExplicitAction = await repo.scheduleRetry({
      sessionId: abortRetryId, workerId: 'abort-retry-worker', now: nowIso,
      nextAttemptAt: future, errorCode: 'R2_ABORT_UNAVAILABLE',
    }) && (await db.prepare('SELECT "recoveryAction" FROM "PropertyMediaMultipartSession" WHERE "id"=?')
      .bind(abortRetryId).first<{ recoveryAction: string | null }>())?.recoveryAction === 'ABORT';

    await db.prepare('UPDATE "PropertyMediaMultipartSession" SET "nextAttemptAt"=? WHERE "id"=?')
      .bind(nowIso, abortRetryId).run();
    const abortRetryClaim = await repo.claimDue({
      workerId: 'abort-retry-reclaimer', now: nowIso, leaseExpiresAt: lease, sessionId: abortRetryId,
    });
    const preparedAbort = abortRetryClaim && await repo.prepareClaimedRecovery({
      sessionId: abortRetryId, workerId: 'abort-retry-reclaimer', now: nowIso,
    });
    checks.claimedAbortRetryPromotesToAborting = preparedAbort?.status === 'ABORTING' &&
      preparedAbort.recoveryAction === null;

    stage = 'legacy part receipt tests';
    const partSessionId = await create('parts');
    checks.partNumberClaimIsOwnerScopedAndExclusive = await repo.claimPart({
      sessionId: partSessionId, ownerId: 'owner-' + suffix, partNumber: 1,
      claimOwner: 'part-worker-' + suffix, now: nowIso, leaseExpiresAt: lease,
    }) && !(await repo.claimPart({
      sessionId: partSessionId, ownerId: 'owner-' + suffix, partNumber: 1,
      claimOwner: 'competing-worker-' + suffix, now: nowIso, leaseExpiresAt: lease,
    })) && !(await repo.claimPart({
      sessionId: partSessionId, ownerId: 'different-owner', partNumber: 2,
      claimOwner: 'wrong-owner-' + suffix, now: nowIso, leaseExpiresAt: lease,
    }));
    checks.firstPartReceiptIsPersisted = await repo.recordPart({
      sessionId: partSessionId, ownerId: 'owner-' + suffix, claimOwner: 'part-worker-' + suffix,
      partNumber: 1, etag: 'r2-etag-part-1', byteSize: 32 * 1024 * 1024, now: nowIso,
    });
    const partRows = await repo.listParts(partSessionId, 'owner-' + suffix);
    checks.partReceiptsAreOrderedAndOwnerScoped = partRows.length === 1 &&
      partRows[0].partNumber === 1 && partRows[0].etag === 'r2-etag-part-1' &&
      partRows[0].byteSize === 32 * 1024 * 1024 &&
      (await repo.listParts(partSessionId, 'different-owner')).length === 0;
    checks.duplicatePartReceiptRejected = !(await repo.recordPart({
      sessionId: partSessionId, ownerId: 'owner-' + suffix, partNumber: 1,
      etag: 'forged-replay-etag', byteSize: 32 * 1024 * 1024, now: nowIso,
    }));
    checks.nonFinalPartMustMatchFixedPartSize = !(await repo.recordPart({
      sessionId: partSessionId, ownerId: 'owner-' + suffix, partNumber: 2,
      etag: 'short-nonfinal-part', byteSize: 1024, now: nowIso,
    }));
    const finalPartClaimed = await repo.claimPart({
      sessionId: partSessionId, ownerId: 'owner-' + suffix, partNumber: 16,
      claimOwner: 'final-part-worker-' + suffix, now: nowIso, leaseExpiresAt: lease,
    });
    checks.finalPartMustMatchDeclaredRemainder = finalPartClaimed &&
      !(await repo.recordPart({
        sessionId: partSessionId, ownerId: 'owner-' + suffix, claimOwner: 'final-part-worker-' + suffix,
        partNumber: 16, etag: 'short-final-part', byteSize: 19 * 1024 * 1024, now: nowIso,
      }));
    checks.validFinalPartMatchesDeclaredRemainder = await repo.recordPart({
      sessionId: partSessionId, ownerId: 'owner-' + suffix, claimOwner: 'final-part-worker-' + suffix,
      partNumber: 16, etag: 'valid-final-part', byteSize: 20 * 1024 * 1024, now: nowIso,
    });
    checks.partNumberOutsideServerPlanRejected = !(await repo.recordPart({
      sessionId: partSessionId, ownerId: 'owner-' + suffix, partNumber: 17,
      etag: 'out-of-plan-part', byteSize: 1024, now: nowIso,
    }));
    checks.partReceiptCannotBeAddedAfterCompletionStarts = await repo.transition({
      sessionId: partSessionId, ownerId: 'owner-' + suffix,
      from: ['UPLOADING'], to: 'COMPLETING', now: nowIso,
    }) && !(await repo.recordPart({
      sessionId: partSessionId, ownerId: 'owner-' + suffix, partNumber: 2,
      etag: 'late-part', byteSize: 32 * 1024 * 1024, now: nowIso,
    }));

    stage = 'legacy complete part set';
    const completeSetId = 'complete-set-' + suffix;
    await repo.create({
      id: completeSetId, uploadIntentId: 'intent-' + completeSetId, r2UploadId: 'r2-' + completeSetId,
      propertyId: 'property-' + suffix, ownerId: 'owner-' + suffix, mediaKind: 'IMAGE',
      objectKey: 'properties/' + suffix + '/images/' + completeSetId + '.webp',
      contentType: 'image/webp', partSize: 5 * 1024 * 1024, maxBytes: 10 * 1024 * 1024,
      expectedBytes: 6 * 1024 * 1024, expectedPartCount: 2, expiresAt: future, now: nowIso,
    });
    checks.completionRejectsMissingPartReceipts = !(await repo.hasCompletePartSet(completeSetId, 'owner-' + suffix));
    await repo.claimPart({ sessionId: completeSetId, ownerId: 'owner-' + suffix, partNumber: 1,
      claimOwner: 'complete-set-part-1', now: nowIso, leaseExpiresAt: lease });
    await repo.recordPart({ sessionId: completeSetId, ownerId: 'owner-' + suffix, claimOwner: 'complete-set-part-1',
      partNumber: 1, etag: 'etag-1', byteSize: 5 * 1024 * 1024, now: nowIso });
    checks.completionRejectsIncompleteFinalPart = !(await repo.hasCompletePartSet(completeSetId, 'owner-' + suffix));
    await repo.claimPart({ sessionId: completeSetId, ownerId: 'owner-' + suffix, partNumber: 2,
      claimOwner: 'complete-set-part-2', now: nowIso, leaseExpiresAt: lease });
    await repo.recordPart({ sessionId: completeSetId, ownerId: 'owner-' + suffix, claimOwner: 'complete-set-part-2',
      partNumber: 2, etag: 'etag-2', byteSize: 1 * 1024 * 1024, now: nowIso });
    checks.completionAcceptsContiguousPartsWithExactTotal = await repo.hasCompletePartSet(completeSetId, 'owner-' + suffix);
    stage = 'legacy abort state';
    const abortId = await create('abort');
    checks.ownerCanBeginAbort = await repo.transition({
      sessionId: abortId, ownerId: 'owner-' + suffix, from: ['UPLOADING'], to: 'ABORTING', now: nowIso,
    });
    const abortClaim = await repo.claimDue({
      workerId: 'multipart-abort-worker', now: nowIso, leaseExpiresAt: lease, sessionId: abortId,
    });
    checks.abortClaimCanBeDurablyCompleted = abortClaim !== null && await repo.markAborted({
      sessionId: abortId, workerId: 'multipart-abort-worker', now: nowIso,
    });
    checks.abortedSessionCannotBeClaimedAgain = await repo.claimDue({
      workerId: 'multipart-abort-worker-2', now: nowIso,
      leaseExpiresAt: new Date(now.getTime() + 120_000).toISOString(), sessionId: abortId,
    }) === null;

    stage = 'legacy retry state';
    const retryId = await create('retry');
    await repo.transition({
      sessionId: retryId, ownerId: 'owner-' + suffix, from: ['UPLOADING'], to: 'COMPLETING', now: nowIso,
    });
    const retryClaim = await repo.claimDue({
      workerId: 'multipart-retry-worker', now: nowIso, leaseExpiresAt: lease, sessionId: retryId,
    });
    if (!retryClaim) throw new Error('Multipart retry fixture could not be claimed.');
    const retryAt = new Date(now.getTime() + 5 * 60_000).toISOString();
    checks.retryStateAndSafeErrorCodePersist = await repo.scheduleRetry({
      sessionId: retryId, workerId: 'multipart-retry-worker', now: nowIso,
      nextAttemptAt: retryAt, errorCode: 'R2_COMPLETE_UNAVAILABLE',
    });
    const retryState = await repo.findOwned(retryId, 'owner-' + suffix);
    checks.retryReleasesLeaseAndStoresBackoff = retryState?.status === 'FAILED' &&
      retryState.lastErrorCode === 'R2_COMPLETE_UNAVAILABLE' && retryState.leaseOwner === null &&
      retryState.nextAttemptAt === retryAt;
    checks.retryCannotBeClaimedBeforeBackoff = await repo.claimDue({
      workerId: 'multipart-too-early', now: new Date(now.getTime() + 2 * 60_000).toISOString(),
      leaseExpiresAt: new Date(now.getTime() + 3 * 60_000).toISOString(), sessionId: retryId,
    }) === null;
    const retryAgain = await repo.claimDue({
      workerId: 'multipart-after-backoff', now: retryAt,
      leaseExpiresAt: new Date(now.getTime() + 6 * 60_000).toISOString(), sessionId: retryId,
    });
    checks.retryCanBeReclaimedAfterBackoff = retryAgain?.id === retryId;
    checks.invalidErrorCodeRejected = await repo.scheduleRetry({
      sessionId: retryId, workerId: 'multipart-after-backoff', now: retryAt,
      nextAttemptAt: future, errorCode: 'token=secret',
    }).then(() => false, () => true);

    stage = 'legacy expiry recovery';
    const expiredId = await create('expired');
    await db.prepare('UPDATE "PropertyMediaMultipartSession" SET "expiresAt"=? WHERE "id"=?')
      .bind(new Date(now.getTime() - 1_000).toISOString(), expiredId).run();
    const expiredClaim = await repo.claimDue({
      workerId: 'multipart-expiry-worker', now: nowIso,
      leaseExpiresAt: lease, sessionId: expiredId,
    });
    checks.expiredUploadSessionIsAvailableForRecovery = expiredClaim?.id === expiredId;
    const preparedExpired = expiredClaim && await repo.prepareClaimedRecovery({
      sessionId: expiredId, workerId: 'multipart-expiry-worker', now: nowIso,
    });
    checks.expiredUploadIsPromotedToAbort = preparedExpired?.status === 'ABORTING' &&
      preparedExpired.recoveryAction === 'ABORT';

    const activePartLeaseId = await create('active-part-lease');
    await repo.claimPart({
      sessionId: activePartLeaseId, ownerId: 'owner-' + suffix, partNumber: 1,
      claimOwner: 'still-uploading-part', now: nowIso, leaseExpiresAt: future,
    });
    await db.prepare('UPDATE "PropertyMediaMultipartSession" SET "expiresAt"=? WHERE "id"=?')
      .bind(new Date(now.getTime() - 1_000).toISOString(), activePartLeaseId).run();
    checks.expiredSessionWaitsForActivePartLease = await repo.claimDue({
      workerId: 'multipart-expiry-waiter', now: nowIso,
      leaseExpiresAt: lease, sessionId: activePartLeaseId,
    }) === null;

    const manualAbortLeaseId = await create('manual-abort-active-part');
    await repo.claimPart({
      sessionId: manualAbortLeaseId, ownerId: 'owner-' + suffix, partNumber: 1,
      claimOwner: 'manual-abort-active-part-worker', now: nowIso, leaseExpiresAt: future,
    });
    await repo.transition({
      sessionId: manualAbortLeaseId, ownerId: 'owner-' + suffix,
      from: ['UPLOADING'], to: 'ABORTING', now: nowIso,
    });
    checks.manualAbortWaitsForActivePartLease = await repo.claimDue({
      workerId: 'manual-abort-waiter', now: nowIso, leaseExpiresAt: lease, sessionId: manualAbortLeaseId,
    }) === null;
    await db.prepare('UPDATE "PropertyMediaMultipartPartClaim" SET "leaseExpiresAt"=? WHERE "sessionId"=?')
      .bind(new Date(now.getTime() - 1_000).toISOString(), manualAbortLeaseId).run();
    const manualAbortClaim = await repo.claimDue({
      workerId: 'manual-abort-after-part-lease', now: nowIso,
      leaseExpiresAt: lease, sessionId: manualAbortLeaseId,
    });
    checks.manualAbortCanResumeAfterPartLeaseExpires = manualAbortClaim?.id === manualAbortLeaseId;
    checks.invalidPartLimitsRejectedBeforeD1Write = await repo.create({
      id: 'invalid-' + suffix, uploadIntentId: 'invalid-intent-' + suffix, r2UploadId: 'invalid-r2-' + suffix,
      propertyId: 'property-' + suffix, ownerId: 'owner-' + suffix, mediaKind: 'ORIGINAL_VIDEO',
      objectKey: 'properties/property-' + suffix + '/original-videos/invalid.mp4',
      contentType: 'video/mp4', partSize: 1024, maxBytes: 500 * 1024 * 1024, expectedBytes: 5 * 1024 * 1024,
      expectedPartCount: 1, expiresAt: future, now: nowIso,
    }).then(() => false, () => true);
    return checks;
  } catch (error) {
    throw new Error(`Multipart D1 integration stage failed (${stage}): ${error instanceof Error ? error.message : String(error)}`);
  } finally {
    await db.prepare('DELETE FROM "PropertyMediaMultipartSession" WHERE "id" LIKE ?')
      .bind('%-' + suffix).run();
    await db.prepare('DELETE FROM "Property" WHERE "id"=?').bind(propertyId).run();
    await db.prepare('DELETE FROM "User" WHERE "id"=?').bind(ownerId).run();
  }
}
