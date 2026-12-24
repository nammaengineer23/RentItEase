import { createYoutubeOAuthCredentialD1Repository, type YoutubeOAuthCredentialD1Database } from './youtube-oauth-credential.d1-repository';
import type { YoutubeOAuthRefreshJournalNamespace } from './youtube-oauth-refresh-recovery-journal.client';
import { createYoutubeOAuthRefreshJournalClient } from './youtube-oauth-refresh-recovery-journal.client';

export type YoutubeOAuthOrphanedRefreshRecoveryResult =
  | { local: 'revoked'; recovery: 'reconnect_required' }
  | { local: 'not_found' | 'conflict'; recovery: 'not_performed' };

/**
 * Owner-authorized destructive recovery for the one case that cannot be repaired
 * from the journal: a REFRESH lock exists, but its journal is confirmed absent.
 * It never contacts Google and never attempts another refresh.
 */
export async function revokeOwnerYoutubeOAuthCredentialAfterOrphanedRefresh(input: {
  db: YoutubeOAuthCredentialD1Database;
  credentialId: string;
  ownerId: string;
  now: string;
  journalNamespace: YoutubeOAuthRefreshJournalNamespace;
}): Promise<YoutubeOAuthOrphanedRefreshRecoveryResult> {
  if (!Number.isFinite(Date.parse(input.now))) {
    throw new Error('A valid recovery timestamp is required.');
  }
  const repository = createYoutubeOAuthCredentialD1Repository(input.db);
  const credential = await repository.findActiveForOwner({
    id: input.credentialId,
    ownerId: input.ownerId,
  });
  const journal = createYoutubeOAuthRefreshJournalClient(input.journalNamespace);
  const lockInput = { ownerId: input.ownerId, credentialId: input.credentialId };
  if (!credential) {
    // Idempotently finish lock cleanup if the D1 tombstone committed but the
    // previous request lost its Durable Object response before release.
    const lock = await journal.getOperationLock(lockInput);
    if (lock?.operation === 'REFRESH' && lock.phase === 'ORPHANED_LOCK_REVOCATION' &&
        await repository.isRevokedForOwner({ id: input.credentialId, ownerId: input.ownerId })) {
      if (await journal.getPending(lockInput) !== null) {
        return { local: 'conflict', recovery: 'not_performed' };
      }
      const operation = { ...lockInput, operationId: lock.operationId };
      await journal.markOperationSafeToRelease(operation);
      await journal.releaseOperation(operation);
      return { local: 'revoked', recovery: 'reconnect_required' };
    }
    return { local: 'not_found', recovery: 'not_performed' };
  }
  lockInput.ownerId = credential.ownerId;
  lockInput.credentialId = credential.id;
  const lock = await journal.getOperationLock(lockInput);
  if (!lock || lock.operation !== 'REFRESH' ||
      (lock.phase !== 'ACQUIRED' && lock.phase !== 'ORPHANED_LOCK_REVOCATION')) {
    return { local: 'conflict', recovery: 'not_performed' };
  }

  // Read first for a clear error. The Durable Object repeats this check atomically
  // on the initial transition; its revocation-only phase then blocks all new journals.
  const pending = await journal.getPending(lockInput);
  if (pending !== null) return { local: 'conflict', recovery: 'not_performed' };

  const operation = { ...lockInput, operationId: lock.operationId };
  if (lock.phase === 'ACQUIRED') {
    await journal.beginOrphanedRefreshRevocation(operation);
  }

  // If this CAS or its audit insert fails, the special lock phase remains held.
  // The encrypted envelope is cleared only when both D1 writes commit together.
  const revoked = await repository.revokeOrphanedRefreshWithAudit({
    id: credential.id,
    ownerId: credential.ownerId,
    expectedKeyVersion: credential.keyVersion,
    expectedIv: credential.iv,
    expectedCiphertext: credential.ciphertext,
    now: input.now,
    auditEventId: crypto.randomUUID(),
  });
  if (!revoked) return { local: 'conflict', recovery: 'not_performed' };

  // Release is deliberately sequenced after the authoritative D1 tombstone.
  await journal.markOperationSafeToRelease(operation);
  await journal.releaseOperation(operation);
  return { local: 'revoked', recovery: 'reconnect_required' };
}
