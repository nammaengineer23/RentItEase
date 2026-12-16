import { createYoutubeOAuthCredentialD1Repository, type YoutubeOAuthCredentialD1Database } from './youtube-oauth-credential.d1-repository';
import { rotateStoredYoutubeOAuthCredential } from './youtube-oauth-credential-rotation-service';
import { createYoutubeOAuthKeyring } from './youtube-oauth-keyring';
import { recordYoutubeOAuthAuditEvent } from './youtube-oauth-audit-writer';
import { recoverJournaledYoutubeOAuthRefresh } from './youtube-oauth-refresh-recovery-service';
import type { YoutubeOAuthRefreshJournalRecord } from './youtube-oauth-refresh-recovery-journal.do';
import {
  createYoutubeOAuthRefreshJournalClient,
  type YoutubeOAuthRefreshJournalNamespace,
  type YoutubeOAuthCredentialOperationLock,
} from './youtube-oauth-refresh-recovery-journal.client';

export type YoutubeOAuthCredentialRotationOutcome =
  | 'rotated' | 'already_current' | 'conflict' | 'not_found' | 'recovered';

type OperationIdentity = { ownerId: string; credentialId: string; operationId: string };
type RotationJournal = {
  getPending(input: { ownerId: string; credentialId: string }): Promise<YoutubeOAuthRefreshJournalRecord | null>;
  complete(input: OperationIdentity): Promise<void>;
  markConflict(input: OperationIdentity): Promise<void>;
  getOperationLock(input: { ownerId: string; credentialId: string }): Promise<YoutubeOAuthCredentialOperationLock | null>;
  acquireOperation(input: OperationIdentity & { operation: 'REFRESH' | 'KEY_ROTATION' }): Promise<void>;
  markOperationRecoveryOnly(input: OperationIdentity): Promise<void>;
  markOperationSafeToRelease(input: OperationIdentity): Promise<void>;
  releaseOperation(input: OperationIdentity): Promise<void>;
};

/**
 * Owner-scoped Worker orchestration. The owner must come from verified auth
 * context; this function never accepts or returns plaintext refresh tokens.
 *
 * Refresh and key rotation share one durable per-credential lock. A pending
 * provider rotation is recovered only under its exact REFRESH operation ID;
 * that invocation never performs key rotation as a follow-up action.
 */
