import { createYoutubeOAuthCredentialD1Repository, type YoutubeOAuthCredentialD1Database } from './youtube-oauth-credential.d1-repository';

/**
 * Owner-scoped local credential revocation. This atomically tombstones the
 * D1 credential and clears its encrypted refresh token; it does not call
 * Google's remote token-revocation endpoint.
 */
export async function revokeOwnerYoutubeOAuthCredential(input: {
  db: YoutubeOAuthCredentialD1Database;
  credentialId: string;
  ownerId: string;
  now: string;
}): Promise<'revoked' | 'conflict' | 'not_found'> {
  if (!Number.isFinite(Date.parse(input.now))) {
    throw new Error('A valid revocation timestamp is required.');
  }
  const repository = createYoutubeOAuthCredentialD1Repository(input.db);
  const credential = await repository.findActiveForOwner({
    id: input.credentialId,
    ownerId: input.ownerId,
  });
  if (!credential) return 'not_found';
  const saved = await repository.revoke({
    id: credential.id,
    ownerId: credential.ownerId,
    expectedKeyVersion: credential.keyVersion,
    expectedIv: credential.iv,
    expectedCiphertext: credential.ciphertext,
    now: input.now,
  });
  return saved ? 'revoked' : 'conflict';
}
