import { createYoutubeOAuthCredentialD1Repository, type YoutubeOAuthCredentialD1Database } from './youtube-oauth-credential.d1-repository';
import { refreshStoredYoutubeOAuthCredential } from './youtube-oauth-credential-refresh-service';
import { createYoutubeOAuthKeyring } from './youtube-oauth-keyring';
import { refreshYoutubeAccessToken, type YoutubeAccessToken } from './youtube-oauth-token';
import { recordYoutubeOAuthAuditEvent } from './youtube-oauth-audit-writer';
import { recoverJournaledYoutubeOAuthRefresh } from './youtube-oauth-refresh-recovery-service';
import { createYoutubeOAuthRefreshJournalClient, type YoutubeOAuthRefreshJournalNamespace, type YoutubeOAuthCredentialOperationLock } from './youtube-oauth-refresh-recovery-journal.client';
import type { YoutubeOAuthRefreshJournalRecord } from './youtube-oauth-refresh-recovery-journal.do';

type OperationIdentity = { ownerId: string; credentialId: string; operationId: string };

export type YoutubeOAuthRefreshJournal = {
  getPending(input: { ownerId: string; credentialId: string }): Promise<YoutubeOAuthRefreshJournalRecord | null>;
  savePending(record: Omit<YoutubeOAuthRefreshJournalRecord, 'version' | 'status'>): Promise<void>;
  complete(input: OperationIdentity): Promise<void>;
  markConflict(input: OperationIdentity): Promise<void>;
  invalidate(input: OperationIdentity): Promise<void>;
  getOperationLock(input: { ownerId: string; credentialId: string }): Promise<YoutubeOAuthCredentialOperationLock | null>;
  acquireOperation(input: OperationIdentity & { operation: 'REFRESH' | 'KEY_ROTATION' }): Promise<void>;
  markOperationRecoveryOnly(input: OperationIdentity): Promise<void>;
  markOperationSafeToRelease(input: OperationIdentity): Promise<void>;
  releaseOperation(input: OperationIdentity): Promise<void>;
};

export type YoutubeOAuthCredentialRefreshOutcome =
  | { status: 'not_found' | 'conflict' | 'recovered' }
  | { status: 'refreshed'; accessToken: string; expiresIn: number; tokenType: 'Bearer' };

