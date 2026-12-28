import { decryptYoutubeRefreshToken, type EncryptedYoutubeRefreshToken } from './youtube-oauth-credential-vault';
import { createYoutubeOAuthCredentialD1Repository, type YoutubeOAuthCredentialD1Database } from './youtube-oauth-credential.d1-repository';
import { createYoutubeOAuthKeyring } from './youtube-oauth-keyring';
import { revokeYoutubeOAuthRefreshToken } from './youtube-oauth-remote-revocation';
import type { YoutubeOAuthRefreshJournalNamespace } from './youtube-oauth-refresh-recovery-journal.client';
import { createYoutubeOAuthRefreshJournalClient } from './youtube-oauth-refresh-recovery-journal.client';

export type YoutubeOAuthDisconnectResult = {
  local: 'revoked' | 'conflict' | 'not_found';
  remote: 'confirmed' | 'rejected' | 'unavailable' | 'not_attempted';
};

/**
 * Disconnects one owner-scoped credential under the same durable operation lock
 * used by refresh and key rotation. The lock is deliberately retained on any
 * uncertain local/journal outcome; only a committed tombstone may release it.
 */
export async function disconnectOwnerYoutubeOAuthCredential(input: {
  db: YoutubeOAuthCredentialD1Database;
  credentialId: string;
  ownerId: string;
  keyringSecret?: string;
  activeKeyVersion?: string;
  now: string;
  remoteRevoker?: (refreshToken: string) => Promise<'confirmed' | 'rejected'>;
  journalNamespace: YoutubeOAuthRefreshJournalNamespace;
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

  const journal = createYoutubeOAuthRefreshJournalClient(input.journalNamespace);
  const operationId = crypto.randomUUID();
  const lockInput = {
    ownerId: credential.ownerId,
    credentialId: credential.id,
    operationId,
  };

  // Durable Object acquisition atomically rejects an existing refresh/rotation
  // lock and every unresolved refresh journal before any provider token is read.
  await journal.acquireOperation({ ...lockInput, operation: 'DISCONNECT' });
  const acquired = await journal.getOperationLock({
    ownerId: credential.ownerId,
    credentialId: credential.id,
  });
  if (!acquired || acquired.operation !== 'DISCONNECT' ||
      acquired.operationId !== operationId || acquired.phase !== 'ACQUIRED') {
    throw new Error('Could not verify YouTube disconnect operation lock.');
  }
  const pendingBeforeDisconnect = await journal.getPending({
    ownerId: credential.ownerId,
    credentialId: credential.id,
  });
  if (pendingBeforeDisconnect && ['PENDING', 'CONFLICTED', 'EXPIRED_NEEDS_REAUTH'].includes(pendingBeforeDisconnect.status)) {
    // Fail closed. The lock remains held for explicit recovery; never revoke a
    // provider token while a rotated replacement may exist only in the journal.
    throw new Error('YouTube credential has an unresolved refresh operation.');
  }

  let remote: YoutubeOAuthDisconnectResult['remote'] = 'unavailable';
  let keyring: ReturnType<typeof createYoutubeOAuthKeyring> | undefined;
  let rawKey: Uint8Array | undefined;
  try {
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
      // Provider rejection/outage and local decryption/configuration failures
      // do not prevent the authoritative local tombstone.
      remote = 'unavailable';
    }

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
    if (!revoked) {
      // A CAS conflict is not safe to release: retain the lock for investigation.
      return { local: 'conflict', remote };
    }

    // The D1 tombstone is authoritative. Best-effort cleanup is followed by the
    // DO's independent unresolved-journal check before the lock can be released.
    try {
      const pending = await journal.getPending({
        ownerId: credential.ownerId,
        credentialId: credential.id,
      });
      if (pending) {
        await journal.invalidate({
          ownerId: credential.ownerId,
          credentialId: credential.id,
          operationId: pending.operationId,
        });
      }
    } catch {
      // Keep going: safe-to-release will independently reject any unresolved
      // journal still stored in the Durable Object.
    }

    await journal.markOperationSafeToRelease(lockInput);
    await journal.releaseOperation(lockInput);
    return { local: 'revoked', remote };
  } finally {
    if (rawKey) rawKey.fill(0);
    keyring?.destroy();
  }
}
