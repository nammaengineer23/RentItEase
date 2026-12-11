import { decryptYoutubeRefreshToken, type EncryptedYoutubeRefreshToken } from './youtube-oauth-credential-vault';
import { createYoutubeOAuthCredentialD1Repository, type YoutubeOAuthCredentialD1Database } from './youtube-oauth-credential.d1-repository';
import { createYoutubeOAuthKeyring } from './youtube-oauth-keyring';
import { revokeYoutubeOAuthRefreshToken } from './youtube-oauth-remote-revocation';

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
  if (input.keyringSecret && input.activeKeyVersion) {
    const keyring = createYoutubeOAuthKeyring(input.keyringSecret, input.activeKeyVersion);
    let rawKey: Uint8Array | undefined;
    let refreshToken: string | undefined;
    try {
      const envelope: EncryptedYoutubeRefreshToken = {
        envelopeVersion: credential.envelopeVersion,
        keyVersion: credential.keyVersion,
        iv: credential.iv,
        ciphertext: credential.ciphertext,
      };
      rawKey = keyring.resolveEnvelope(envelope);
      refreshToken = await decryptYoutubeRefreshToken({
        accountId: credential.id,
        rawKey,
        envelope,
      });
      try {
        remote = await (input.remoteRevoker ?? ((token) =>
          revokeYoutubeOAuthRefreshToken({ refreshToken: token })))(refreshToken);
      } catch {
        remote = 'unavailable';
      }
    } finally {
      if (rawKey) rawKey.fill(0);
      refreshToken = undefined;
      keyring.destroy();
    }
  }

  // Local disconnect is mandatory even when Google is unavailable/rejects.
  const revoked = await repository.revoke({
    id: credential.id,
    ownerId: credential.ownerId,
    expectedKeyVersion: credential.keyVersion,
    expectedIv: credential.iv,
    expectedCiphertext: credential.ciphertext,
    now: input.now,
  });
  return { local: revoked ? 'revoked' : 'conflict', remote };
}
