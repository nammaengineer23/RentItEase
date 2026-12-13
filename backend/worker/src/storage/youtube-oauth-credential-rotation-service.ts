import { rotateYoutubeRefreshToken } from './youtube-oauth-credential-rotation';
import type { EncryptedYoutubeRefreshToken } from './youtube-oauth-credential-vault';
import type { StoredYoutubeOAuthCredential } from './youtube-oauth-credential.d1-repository';
import type { createYoutubeOAuthKeyring } from './youtube-oauth-keyring';

type Keyring = ReturnType<typeof createYoutubeOAuthKeyring>;
type CredentialRepository = {
  replaceEnvelopeWithRotationAudit(input: {
    id: string; ownerId: string; expectedKeyVersion: string; expectedIv: string;
    expectedCiphertext: string; nextEnvelope: EncryptedYoutubeRefreshToken; now: string; auditEventId: string;
  }): Promise<boolean>;
};

/**
 * Rotates one already-loaded, owner-scoped active credential. The caller must
 * authenticate the owner and load the row with findActiveForOwner first.
 */
export async function rotateStoredYoutubeOAuthCredential(input: {
  credential: StoredYoutubeOAuthCredential;
  keyring: Keyring;
  repository: CredentialRepository;
  now: string;
}): Promise<'rotated' | 'already_current' | 'conflict'> {
  const credential = input.credential;
  if (credential.status !== 'ACTIVE' || credential.revokedAt !== null ||
      !credential.iv || !credential.ciphertext || !Number.isFinite(Date.parse(input.now))) {
    throw new Error('An active encrypted YouTube credential is required.');
  }
  if (credential.keyVersion === input.keyring.activeVersion) return 'already_current';

  let oldKey: Uint8Array | undefined;
  let newKey: Uint8Array | undefined;
  try {
    oldKey = input.keyring.resolve(credential.keyVersion);
    newKey = input.keyring.resolve(input.keyring.activeVersion);
    const currentEnvelope: EncryptedYoutubeRefreshToken = {
      envelopeVersion: credential.envelopeVersion,
      keyVersion: credential.keyVersion,
      iv: credential.iv,
      ciphertext: credential.ciphertext,
    };
    const nextEnvelope = await rotateYoutubeRefreshToken({
      accountId: credential.id,
      envelope: currentEnvelope,
      oldRawKey: oldKey,
      newRawKey: newKey,
      newKeyVersion: input.keyring.activeVersion,
    });
    const saved = await input.repository.replaceEnvelopeWithRotationAudit({
      id: credential.id,
      ownerId: credential.ownerId,
      expectedKeyVersion: credential.keyVersion,
      expectedIv: credential.iv,
      expectedCiphertext: credential.ciphertext,
      nextEnvelope,
      now: input.now,
      auditEventId: crypto.randomUUID(),
    });
    return saved ? 'rotated' : 'conflict';
  } finally {
    oldKey?.fill(0);
    newKey?.fill(0);
  }
}