export async function rotateOwnerYoutubeOAuthCredential(input: {
  db: YoutubeOAuthCredentialD1Database;
  credentialId: string;
  ownerId: string;
  keyringSecret?: string;
  activeKeyVersion?: string;
  now: string;
  journal?: RotationJournal;
  journalNamespace?: YoutubeOAuthRefreshJournalNamespace;
}): Promise<YoutubeOAuthCredentialRotationOutcome> {
  if (!input.keyringSecret || !input.activeKeyVersion) {
    throw new Error('YouTube credential rotation is not configured.');
  }
  if (!Number.isFinite(Date.parse(input.now))) throw new Error('A valid rotation timestamp is required.');

  const repository = createYoutubeOAuthCredentialD1Repository(input.db);
  let credential = await repository.findActiveForOwner({ id: input.credentialId, ownerId: input.ownerId });
  if (!credential) return 'not_found';

  const journal = input.journal ?? (input.journalNamespace
    ? createYoutubeOAuthRefreshJournalClient(input.journalNamespace)
    : undefined);
  if (!journal) throw new Error('YouTube refresh recovery journal is not configured.');

  const identity = { ownerId: credential.ownerId, credentialId: credential.id };
  const keyring = createYoutubeOAuthKeyring(input.keyringSecret, input.activeKeyVersion);
  try {
    let pending = await journal.getPending(identity);
    let lock = await journal.getOperationLock(identity);

    // Complete an interrupted release, but never treat SAFE_TO_RELEASE as free.
    if (lock?.phase === 'SAFE_TO_RELEASE') {
      if (pending) throw new Error('YouTube credential has an inconsistent safe-to-release lock.');
      await journal.releaseOperation({ ...identity, operationId: lock.operationId });
      // The prior operation already completed its durable work. Finish only
      // its interrupted release; do not start a second rotation in this retry.
      return lock.operation === 'KEY_ROTATION' ? 'already_current' : 'recovered';
    }

    if (pending) {
      // Only the exact REFRESH operation that wrote the durable journal may
      // recover it. Never convert a KEY_ROTATION lock into refresh recovery.
      const operationId = pending.operationId;
      if (lock) {
        if (lock.operation !== 'REFRESH' || lock.operationId !== operationId ||
            !['ACQUIRED', 'RECOVERY_ONLY'].includes(lock.phase)) {
          throw new Error('YouTube credential is busy with an unresolved operation.');
        }
      } else {
        await journal.acquireOperation({ ...identity, operationId, operation: 'REFRESH' });
      }

      pending = await journal.getPending(identity);
      lock = await journal.getOperationLock(identity);
      if (!pending || pending.operationId !== operationId || !lock ||
          lock.operation !== 'REFRESH' || lock.operationId !== operationId ||
          !['ACQUIRED', 'RECOVERY_ONLY'].includes(lock.phase)) {
        throw new Error('YouTube refresh recovery lock ownership could not be confirmed.');
      }
      if (lock.phase === 'ACQUIRED') {
        await journal.markOperationRecoveryOnly({ ...identity, operationId });
      }

      const recovery = await recoverJournaledYoutubeOAuthRefresh({
        record: pending, repository, now: input.now,
      });
      if (recovery === 'conflict') {
        await journal.markConflict({ ...identity, operationId }).catch(() => undefined);
        await recordYoutubeOAuthAuditEvent({
          db: input.db, ownerId: credential.ownerId, credentialId: credential.id,
          eventType: 'ROTATION_CONFLICT', outcome: 'CONFLICT', createdAt: input.now,
        });
        return 'conflict';
      }
      await journal.complete({ ...identity, operationId });
      await journal.markOperationSafeToRelease({ ...identity, operationId });
      await journal.releaseOperation({ ...identity, operationId });
      // Recovery restores durable state, not the lost access-token response.
      // Defer key rotation to a separate invocation.
      return 'recovered';
    }

    // No journal: an existing lock must never be bypassed or reclaimed.
    if (lock) throw new Error('YouTube credential is busy with an unresolved operation.');
    const operationId = crypto.randomUUID();
    await journal.acquireOperation({ ...identity, operationId, operation: 'KEY_ROTATION' });

    // Re-read after acquisition to close the race with refresh/disconnect.
    pending = await journal.getPending(identity);
    lock = await journal.getOperationLock(identity);
    if (pending || !lock || lock.operation !== 'KEY_ROTATION' ||
        lock.operationId !== operationId || lock.phase !== 'ACQUIRED') {
      throw new Error('YouTube key-rotation lock ownership could not be confirmed.');
    }

    credential = await repository.findActiveForOwner({ id: input.credentialId, ownerId: input.ownerId });
    if (!credential) {
      await journal.markOperationSafeToRelease({ ...identity, operationId });
      await journal.releaseOperation({ ...identity, operationId });
      return 'not_found';
    }

    // Any thrown/ambiguous persistence error deliberately retains the lock.
    // There is no unconditional finally-release after a potentially partial
    // key rotation.
    const result = await rotateStoredYoutubeOAuthCredential({
      credential, keyring, repository, now: input.now,
    });
    if (result === 'conflict') {
      await recordYoutubeOAuthAuditEvent({
        db: input.db, ownerId: credential.ownerId, credentialId: credential.id,
        eventType: 'ROTATION_CONFLICT', outcome: 'CONFLICT', createdAt: input.now,
      });
    }

    const unresolved = await journal.getPending(identity);
    if (!unresolved) {
      await journal.markOperationSafeToRelease({ ...identity, operationId });
      await journal.releaseOperation({ ...identity, operationId });
    }
    return result;
  } finally {
    keyring.destroy();
  }
}
