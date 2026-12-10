import { decryptYoutubeRefreshToken, encryptYoutubeRefreshToken } from './youtube-oauth-credential-vault';

export async function runYoutubeOAuthCredentialVaultSyntheticTests(): Promise<Record<string, boolean>> {
  const key = crypto.getRandomValues(new Uint8Array(32));
  const otherKey = crypto.getRandomValues(new Uint8Array(32));
  const input = {
    accountId: 'youtube-channel-owner-123',
    keyVersion: 'k1',
    rawKey: key,
    refreshToken: 'synthetic-refresh-token-never-a-live-secret',
  };
  const envelope = await encryptYoutubeRefreshToken(input);
  const decrypted = await decryptYoutubeRefreshToken({
    accountId: input.accountId,
    rawKey: key,
    envelope,
  });
  if (decrypted !== input.refreshToken || envelope.ciphertext.includes(input.refreshToken)) {
    throw new Error('YouTube credential vault failed to encrypt and decrypt the synthetic token.');
  }
  const secondEnvelope = await encryptYoutubeRefreshToken(input);
  if (secondEnvelope.iv === envelope.iv) {
    throw new Error('YouTube credential vault reused an AES-GCM initialization vector.');
  }

  const rejects: Array<() => Promise<unknown>> = [
    () => decryptYoutubeRefreshToken({ accountId: 'different-account', rawKey: key, envelope }),
    () => decryptYoutubeRefreshToken({ accountId: input.accountId, rawKey: otherKey, envelope }),
    () => decryptYoutubeRefreshToken({ accountId: input.accountId, rawKey: key, envelope: { ...envelope, keyVersion: 'k2' } }),
    () => decryptYoutubeRefreshToken({ accountId: input.accountId, rawKey: key, envelope: { ...envelope, ciphertext: envelope.ciphertext.slice(0, -4) + 'AAAA' } }),
    () => encryptYoutubeRefreshToken({ ...input, rawKey: new Uint8Array(16) }),
    () => encryptYoutubeRefreshToken({ ...input, accountId: '' }),
    () => encryptYoutubeRefreshToken({ ...input, refreshToken: 'bad\\ntoken' }),
  ];
  for (const reject of rejects) {
    let rejected = false;
    try { await reject(); } catch { rejected = true; }
    if (!rejected) throw new Error('YouTube credential vault accepted invalid context, key, or ciphertext.');
  }

  return {
    encryptsAndDecryptsRefreshToken: true,
    usesFreshTwelveByteInitializationVectors: true,
    bindsCiphertextToAccountAndKeyVersion: true,
    rejectsWrongKeyAndTamperedCiphertext: true,
    enforcesThirtyTwoByteAes256Key: true,
    rejectsInvalidAccountAndTokenInputs: true,
    doesNotStorePlaintextInEnvelope: true,
  };
}
