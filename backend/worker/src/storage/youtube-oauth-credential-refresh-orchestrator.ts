import { createYoutubeOAuthCredentialD1Repository, type YoutubeOAuthCredentialD1Database } from './youtube-oauth-credential.d1-repository';
import { refreshStoredYoutubeOAuthCredential } from './youtube-oauth-credential-refresh-service';
import { createYoutubeOAuthKeyring } from './youtube-oauth-keyring';
import { refreshYoutubeAccessToken, type YoutubeAccessToken } from './youtube-oauth-token';
import { recordYoutubeOAuthAuditEvent } from './youtube-oauth-audit-writer';
import { recoverJournaledYoutubeOAuthRefresh } from './youtube-oauth-refresh-recovery-service';
import { createYoutubeOAuthRefreshJournalClient, type YoutubeOAuthRefreshJournalNamespace } from './youtube-oauth-refresh-recovery-journal.client';
import type { YoutubeOAuthRefreshJournalRecord } from './youtube-oauth-refresh-recovery-journal.do';

export type YoutubeOAuthRefreshJournal = {
  getPending(input: { ownerId: string; credentialId: string }): Promise<YoutubeOAuthRefreshJournalRecord | null>;
  savePending(record: Omit<YoutubeOAuthRefreshJournalRecord, 'version' | 'status'>): Promise<void>;
  complete(input: { ownerId: string; credentialId: string; operationId: string }): Promise<void>;
  markConflict(input: { ownerId: string; credentialId: string; operationId: string }): Promise<void>;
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

  const keyring = createYoutubeOAuthKeyring(input.keyringSecret, input.activeKeyVersion);
  try {
    // A provider-rotated token must be recovered before another Google refresh call.
    const pending = await journal.getPending({ ownerId: credential.ownerId, credentialId: credential.id });
    if (pending) {
      const recovery = await recoverJournaledYoutubeOAuthRefresh({
        record: pending,
        repository,
        now: input.now,
      });
      if (recovery === 'conflict') {
        await journal.markConflict({
          ownerId: credential.ownerId, credentialId: credential.id, operationId: pending.operationId,
        }).catch(() => undefined);
        await recordYoutubeOAuthAuditEvent({
          db: input.db, ownerId: credential.ownerId, credentialId: credential.id,
          eventType: 'REFRESH_CONFLICT', outcome: 'CONFLICT', createdAt: input.now,
        });
        return { status: 'conflict' };
      }
      // Clear only after D1 confirms both the exact envelope and stable audit ID.
      await journal.complete({
        ownerId: credential.ownerId, credentialId: credential.id, operationId: pending.operationId,
      });
      credential = await repository.findActiveForOwner({ id: input.credentialId, ownerId: input.ownerId });
      if (!credential) return { status: 'not_found' };
      // The previous invocation's access token is gone. Finish recovery only;
      // start a new provider refresh on a separate invocation.
      return { status: 'recovered' };
    }

    let result;
    try {
      result = await refreshStoredYoutubeOAuthCredential({
        credential,
        keyring,
        repository,
        journal,
        operationId: crypto.randomUUID(),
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
      throw error;
    }
    if (result.status === 'conflict') {
      // If disconnect won the D1 CAS race, remove any journaled rotated token.
      // An active credential with a changed envelope remains a genuine conflict.
      const stillActive = await repository.findActiveForOwner({
        id: credential.id, ownerId: credential.ownerId,
      });
      if (!stillActive) {
        const pendingAfterConflict = await journal.getPending({
          ownerId: credential.ownerId, credentialId: credential.id,
        }).catch(() => null);
        if (pendingAfterConflict) {
          await journal.invalidate({
            ownerId: credential.ownerId, credentialId: credential.id,
            operationId: pendingAfterConflict.operationId,
          }).catch(() => undefined);
        }
      }
      await recordYoutubeOAuthAuditEvent({
        db: input.db, ownerId: credential.ownerId, credentialId: credential.id,
        eventType: 'REFRESH_CONFLICT', outcome: 'CONFLICT', createdAt: input.now,
      });
    }
    return result;
  } finally {
    keyring.destroy();
  }
}
