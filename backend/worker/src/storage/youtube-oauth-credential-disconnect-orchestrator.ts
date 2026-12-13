import { decryptYoutubeRefreshToken, type EncryptedYoutubeRefreshToken } from './youtube-oauth-credential-vault';
import { createYoutubeOAuthCredentialD1Repository, type YoutubeOAuthCredentialD1Database } from './youtube-oauth-credential.d1-repository';
import { createYoutubeOAuthKeyring } from './youtube-oauth-keyring';
import { revokeYoutubeOAuthRefreshToken } from './youtube-oauth-remote-revocation';
import { recordYoutubeOAuthAuditEvent } from './youtube-oauth-audit-writer';
import type { YoutubeOAuthRefreshJournalRecord } from './youtube-oauth-refresh-recovery-journal.do';
import type { YoutubeOAuthRefreshJournalNamespace } from './youtube-oauth-refresh-recovery-journal.client';
import { createYoutubeOAuthRefreshJournalClient } from './youtube-oauth-refresh-recovery-journal.client';

export type YoutubeOAuthDisconnectResult = {
  local: 'revoked' | 'conflict' | 'not_found';
  remote: 'confirmed' | 'rejected' | 'unavailable' | 'not_attempted';
};

/**
 * Disconnects one owner-scoped YouTube credential. Remote revocation is best
 * effort: regardless of provider rejection/outage, local encrypted material is
 * tombstoned. The owner ID must come from verified authentication context.
 */
export async function disconnectOwnerYoutubeOAuthCredential(input: {
  db: YoutubeOAuthCredentialD1Database;
  credentialId: string;
  ownerId: string;
  keyringSecret?: string;
  activeKeyVersion?: string;
  now: string;
  remoteRevoker?: (refreshToken: string) => Promise<'confirmed' | 'rejected'>;
  journal?: {
    getPending(input: { ownerId: string; credentialId: string }): Promise<YoutubeOAuthRefreshJournalRecord | null>;
    invalidate(input: { ownerId: string; credentialId: string; operationId: string }): Promise<void>;
  };
  journalNamespace?: YoutubeOAuthRefreshJournalNamespace;
}): Promise<YoutubeOAuthDisconnectResult> {
  if (!Number.isFinite(Date.parse(input.now))) {
    throw new Error('A valid disconnect timestamp is required.');
  }
  const repository = createYoutubeOAuthCredentialD1Repository(input.db);
  const credential = await repository.findActiveForOwner({
    id: input.credentialId,
    ownerId: input.ownerId,
  });
  if (!credential) return { local: 'not_found', remote: 'not_attempted' };

  let remote: YoutubeOAuthDisconnectResult['remote'] = 'unavailable';
  let keyring: ReturnType<typeof createYoutubeOAuthKeyring> | undefined;
  let rawKey: Uint8Array | undefined;
  try {
    if (input.keyringSecret && input.activeKeyVersion) {
      keyring = createYoutubeOAuthKeyring(input.keyringSecret, input.activeKeyVersion);
      const envelope: EncryptedYoutubeRefreshToken = {
        envelopeVersion: credential.envelopeVersion,
        keyVersion: credential.keyVersion,
        iv: credential.iv,
        ciphertext: credential.ciphertext,
      };
      rawKey = keyring.resolveEnvelope(envelope);
      const refreshToken = await decryptYoutubeRefreshToken({
        accountId: credential.id,
        rawKey,
        envelope,
      });
      remote = await (input.remoteRevoker ?? ((token) =>
        revokeYoutubeOAuthRefreshToken({ refreshToken: token })))(refreshToken);
    }
  } catch {
    // Missing/malformed key material, decryption failures and provider outages
    // must not prevent the local credential from being tombstoned.
    remote = 'unavailable';
  } finally {
    if (rawKey) rawKey.fill(0);
    keyring?.destroy();
  }

  // Local tombstone and both audit outcomes commit atomically. If D1 rejects
  // the batch, the owner can retry; we never report a completed disconnect
  // without its corresponding audit trail.
  const remoteEvent = remote === 'confirmed' ? 'DISCONNECT_REMOTE_CONFIRMED'
    : remote === 'rejected' ? 'DISCONNECT_REMOTE_REJECTED' : 'DISCONNECT_REMOTE_UNAVAILABLE';
  const revoked = await repository.revokeWithAudit({
    id: credential.id,
    ownerId: credential.ownerId,
    expectedKeyVersion: credential.keyVersion,
    expectedIv: credential.iv,
    expectedCiphertext: credential.ciphertext,
    now: input.now,
    remoteAudit: {
      id: crypto.randomUUID(),
      eventType: remoteEvent,
      outcome: remote === 'confirmed' ? 'SUCCESS' : remote === 'rejected' ? 'REJECTED' : 'UNAVAILABLE',
    },
    localAuditId: crypto.randomUUID(),
  });
  if (revoked) {
    const journal = input.journal ?? (input.journalNamespace
      ? createYoutubeOAuthRefreshJournalClient(input.journalNamespace)
      : undefined);
    if (journal) {
      // Local revocation is authoritative. Best-effort journal cleanup removes any
      // encrypted rotated token that can no longer be used by an active credential.
      try {
        const pending = await journal.getPending({ ownerId: credential.ownerId, credentialId: credential.id });
        if (pending) await journal.invalidate({
          ownerId: credential.ownerId, credentialId: credential.id, operationId: pending.operationId,
        });
      } catch {
        // The revoked D1 tombstone prevents recovery; the journal's bounded TTL is fallback cleanup.
      }
    }
  }
  return { local: revoked ? 'revoked' : 'conflict', remote };
}
