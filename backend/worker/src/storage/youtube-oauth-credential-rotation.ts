import {
  decryptYoutubeRefreshToken,
  encryptYoutubeRefreshToken,
  type EncryptedYoutubeRefreshToken,
} from './youtube-oauth-credential-vault';

/**
 * Re-encrypts a stored refresh token under a new key version.
 * The caller must resolve both keys from its secret manager; neither key is persisted.
 */
export async function rotateYoutubeRefreshToken(input: {
  accountId: string;
  envelope: EncryptedYoutubeRefreshToken;
  oldRawKey: Uint8Array;
  newRawKey: Uint8Array;
  newKeyVersion: string;
}): Promise<EncryptedYoutubeRefreshToken> {
  if (!input.newKeyVersion || input.newKeyVersion === input.envelope.keyVersion) {
    throw new Error('A distinct target YouTube credential key version is required.');
  }
  const refreshToken = await decryptYoutubeRefreshToken({
    accountId: input.accountId,
    rawKey: input.oldRawKey,
    envelope: input.envelope,
  });
  const rotated = await encryptYoutubeRefreshToken({
    accountId: input.accountId,
    keyVersion: input.newKeyVersion,
    rawKey: input.newRawKey,
    refreshToken,
  });
  // Verify the newly written envelope before returning it to the persistence layer.
  const verified = await decryptYoutubeRefreshToken({
    accountId: input.accountId,
    rawKey: input.newRawKey,
    envelope: rotated,
  });
  if (verified !== refreshToken) {
    throw new Error('YouTube credential key rotation verification failed.');
  }
  return rotated;
}
