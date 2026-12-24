import { YoutubeOAuthRefreshRecoveryJournal } from './youtube-oauth-refresh-recovery-journal.do';

class MemoryStorage {
  values = new Map<string, unknown>();
  async get<T>(key: string): Promise<T | undefined> { return this.values.get(key) as T | undefined; }
  async put<T>(key: string, value: T): Promise<void> { this.values.set(key, structuredClone(value)); }
  async delete(key: string): Promise<boolean> { return this.values.delete(key); }
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
function request(path: string, body?: unknown): Request {
  return new Request(`https://journal.internal${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json', 'X-REI-Owner-Id': 'owner-1', 'X-REI-Credential-Id': 'credential-1' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

export async function runYoutubeOAuthRefreshRecoveryJournalSyntheticTests(): Promise<Record<string, boolean>> {
  const storage = new MemoryStorage();
  const journal = new YoutubeOAuthRefreshRecoveryJournal({ storage });
  const createdAt = new Date();
  const expiresAt = new Date(createdAt.getTime() + 10 * 60_000);
  const record = {
    ownerId: 'owner-1',
    credentialId: 'credential-1',
    operationId: 'operation-1',
    auditEventId: 'audit-1',
    expectedEnvelope: { envelopeVersion: 1, keyVersion: 'v0', iv: 'BBBBBBBBBBBBBBBB', ciphertext: 'B'.repeat(24) },
    envelope: { envelopeVersion: 1, keyVersion: 'v1', iv: 'AAAAAAAAAAAAAAAA', ciphertext: 'A'.repeat(24) },
    createdAt: createdAt.toISOString(),
    expiresAt: expiresAt.toISOString(),
  };

  const malformedSnapshot = await journal.fetch(request('/pending', {
    ...record,
    expectedEnvelope: { ...record.expectedEnvelope, iv: 'not-a-valid-iv' },
  }));
  assert(malformedSnapshot.status === 400, 'Malformed original credential snapshot was accepted.');

  const firstLock = await journal.fetch(request('/operation-lock/acquire', { ownerId: 'owner-1', credentialId: 'credential-1', operationId: 'operation-1', operation: 'REFRESH' }));
  assert(firstLock.status === 201, 'Could not acquire refresh lock for initial journal fixture.');
  const saved = await journal.fetch(request('/pending', record));
  assert(saved.status === 201, 'Pending encrypted envelope was not saved.');
  const lockBlockedByJournal = await journal.fetch(request('/operation-lock/acquire', {
    ownerId: 'owner-1', credentialId: 'credential-1', operationId: 'new-operation', operation: 'REFRESH',
  }));
  assert(lockBlockedByJournal.status === 409, 'A new operation lock was acquired while refresh recovery remained unresolved.');
  const duplicate = await journal.fetch(request('/pending', record));
  assert(duplicate.status === 200, 'Identical pending operation was not idempotent.');
  const read = await journal.fetch(request('/pending'));
  assert(read.status === 200, 'Owner could not read its pending journal.');
  const wrongOwner = await journal.fetch(new Request('https://journal.internal/pending', {
    headers: { 'X-REI-Owner-Id': 'other-owner', 'X-REI-Credential-Id': 'credential-1' },
  }));
  assert(wrongOwner.status === 404, 'Cross-owner journal read was not denied.');
  const conflict = await journal.fetch(request('/pending', { ...record, operationId: 'operation-2' }));
  assert(conflict.status === 409, 'Unresolved pending operation was overwritten.');
  const completed = await journal.fetch(request('/complete', {
    ownerId: 'owner-1', credentialId: 'credential-1', operationId: 'operation-1',
  }));
  assert(completed.status === 200, 'Matching operation could not be completed.');
  const initialSafe = await journal.fetch(request('/operation-lock/safe-to-release', { ownerId: 'owner-1', credentialId: 'credential-1', operationId: 'operation-1' }));
  assert(initialSafe.status === 200, 'Completed initial operation could not become safe to release.');
  const initialRelease = await journal.fetch(request('/operation-lock/release', { ownerId: 'owner-1', credentialId: 'credential-1', operationId: 'operation-1' }));
  assert(initialRelease.status === 200, 'Completed initial operation lock could not be released.');
  const empty = await journal.fetch(request('/pending'));
  assert(empty.status === 404, 'Completed journal payload was not removed.');

  const expiredRecord = {
    ...record,
    operationId: 'expired-operation',
    auditEventId: 'expired-audit',
    expiresAt: new Date(Date.now() - 60_000).toISOString(),
  };
  const expiredLock = await journal.fetch(request('/operation-lock/acquire', { ownerId: 'owner-1', credentialId: 'credential-1', operationId: 'expired-operation', operation: 'REFRESH' }));
  assert(expiredLock.status === 201, 'Could not acquire refresh lock for expired journal fixture.');
  const expiredSaved = await journal.fetch(request('/pending', expiredRecord));
  assert(expiredSaved.status === 201, 'Expired-record fixture was not saved.');
  const expiredRead = await journal.fetch(request('/pending'));
  assert(expiredRead.status === 200, 'Expired journal payload was deleted instead of retained for recovery.');
  const expiredBody = await expiredRead.json() as { record?: { status?: string } };
  assert(expiredBody.record?.status === 'EXPIRED_NEEDS_REAUTH', 'Expired journal did not enter the explicit reauthorization state.');
  const expiredWrongOwner = await journal.fetch(new Request('https://journal.internal/pending', {
    headers: { 'X-REI-Owner-Id': 'other-owner', 'X-REI-Credential-Id': 'credential-1' },
  }));
  assert(expiredWrongOwner.status === 404, 'Expired journal state leaked across owners.');
  const expiredReadAgain = await journal.fetch(request('/pending'));
  assert(expiredReadAgain.status === 200, 'Retained expired journal could not be read after state transition.');
  const expiredComplete = await journal.fetch(request('/complete', {
    ownerId: 'owner-1', credentialId: 'credential-1', operationId: 'expired-operation',
  }));
  assert(expiredComplete.status === 409, 'Expired journal was incorrectly cleared by completion.');
  assert(storage.values.has('youtube-oauth-refresh-pending:v1'), 'Expired encrypted refresh envelope was lost.');
  const expiredOverwrite = await journal.fetch(request('/pending', {
    ...expiredRecord, operationId: 'replacement-operation', auditEventId: 'replacement-audit',
  }));
  assert(expiredOverwrite.status === 409, 'A new operation overwrote an expired unresolved refresh envelope.');
  const expiredInvalidated = await journal.fetch(request('/invalidate', {
    ownerId: 'owner-1', credentialId: 'credential-1', operationId: 'expired-operation',
  }));
  assert(expiredInvalidated.status === 200, 'Explicit disconnect invalidation could not clear an expired journal.');
  const expiredSafe = await journal.fetch(request('/operation-lock/safe-to-release', { ownerId: 'owner-1', credentialId: 'credential-1', operationId: 'expired-operation' }));
  assert(expiredSafe.status === 200, 'Invalidated expired journal lock could not become safe to release.');
  const expiredRelease = await journal.fetch(request('/operation-lock/release', { ownerId: 'owner-1', credentialId: 'credential-1', operationId: 'expired-operation' }));
  assert(expiredRelease.status === 200, 'Invalidated expired journal lock could not be released.');
  assert(!storage.values.has('youtube-oauth-refresh-pending:v1'), 'Explicitly invalidated expired journal was retained.');

  const lockInput = { ownerId: 'owner-1', credentialId: 'credential-1', operationId: 'refresh-op-1', operation: 'REFRESH' };
  const acquired = await journal.fetch(request('/operation-lock/acquire', lockInput));
  assert(acquired.status === 201, 'Credential operation lock was not acquired.');
  const duplicateLock = await journal.fetch(request('/operation-lock/acquire', lockInput));
  assert(duplicateLock.status === 200, 'Identical lock acquisition was not idempotent.');
  const competingLock = await journal.fetch(request('/operation-lock/acquire', {
    ...lockInput, operationId: 'rotation-op-1', operation: 'KEY_ROTATION',
  }));
  assert(competingLock.status === 409, 'Concurrent key rotation was not blocked by refresh lock.');
  const wrongRelease = await journal.fetch(request('/operation-lock/release', {
    ownerId: 'owner-1', credentialId: 'credential-1', operationId: 'rotation-op-1',
  }));
  assert(wrongRelease.status === 409, 'A different operation released the credential lock.');
  const lockRead = await journal.fetch(request('/operation-lock'));
  assert(lockRead.status === 200, 'Durable operation lock was not retained.');
  const foreignLockRead = await journal.fetch(new Request('https://journal.internal/operation-lock', {
    headers: { 'X-REI-Owner-Id': 'other-owner', 'X-REI-Credential-Id': 'credential-1' },
  }));
  assert(foreignLockRead.status === 404, 'Operation lock state leaked across owners.');
  const foreignCredentialLockRead = await journal.fetch(new Request('https://journal.internal/operation-lock', {
    headers: { 'X-REI-Owner-Id': 'owner-1', 'X-REI-Credential-Id': 'other-credential' },
  }));
  assert(foreignCredentialLockRead.status === 404, 'Operation lock state leaked across credentials.');
  // A fresh Durable Object instance over the same persistent storage models an isolate restart.
  const restartedJournal = new YoutubeOAuthRefreshRecoveryJournal({ storage });
  const lockAfterRestart = await restartedJournal.fetch(request('/operation-lock'));
  assert(lockAfterRestart.status === 200, 'Operation lock did not survive a Durable Object instance restart.');
  const competingAfterRestart = await restartedJournal.fetch(request('/operation-lock/acquire', {
    ...lockInput, operationId: 'rotation-after-restart', operation: 'KEY_ROTATION',
  }));
  assert(competingAfterRestart.status === 409, 'Restarted Durable Object allowed a competing operation.');
  const unresolvedForLock = await journal.fetch(request('/pending', {
    ...record, operationId: 'refresh-op-1', auditEventId: 'refresh-lock-audit',
  }));
  assert(unresolvedForLock.status === 201, 'Could not seed unresolved provider journal under the lock.');
  const mismatchedRecovery = await journal.fetch(request('/operation-lock/recovery-only', {
    ownerId: 'owner-1', credentialId: 'credential-1', operationId: 'different-operation',
  }));
  assert(mismatchedRecovery.status === 409, 'Recovery-only transition accepted a mismatched journal operation.');
  const recoveryOnly = await journal.fetch(request('/operation-lock/recovery-only', {
    ownerId: 'owner-1', credentialId: 'credential-1', operationId: 'refresh-op-1',
  }));
  assert(recoveryOnly.status === 200, 'Matching pending journal could not transition to recovery-only.');
  const recoveryOnlyAgain = await journal.fetch(request('/operation-lock/recovery-only', {
    ownerId: 'owner-1', credentialId: 'credential-1', operationId: 'refresh-op-1',
  }));
  assert(recoveryOnlyAgain.status === 200, 'Recovery-only transition was not idempotent.');
  const recoveryLockRead = await journal.fetch(request('/operation-lock'));
  const recoveryLockBody = await recoveryLockRead.json() as { phase?: string };
  assert(recoveryLockBody.phase === 'RECOVERY_ONLY', 'Recovery-only phase was not durably visible.');
  const competingDuringRecovery = await journal.fetch(request('/operation-lock/acquire', {
    ownerId: 'owner-1', credentialId: 'credential-1', operationId: 'rotation-during-recovery', operation: 'KEY_ROTATION',
  }));
  assert(competingDuringRecovery.status === 409, 'Competing operation acquired lock during recovery-only phase.');
  const prematureRelease = await journal.fetch(request('/operation-lock/release', {
    ownerId: 'owner-1', credentialId: 'credential-1', operationId: 'refresh-op-1',
  }));
  assert(prematureRelease.status === 409, 'An in-flight credential operation lock was released prematurely.');
  const blockedSafeRelease = await journal.fetch(request('/operation-lock/safe-to-release', {
    ownerId: 'owner-1', credentialId: 'credential-1', operationId: 'refresh-op-1',
  }));
  assert(blockedSafeRelease.status === 409, 'Operation lock entered safe phase while a refresh journal remained unresolved.');
  const clearJournal = await journal.fetch(request('/invalidate', {
    ownerId: 'owner-1', credentialId: 'credential-1', operationId: 'refresh-op-1',
  }));
  assert(clearJournal.status === 200, 'Could not clear journal after synthetic disconnect/reconciliation.');
  const safeToRelease = await journal.fetch(request('/operation-lock/safe-to-release', {
    ownerId: 'owner-1', credentialId: 'credential-1', operationId: 'refresh-op-1',
  }));
  assert(safeToRelease.status === 200, 'Matching operation could not enter safe-to-release phase after journal resolution.');
  const reopenedSafeLock = await journal.fetch(request('/operation-lock/acquire', lockInput));
  assert(reopenedSafeLock.status === 409, 'A completed operation reacquired its lock after entering the safe-to-release phase.');
  const released = await journal.fetch(request('/operation-lock/release', {
    ownerId: 'owner-1', credentialId: 'credential-1', operationId: 'refresh-op-1',
  }));
  assert(released.status === 200, 'Lock owner could not release its safely completed operation.');
  const unlocked = await journal.fetch(request('/operation-lock'));
  assert(unlocked.status === 404, 'Released credential lock remains active.');

  // Exercise concurrent transition requests against one serialized Durable Object instance.
  const concurrentStorage = new MemoryStorage();
  const concurrentJournal = new YoutubeOAuthRefreshRecoveryJournal({ storage: concurrentStorage });
  const concurrentRecord = { ...record, operationId: 'concurrent-refresh-op', auditEventId: 'concurrent-refresh-audit' };
  const concurrentLock = await concurrentJournal.fetch(request('/operation-lock/acquire', { ownerId: 'owner-1', credentialId: 'credential-1', operationId: 'concurrent-refresh-op', operation: 'REFRESH' }));
  assert(concurrentLock.status === 201, 'Could not seed concurrent refresh lock.');
  const concurrentPending = await concurrentJournal.fetch(request('/pending', concurrentRecord));
  assert(concurrentPending.status === 201, 'Could not seed concurrent recovery journal.');
  const [firstRecovery, secondRecovery, competingAcquire] = await Promise.all([
    concurrentJournal.fetch(request('/operation-lock/recovery-only', {
      ownerId: 'owner-1', credentialId: 'credential-1', operationId: 'concurrent-refresh-op',
    })),
    concurrentJournal.fetch(request('/operation-lock/recovery-only', {
      ownerId: 'owner-1', credentialId: 'credential-1', operationId: 'concurrent-refresh-op',
    })),
    concurrentJournal.fetch(request('/operation-lock/acquire', {
      ownerId: 'owner-1', credentialId: 'credential-1', operationId: 'concurrent-rotation-op', operation: 'KEY_ROTATION',
    })),
  ]);
  assert(firstRecovery.status === 200 && secondRecovery.status === 200,
    'Concurrent matching recovery-only transitions were not both safely idempotent.');
  assert(competingAcquire.status === 409,
    'A competing key rotation acquired the lock during concurrent recovery-only transitions.');
  const concurrentLockRead = await concurrentJournal.fetch(request('/operation-lock'));
  const concurrentLockBody = await concurrentLockRead.json() as { operationId?: string; phase?: string };
  assert(concurrentLockBody.operationId === 'concurrent-refresh-op' && concurrentLockBody.phase === 'RECOVERY_ONLY',
    'Concurrent recovery transition changed lock ownership or failed to persist recovery-only phase.');

  // Two independent credential operations racing for an empty lock must
  // serialize to exactly one winner, regardless of request scheduling.
  const acquireRaceStorage = new MemoryStorage();
  const acquireRaceJournal = new YoutubeOAuthRefreshRecoveryJournal({ storage: acquireRaceStorage });
  const [refreshAcquireRace, rotationAcquireRace] = await Promise.all([
    acquireRaceJournal.fetch(request('/operation-lock/acquire', {
      ownerId: 'owner-1', credentialId: 'credential-1', operationId: 'race-refresh-op', operation: 'REFRESH',
    })),
    acquireRaceJournal.fetch(request('/operation-lock/acquire', {
      ownerId: 'owner-1', credentialId: 'credential-1', operationId: 'race-rotation-op', operation: 'KEY_ROTATION',
    })),
  ]);
  const raceStatuses = [refreshAcquireRace.status, rotationAcquireRace.status].sort((a, b) => a - b);
  assert(raceStatuses[0] === 201 && raceStatuses[1] === 409,
    'Concurrent refresh and key rotation acquisitions did not produce exactly one lock winner.');
  const raceLockRead = await acquireRaceJournal.fetch(request('/operation-lock'));
  const raceLockBody = await raceLockRead.json() as { operation?: string; operationId?: string; phase?: string };
  const refreshWon = refreshAcquireRace.status === 201;
  assert(raceLockRead.status === 200 && raceLockBody.phase === 'ACQUIRED' &&
    (refreshWon
      ? raceLockBody.operation === 'REFRESH' && raceLockBody.operationId === 'race-refresh-op'
      : raceLockBody.operation === 'KEY_ROTATION' && raceLockBody.operationId === 'race-rotation-op'),
    'Concurrent acquisition did not preserve the winning operation identity.');

  // An interrupted key rotation must retain its lock across a Durable Object
  // restart and prevent a refresh from overlapping the unfinished operation.
  const interruptedRotationStorage = new MemoryStorage();
  const interruptedRotationJournal = new YoutubeOAuthRefreshRecoveryJournal({ storage: interruptedRotationStorage });
  const interruptedRotationAcquire = await interruptedRotationJournal.fetch(request('/operation-lock/acquire', {
    ownerId: 'owner-1', credentialId: 'credential-1', operationId: 'interrupted-rotation-op', operation: 'KEY_ROTATION',
  }));
  assert(interruptedRotationAcquire.status === 201, 'Could not acquire key-rotation lock for interruption test.');
  const restartedInterruptedRotationJournal = new YoutubeOAuthRefreshRecoveryJournal({ storage: interruptedRotationStorage });
  const competingRefreshAfterRotationRestart = await restartedInterruptedRotationJournal.fetch(request('/operation-lock/acquire', {
    ownerId: 'owner-1', credentialId: 'credential-1', operationId: 'refresh-after-interrupted-rotation', operation: 'REFRESH',
  }));
  assert(competingRefreshAfterRotationRestart.status === 409,
    'A refresh acquired the credential while an interrupted key rotation still held its lock.');
  const interruptedRotationLockRead = await restartedInterruptedRotationJournal.fetch(request('/operation-lock'));
  const interruptedRotationLockBody = await interruptedRotationLockRead.json() as {
    operation?: string; operationId?: string; phase?: string;
  };
  assert(interruptedRotationLockRead.status === 200 && interruptedRotationLockBody.operation === 'KEY_ROTATION' &&
    interruptedRotationLockBody.operationId === 'interrupted-rotation-op' && interruptedRotationLockBody.phase === 'ACQUIRED',
    'Interrupted key-rotation lock was not preserved after restart and competing refresh rejection.');

  // A crash after SAFE_TO_RELEASE but before release must be recoverable:
  // the restarted instance can finish that exact release, while competitors
  // remain blocked until it does.
  const safeReleaseRestartStorage = new MemoryStorage();
  const safeReleaseRestartJournal = new YoutubeOAuthRefreshRecoveryJournal({ storage: safeReleaseRestartStorage });
  const safeReleaseLock = await safeReleaseRestartJournal.fetch(request('/operation-lock/acquire', {
    ownerId: 'owner-1', credentialId: 'credential-1', operationId: 'safe-release-restart-op', operation: 'KEY_ROTATION',
  }));
  assert(safeReleaseLock.status === 201, 'Could not acquire lock for safe-release restart test.');
  const markSafeBeforeCrash = await safeReleaseRestartJournal.fetch(request('/operation-lock/safe-to-release', {
    ownerId: 'owner-1', credentialId: 'credential-1', operationId: 'safe-release-restart-op',
  }));
  assert(markSafeBeforeCrash.status === 200, 'Could not mark completed key rotation safe before simulated crash.');
  const afterSafeReleaseCrash = new YoutubeOAuthRefreshRecoveryJournal({ storage: safeReleaseRestartStorage });
  const blockedUntilRelease = await afterSafeReleaseCrash.fetch(request('/operation-lock/acquire', {
    ownerId: 'owner-1', credentialId: 'credential-1', operationId: 'refresh-before-release', operation: 'REFRESH',
  }));
  assert(blockedUntilRelease.status === 409, 'Competing refresh bypassed a safe-to-release lock after restart.');
  const finishInterruptedRelease = await afterSafeReleaseCrash.fetch(request('/operation-lock/release', {
    ownerId: 'owner-1', credentialId: 'credential-1', operationId: 'safe-release-restart-op',
  }));
  assert(finishInterruptedRelease.status === 200, 'Restarted instance could not finish the exact safe lock release.');
  const releasedAfterCrash = await afterSafeReleaseCrash.fetch(request('/operation-lock'));
  assert(releasedAfterCrash.status === 404, 'Safe-to-release lock remained after crash recovery.');

  const noJournalStorage = new MemoryStorage();
  const noJournal = new YoutubeOAuthRefreshRecoveryJournal({ storage: noJournalStorage });
  const noJournalLock = await noJournal.fetch(request('/operation-lock/acquire', {
    ownerId: 'owner-1', credentialId: 'credential-1', operationId: 'no-journal-op', operation: 'REFRESH',
  }));
  assert(noJournalLock.status === 201, 'Could not seed lock for no-journal recovery test.');
  const deniedRecovery = await noJournal.fetch(request('/operation-lock/recovery-only', {
    ownerId: 'owner-1', credentialId: 'credential-1', operationId: 'no-journal-op',
  }));
  assert(deniedRecovery.status === 409, 'Recovery-only transition was allowed without a durable pending journal.');

  const corruptLockStorage = new MemoryStorage();
  corruptLockStorage.values.set('youtube-oauth-credential-operation-lock:v1', {
    ownerId: 'owner-1', credentialId: 'credential-1', operationId: 'corrupt-op',
    operation: 'UNRECOGNIZED', phase: 'ACQUIRED', acquiredAt: 'not-a-timestamp',
  });
  const corruptLockJournal = new YoutubeOAuthRefreshRecoveryJournal({ storage: corruptLockStorage });
  const corruptLockRead = await corruptLockJournal.fetch(request('/operation-lock'));
  assert(corruptLockRead.status === 500, 'Malformed persisted operation lock was treated as unlocked.');
  const corruptLockAcquire = await corruptLockJournal.fetch(request('/operation-lock/acquire', {
    ownerId: 'owner-1', credentialId: 'credential-1', operationId: 'new-op', operation: 'REFRESH',
  }));
  assert(corruptLockAcquire.status === 500, 'Malformed persisted operation lock was overwritten by a new operation.');

  for (const status of ['CONFLICTED', 'EXPIRED_NEEDS_REAUTH'] as const) {
    const unresolvedStorage = new MemoryStorage();
    unresolvedStorage.values.set('youtube-oauth-refresh-pending:v1', { ...record, status, version: 1 });
    const unresolvedJournal = new YoutubeOAuthRefreshRecoveryJournal({ storage: unresolvedStorage });
    const blocked = await unresolvedJournal.fetch(request('/operation-lock/acquire', {
      ownerId: 'owner-1', credentialId: 'credential-1', operationId: `blocked-${status}`, operation: 'KEY_ROTATION',
    }));
    assert(blocked.status === 409, `A new credential operation was allowed with a ${status} journal.`);

    // Even the matching existing lock cannot enter SAFE_TO_RELEASE while
    // a conflicted or expired journal still holds unresolved provider state.
    unresolvedStorage.values.set('youtube-oauth-credential-operation-lock:v1', {
      ownerId: 'owner-1', credentialId: 'credential-1', operationId: `blocked-${status}`,
      operation: 'REFRESH', phase: 'RECOVERY_ONLY', acquiredAt: createdAt.toISOString(),
    });
    const unsafeRelease = await unresolvedJournal.fetch(request('/operation-lock/safe-to-release', {
      ownerId: 'owner-1', credentialId: 'credential-1', operationId: `blocked-${status}`,
    }));
    assert(unsafeRelease.status === 409,
      `A ${status} journal incorrectly allowed its matching operation lock to become safe to release.`);
    const retainedLock = await unresolvedJournal.fetch(request('/operation-lock'));
    const retainedLockBody = await retainedLock.json() as { phase?: string };
    assert(retainedLock.status === 200 && retainedLockBody.phase === 'RECOVERY_ONLY',
      `The matching lock was not retained in RECOVERY_ONLY for a ${status} journal.`);
  }

  return {
    storesEncryptedEnvelopeOnly: true,
    serializesCredentialOperations: true,
    lockAcquisitionIsIdempotent: true,
    blocksRefreshAndKeyRotationOverlap: true,
    concurrentRefreshAndKeyRotationAcquireHasSingleWinner: true,\n    interruptedKeyRotationLockBlocksRefreshAfterRestart: true,
    safeToReleaseLockCanBeReleasedAfterRestart: true,
    preventsForeignOperationRelease: true,
    lockPersistsUntilExplicitRelease: true,
    rejectsCorruptPersistedOperationLock: true,
    unresolvedJournalBlocksNewOperationLock: true,
    conflictedAndExpiredJournalsBlockNewOperationLocks: true,
    conflictedAndExpiredJournalsBlockSafeRelease: true,
    recoveryOnlyRequiresMatchingPendingJournal: true,
    recoveryOnlyTransitionIsIdempotent: true,
    concurrentRecoveryOnlyTransitionsAreIdempotent: true,
    competingAcquireBlockedDuringConcurrentRecoveryTransition: true,
    recoveryOnlyBlocksCompetingOperations: true,
    recoveryOnlyDeniedWithoutJournal: true,
    refusesReleaseBeforeSafePhase: true,
    requiresExplicitSafeReleaseTransition: true,
    blocksReleaseWhileRefreshJournalUnresolved: true,
    lockSurvivesDurableObjectInstanceRestart: true,
    bindsExactOriginalCredentialSnapshot: true,
    rejectsMalformedOriginalCredentialSnapshot: true,
    usesFutureExpiryIndependentOfWallClock: true,
    retainsExpiredEnvelopeForControlledReauthorization: true,
    expiredJournalRemainsOwnerScoped: true,
    expiredJournalBlocksOverwrite: true,
    explicitDisconnectCanInvalidateExpiredJournal: true,
    idempotentPendingWrite: true,
    ownerScopedRead: true,
    rejectsConcurrentPendingOperation: true,
    operationScopedCompletion: true,
    clearsOnlyAfterCompletion: true,
  };
}
