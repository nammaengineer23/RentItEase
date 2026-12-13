import { decryptYoutubeRefreshToken, encryptYoutubeRefreshToken, type EncryptedYoutubeRefreshToken } from './youtube-oauth-credential-vault';
import type { StoredYoutubeOAuthCredential } from './youtube-oauth-credential.d1-repository';
import type { createYoutubeOAuthKeyring } from './youtube-oauth-keyring';
import type { YoutubeAccessToken } from './youtube-oauth-token';

type Keyring = ReturnType<typeof createYoutubeOAuthKeyring>;
type CredentialRepository = {
  replaceEnvelopeWithAudit(input: {
    id: string; ownerId: string; expectedKeyVersion: string; expectedIv: string;
    expectedCiphertext: string; nextEnvelope: EncryptedYoutubeRefreshToken; now: string; auditEventId: string;
  }): Promise<boolean>;
  markRefreshedWithAudit(input: {
    id: string; ownerId: string; expectedKeyVersion: string;
    expectedIv: string; expectedCiphertext: string; now: string; auditEventId: string;
  }): Promise<boolean>;
};

export type YoutubeOAuthRefreshResult =
  | { status: 'refreshed'; accessToken: string; expiresIn: number; tokenType: 'Bearer' }
  | { status: 'conflict' };

/**
 * Refreshes one already owner-scoped credential. The refresh token is decrypted
 * only inside this operation. If Google rotates it, the new token is encrypted
 * under the active key and persisted with envelope CAS before success is returned.
 */
export async function refreshStoredYoutubeOAuthCredential(input: {
  credential: StoredYoutubeOAuthCredential;
  keyring: Keyring;
  repository: CredentialRepository;
  clientId: string;
  clientSecret: string;
  now: string;
  refresh: (args: { clientId: string; clientSecret: string; refreshToken: string }) => Promise<YoutubeAccessToken>;
}): Promise<YoutubeOAuthRefreshResult> {
  const credential = input.credential;
  if (credential.status !== 'ACTIVE' || credential.revokedAt !== null ||
      !credential.iv || !credential.ciphertext || !Number.isFinite(Date.parse(input.now))) {
    throw new Error('An active encrypted YouTube credential is required.');
  }

  let oldKey: Uint8Array | undefined;
  let activeKey: Uint8Array | undefined;
  try {
    oldKey = input.keyring.resolve(credential.keyVersion);
    const envelope: EncryptedYoutubeRefreshToken = {
      envelopeVersion: credential.envelopeVersion,
      keyVersion: credential.keyVersion,
      iv: credential.iv,
      ciphertext: credential.ciphertext,
    };
    const refreshToken = await decryptYoutubeRefreshToken({
      accountId: credential.id,
      rawKey: oldKey,
      envelope,
    });
    const token = await input.refresh({
      clientId: input.clientId,
      clientSecret: input.clientSecret,
      refreshToken,
    });
    if (!token || token.tokenType !== 'Bearer' || !token.accessToken ||
        token.accessToken.length > 8192 || /[\r\n]/.test(token.accessToken) ||
        !Number.isFinite(token.expiresIn) || token.expiresIn < 60 || token.expiresIn > 86400 ||
        (token.rotatedRefreshToken !== undefined &&
          (!token.rotatedRefreshToken || token.rotatedRefreshToken.length > 16_384 || /[\r\n]/.test(token.rotatedRefreshToken)))) {
      throw new Error('The YouTube OAuth refresh result is invalid.');
    }

    let persisted: boolean;
    if (token.rotatedRefreshToken) {
      activeKey = input.keyring.resolve(input.keyring.activeVersion);
      const nextEnvelope = await encryptYoutubeRefreshToken({
        accountId: credential.id,
        keyVersion: input.keyring.activeVersion,
        rawKey: activeKey,
        refreshToken: token.rotatedRefreshToken,
      });
      persisted = await input.repository.replaceEnvelopeWithAudit({
        id: credential.id,
        ownerId: credential.ownerId,
        expectedKeyVersion: credential.keyVersion,
        expectedIv: credential.iv,
        expectedCiphertext: credential.ciphertext,
        nextEnvelope,
        now: input.now,
        auditEventId: crypto.randomUUID(),
      });
    } else {
      persisted = await input.repository.markRefreshedWithAudit({
        id: credential.id,
        ownerId: credential.ownerId,
        expectedKeyVersion: credential.keyVersion,
        expectedIv: credential.iv,
        expectedCiphertext: credential.ciphertext,
        now: input.now,
        auditEventId: crypto.randomUUID(),
      });
    }
    if (!persisted) return { status: 'conflict' };
    return {
      status: 'refreshed',
      accessToken: token.accessToken,
      expiresIn: token.expiresIn,
      tokenType: 'Bearer',
    };
  } finally {
    oldKey?.fill(0);
    activeKey?.fill(0);
  }
}
