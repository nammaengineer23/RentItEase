import { createYoutubeOAuthCredentialD1Repository, type YoutubeOAuthCredentialD1Database } from './youtube-oauth-credential.d1-repository';
import { rotateStoredYoutubeOAuthCredential } from './youtube-oauth-credential-rotation-service';
import { createYoutubeOAuthKeyring } from './youtube-oauth-keyring';
import { recordYoutubeOAuthAuditEvent } from './youtube-oauth-audit-writer';
import { recoverJournaledYoutubeOAuthRefresh } from './youtube-oauth-refresh-recovery-service';
import type { YoutubeOAuthRefreshJournalRecord } from './youtube-oauth-refresh-recovery-journal.do';
import { createYoutubeOAuthRefreshJournalClient, type YoutubeOAuthRefreshJournalNamespace } from './youtube-oauth-refresh-recovery-journal.client';

export type YoutubeOAuthCredentialRotationOutcome =
  | 'rotated' | 'already_current' | 'conflict' | 'not_found' | 'recovered';

/**
 * Owner-scoped Worker orchestration. The owner must come from verified auth
 * context; this function never accepts or returns plaintext refresh tokens.
 */
export async function rotateOwnerYoutubeOAuthCredential(input: {
  db: YoutubeOAuthCredentialD1Database;
  credentialId: string;
  ownerId: string;
  keyringSecret?: string;
  activeKeyVersion?: string;
  now: string;
  journal?: {
    getPending(input: { ownerId: string; credentialId: string }): Promise<YoutubeOAuthRefreshJournalRecord | null>;
    complete(input: { ownerId: string; credentialId: string; operationId: string }): Promise<void>;
    markConflict(input: { ownerId: string; credentialId: string; operationId: string }): Promise<void>;
  };
  journalNamespace?: YoutubeOAuthRefreshJournalNamespace;
}): Promise<YoutubeOAuthCredentialRotationOutcome> {
  if (!input.keyringSecret || !input.activeKeyVersion) {
    throw new Error('YouTube credential rotation is not configured.');
  }
  const repository = createYoutubeOAuthCredentialD1Repository(input.db);
  const credential = await repository.findActiveForOwner({
    id: input.credentialId,
    ownerId: input.ownerId,
  });
  if (!credential) return 'not_found';

  const journal = input.journal ?? (input.journalNamespace
    ? createYoutubeOAuthRefreshJournalClient(input.journalNamespace)
    : undefined);
  if (!journal) throw new Error('YouTube refresh recovery journal is not configured.');
  const keyring = createYoutubeOAuthKeyring(input.keyringSecret, input.activeKeyVersion);
  try {
    // A pending provider rotation is newer than the D1 envelope snapshot.
    // Recover it before re-encrypting, otherwise key rotation would invalidate
    // the journal's compare-and-set and could strand Google's only valid token.
    const pending = await journal.getPending({ ownerId: credential.ownerId, credentialId: credential.id });
    if (pending) {
      const recovery = await recoverJournaledYoutubeOAuthRefresh({
        record: pending, repository, now: input.now,
      });
      if (recovery === 'conflict') {
        await journal.markConflict({
          ownerId: credential.ownerId, credentialId: credential.id, operationId: pending.operationId,
        }).catch(() => undefined);
        await recordYoutubeOAuthAuditEvent({
          db: input.db, ownerId: credential.ownerId, credentialId: credential.id,
          eventType: 'ROTATION_CONFLICT', outcome: 'CONFLICT', createdAt: input.now,
        });
        return 'conflict';
      }
      await journal.complete({
        ownerId: credential.ownerId, credentialId: credential.id, operationId: pending.operationId,
      });
      // Recovery restores durable state, not the lost access-token response.
      // Defer key rotation to a separate invocation.
      return 'recovered';
    }
    const currentCredential = await repository.findActiveForOwner({
      id: input.credentialId, ownerId: input.ownerId,
    });
    if (!currentCredential) return 'not_found';
    const result = await rotateStoredYoutubeOAuthCredential({
      credential: currentCredential, keyring, repository, now: input.now,
    });
    if (result === 'conflict') {
      await recordYoutubeOAuthAuditEvent({
        db: input.db, ownerId: credential.ownerId, credentialId: credential.id,
        eventType: 'ROTATION_CONFLICT', outcome: 'CONFLICT', createdAt: input.now,
      });
    }
    return result;
  } finally {
    keyring.destroy();
  }
}
