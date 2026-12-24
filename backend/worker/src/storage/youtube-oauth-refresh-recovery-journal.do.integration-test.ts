import { createYoutubeOAuthRefreshJournalClient, type YoutubeOAuthRefreshJournalNamespace } from './youtube-oauth-refresh-recovery-journal.client';

async function rejectsInvalidOperationLockResponse(
  body: string,
  status = 200,
  expectedMessage = 'Could not read YouTube credential operation lock.',
): Promise<boolean> {
  const fakeNamespace: YoutubeOAuthRefreshJournalNamespace = {
    idFromName: () => 'synthetic-operation-lock',
    get: () => ({
      fetch: async () => new Response(body, {
        status,
        headers: { 'Content-Type': 'application/json' },
      }),
    }),
  };
  try {
    await createYoutubeOAuthRefreshJournalClient(fakeNamespace).getOperationLock({
      ownerId: 'synthetic-owner',
      credentialId: 'synthetic-credential',
    });
    return false;
  } catch (error) {
    return error instanceof Error &&
      error.message === expectedMessage;
  }
}

export async function runYoutubeOAuthRefreshJournalDurableObjectTests(
  namespace: YoutubeOAuthRefreshJournalNamespace,
): Promise<Record<string, boolean>> {
  const suffix = crypto.randomUUID();
  const ownerId = `journal-owner-${suffix}`;
  const credentialId = `journal-credential-${suffix}`;
  const otherOwnerId = `journal-other-owner-${suffix}`;
  const client = createYoutubeOAuthRefreshJournalClient(namespace);
  const now = new Date();
  const envelope = {
    envelopeVersion: 1 as const,
    keyVersion: 'synthetic-v1',
    iv: 'AAAAAAAAAAAAAAAA',
    ciphertext: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
  };
  const operationId = crypto.randomUUID();
  const auditEventId = crypto.randomUUID();
  const record = {
    ownerId, credentialId, operationId, auditEventId,
    expectedEnvelope: envelope, envelope,
    createdAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + 60_000).toISOString(),
  };
  const checks: Record<string, boolean> = {};
  try {
    checks.operationLockStartsUnlocked =
      await client.getOperationLock({ ownerId, credentialId }) === null;
    await client.acquireOperation({ ownerId, credentialId, operationId, operation: 'REFRESH' });
    const acquiredLock = await client.getOperationLock({ ownerId, credentialId });
    checks.operationLockClientReadsValidLock = acquiredLock?.operation === 'REFRESH' &&
      acquiredLock.operationId === operationId && acquiredLock.phase === 'ACQUIRED' &&
      Number.isFinite(Date.parse(acquiredLock.acquiredAt));
    checks.operationLockClientHidesOtherOwner =
      await client.getOperationLock({ ownerId: otherOwnerId, credentialId }) === null;
    let disconnectBlockedByActiveRefreshLock = false;
    try {
      await client.acquireOperation({
        ownerId, credentialId, operationId: crypto.randomUUID(), operation: 'DISCONNECT',
      });
    } catch { disconnectBlockedByActiveRefreshLock = true; }
    checks.activeRefreshLockBlocksDisconnect = disconnectBlockedByActiveRefreshLock &&
      (await client.getOperationLock({ ownerId, credentialId }))?.operation === 'REFRESH';
    await client.markOperationSafeToRelease({ ownerId, credentialId, operationId });
    await client.releaseOperation({ ownerId, credentialId, operationId });
    checks.operationLockClientReadsReleasedLockAsUnlocked =
      await client.getOperationLock({ ownerId, credentialId }) === null;
    checks.operationLockClientRejectsMalformedJson =
      await rejectsInvalidOperationLockResponse(
        'not-json', 200, 'Recovery journal returned an invalid response.',
      );
    checks.operationLockClientRejectsInvalidShape =
      await rejectsInvalidOperationLockResponse(JSON.stringify({
        operation: 'REFRESH', operationId: '', phase: 'ACQUIRED', acquiredAt: 'not-a-date',
      }));
    checks.operationLockClientRejectsServerError =
      await rejectsInvalidOperationLockResponse(JSON.stringify({ error: 'internal details' }), 503);
    await client.acquireOperation({ ownerId, credentialId, operationId, operation: 'REFRESH' });
    await client.savePending(record);
    const pending = await client.getPending({ ownerId, credentialId });
    checks.realDurableObjectPersistsPendingRecord = pending?.operationId === operationId &&
      pending.auditEventId === auditEventId && pending.status === 'PENDING';
    checks.ownerIsolationHidesPendingRecord =
      await client.getPending({ ownerId: otherOwnerId, credentialId }) === null;
    let competingWriteRejected = false;
    try {
      await client.savePending({ ...record, operationId: crypto.randomUUID(), auditEventId: crypto.randomUUID() });
    } catch { competingWriteRejected = true; }
    checks.unresolvedOperationBlocksReplacement = competingWriteRejected;
    let disconnectBlockedByPendingRefresh = false;
    try {
      await client.acquireOperation({
        ownerId, credentialId, operationId: crypto.randomUUID(), operation: 'DISCONNECT',
      });
    } catch { disconnectBlockedByPendingRefresh = true; }
    checks.pendingRefreshJournalBlocksDisconnect = disconnectBlockedByPendingRefresh;
    let orphanedRecoveryBlockedByPresentJournal = false;
    try { await client.beginOrphanedRefreshRevocation({ ownerId, credentialId, operationId }); }
    catch { orphanedRecoveryBlockedByPresentJournal = true; }
    checks.orphanedRefreshRecoveryBlockedWhenJournalExists = orphanedRecoveryBlockedByPresentJournal;
    await client.markOperationRecoveryOnly({ ownerId, credentialId, operationId });
    const recoveryLock = await client.getOperationLock({ ownerId, credentialId });
    checks.exactPendingRefreshCanReconstructRecoveryOnlyLock =
      recoveryLock?.operation === 'REFRESH' && recoveryLock.operationId === operationId &&
      recoveryLock.phase === 'RECOVERY_ONLY';
    let keyRotationBlockedByPendingRecovery = false;
    try {
      await client.acquireOperation({
        ownerId, credentialId, operationId: crypto.randomUUID(), operation: 'KEY_ROTATION',
      });
    } catch { keyRotationBlockedByPendingRecovery = true; }
    checks.pendingRecoveryBlocksKeyRotation = keyRotationBlockedByPendingRecovery;
    await client.complete({ ownerId, credentialId, operationId });
    await client.markOperationSafeToRelease({ ownerId, credentialId, operationId });
    await client.releaseOperation({ ownerId, credentialId, operationId });
    checks.completedOperationIsRemoved =
      await client.getPending({ ownerId, credentialId }) === null &&
      await client.getOperationLock({ ownerId, credentialId }) === null;
    const disconnectOperationId = crypto.randomUUID();
    await client.acquireOperation({
      ownerId, credentialId, operationId: disconnectOperationId, operation: 'DISCONNECT',
    });
    const disconnectLock = await client.getOperationLock({ ownerId, credentialId });
    checks.disconnectOperationLockIsSupported =
      disconnectLock?.operation === 'DISCONNECT' &&
      disconnectLock.operationId === disconnectOperationId && disconnectLock.phase === 'ACQUIRED';
    let competingRefreshBlockedDuringDisconnect = false;
    try {
      await client.acquireOperation({
        ownerId, credentialId, operationId: crypto.randomUUID(), operation: 'REFRESH',
      });
    } catch { competingRefreshBlockedDuringDisconnect = true; }
    checks.disconnectLockBlocksConcurrentRefresh = competingRefreshBlockedDuringDisconnect;
    await client.markOperationSafeToRelease({ ownerId, credentialId, operationId: disconnectOperationId });
    await client.releaseOperation({ ownerId, credentialId, operationId: disconnectOperationId });
    const orphanOperationId = crypto.randomUUID();
    await client.acquireOperation({ ownerId, credentialId, operationId: orphanOperationId, operation: 'REFRESH' });
    await client.beginOrphanedRefreshRevocation({ ownerId, credentialId, operationId: orphanOperationId });
    const orphanLock = await client.getOperationLock({ ownerId, credentialId });
    checks.orphanedRefreshLockCanEnterRevocationOnlyPhase =
      orphanLock?.operation === 'REFRESH' && orphanLock.operationId === orphanOperationId &&
      orphanLock.phase === 'ORPHANED_LOCK_REVOCATION';
    let cannotReenterRefreshJournal = false;
    try {
      await client.savePending({ ...record, operationId: orphanOperationId, auditEventId: crypto.randomUUID() });
    } catch { cannotReenterRefreshJournal = true; }
    checks.orphanedRevocationPhaseCannotWriteNewRefreshJournal = cannotReenterRefreshJournal;
    await client.markOperationSafeToRelease({ ownerId, credentialId, operationId: orphanOperationId });
    await client.releaseOperation({ ownerId, credentialId, operationId: orphanOperationId });
    checks.orphanedRefreshRevocationLockReleasedOnlyAfterExplicitSafeTransition =
      await client.getOperationLock({ ownerId, credentialId }) === null;
    const malformedRejected = await (async () => {
      const id = namespace.idFromName(`rentitease:youtube-oauth-refresh:v1:${credentialId}`);
      const stub = namespace.get(id);
      const response = await stub.fetch(new Request('https://journal.internal/pending', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...record, expectedEnvelope: { ...envelope, iv: 'invalid' } }),
      }));
      return response.status === 400;
    })();
    checks.realDurableObjectRejectsMalformedEncryptedEnvelope = malformedRejected;
    if (Object.values(checks).some((value) => value !== true)) {
      throw new Error(`Durable Object journal checks failed: ${Object.entries(checks).filter(([, value]) => value !== true).map(([name]) => name).join(', ')}`);
    }
    return checks;
  } finally {
    // Best-effort cleanup is scoped to this synthetic credential and operation.
    await client.complete({ ownerId, credentialId, operationId }).catch(() => undefined);
  }
}