/** Owner-scoped orchestration. ownerId must come from verified application auth context. */
export async function refreshOwnerYoutubeOAuthCredential(input: {
  db: YoutubeOAuthCredentialD1Database;
  credentialId: string;
  ownerId: string;
  keyringSecret?: string;
  activeKeyVersion?: string;
  clientId?: string;
  clientSecret?: string;
  now: string;
  journal?: YoutubeOAuthRefreshJournal;
  journalNamespace?: YoutubeOAuthRefreshJournalNamespace;
  refresh?: (args: { clientId: string; clientSecret: string; refreshToken: string }) => Promise<YoutubeAccessToken>;
}): Promise<YoutubeOAuthCredentialRefreshOutcome> {
  if (!Number.isFinite(Date.parse(input.now))) throw new Error('A valid refresh timestamp is required.');
  const repository = createYoutubeOAuthCredentialD1Repository(input.db);
  let credential = await repository.findActiveForOwner({ id: input.credentialId, ownerId: input.ownerId });
  if (!credential) return { status: 'not_found' };
  if (!input.keyringSecret || !input.activeKeyVersion || !input.clientId || !input.clientSecret) {
    throw new Error('YouTube OAuth refresh is not configured.');
  }
  const journal = input.journal ?? (input.journalNamespace
    ? createYoutubeOAuthRefreshJournalClient(input.journalNamespace)
    : undefined);
  if (!journal) throw new Error('YouTube OAuth refresh recovery journal is not configured.');

  const identity = { ownerId: credential.ownerId, credentialId: credential.id };
  const keyring = createYoutubeOAuthKeyring(input.keyringSecret, input.activeKeyVersion);
  try {
    // A pending rotated token determines the only operation ID allowed to recover it.
    let pending = await journal.getPending(identity);
    let lock = await journal.getOperationLock(identity);

    // A crash after SAFE_TO_RELEASE is harmless: finish that exact release before
    // creating a new operation. No unresolved journal can enter this phase.
    if (lock?.phase === 'SAFE_TO_RELEASE') {
      if (pending) throw new Error('YouTube credential has an inconsistent safe-to-release lock.');
      await journal.releaseOperation({ ...identity, operationId: lock.operationId });
      lock = null;
    }

    const operationId = pending?.operationId ?? crypto.randomUUID();
    if (lock) {
      if (lock.operation !== 'REFRESH' || lock.operationId !== operationId ||
          !pending || !['ACQUIRED', 'RECOVERY_ONLY'].includes(lock.phase)) {
        throw new Error('YouTube credential is busy with an unresolved operation.');
      }
    } else {
      await journal.acquireOperation({ ...identity, operationId, operation: 'REFRESH' });
    }

    // Re-read both durable records after acquisition to close the race with a
    // concurrent refresh, disconnect, or key rotation.
    pending = await journal.getPending(identity);
    lock = await journal.getOperationLock(identity);
    if (!lock || lock.operation !== 'REFRESH' || lock.operationId !== operationId ||
        lock.phase === 'SAFE_TO_RELEASE') {
      throw new Error('YouTube credential refresh lock ownership could not be confirmed.');
    }

    if (pending) {
      if (pending.operationId !== operationId) {
        throw new Error('YouTube refresh journal belongs to a different operation.');
      }
      if (lock.phase === 'ACQUIRED') {
        await journal.markOperationRecoveryOnly({ ...identity, operationId });
      } else if (lock.phase !== 'RECOVERY_ONLY') {
        throw new Error('YouTube refresh recovery is not authorized by its operation lock.');
      }
      const recovery = await recoverJournaledYoutubeOAuthRefresh({
        record: pending,
        repository,
        now: input.now,
      });
      if (recovery === 'conflict') {
        await journal.markConflict({ ...identity, operationId }).catch(() => undefined);
        await recordYoutubeOAuthAuditEvent({
          db: input.db, ownerId: credential.ownerId, credentialId: credential.id,
          eventType: 'REFRESH_CONFLICT', outcome: 'CONFLICT', createdAt: input.now,
        });
        return { status: 'conflict' };
      }
      // Clear only after D1 confirms both the exact envelope and stable audit ID.
      await journal.complete({ ...identity, operationId });
      await journal.markOperationSafeToRelease({ ...identity, operationId });
      await journal.releaseOperation({ ...identity, operationId });
      credential = await repository.findActiveForOwner({ id: input.credentialId, ownerId: input.ownerId });
      if (!credential) return { status: 'not_found' };
      // The previous invocation's access token is gone. Finish recovery only;
      // start a new provider refresh on a separate invocation.
      return { status: 'recovered' };
    }

    // An acquired lock without a journal is the sole state allowed to call Google.
    if (lock.phase !== 'ACQUIRED') {
      throw new Error('YouTube refresh lock requires journal recovery and cannot call the provider.');
    }

    let result;
    try {
      result = await refreshStoredYoutubeOAuthCredential({
        credential,
        keyring,
        repository,
        journal,
        operationId,
        clientId: input.clientId,
        clientSecret: input.clientSecret,
        now: input.now,
        refresh: input.refresh ?? (({ clientId, clientSecret, refreshToken }) =>
          refreshYoutubeAccessToken({ clientId, clientSecret, refreshToken })),
      });
    } catch (error) {
      await recordYoutubeOAuthAuditEvent({
        db: input.db, ownerId: credential.ownerId, credentialId: credential.id,
        eventType: 'REFRESH_UNAVAILABLE', outcome: 'UNAVAILABLE', createdAt: input.now,
      });
      // Deliberately retain the lock: the provider may have rotated its token
      // even when the local invocation cannot prove whether persistence finished.
      throw error;
    }

    if (result.status === 'conflict') {
      // If disconnect won the D1 CAS race, remove any journaled rotated token.
      // An active credential with a changed envelope remains a genuine conflict.
      const stillActive = await repository.findActiveForOwner({
        id: credential.id, ownerId: credential.ownerId,
      });
      if (!stillActive) {
        const pendingAfterConflict = await journal.getPending(identity).catch(() => null);
        if (pendingAfterConflict) {
          await journal.invalidate({
            ...identity, operationId: pendingAfterConflict.operationId,
          }).catch(() => undefined);
        }
      }
      await recordYoutubeOAuthAuditEvent({
        db: input.db, ownerId: credential.ownerId, credentialId: credential.id,
        eventType: 'REFRESH_CONFLICT', outcome: 'CONFLICT', createdAt: input.now,
      });
    }

    // Release only when no unresolved provider-rotation journal remains.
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
