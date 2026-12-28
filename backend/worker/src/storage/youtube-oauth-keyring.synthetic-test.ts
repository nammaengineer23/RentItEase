import { createYoutubeOAuthKeyring } from './youtube-oauth-keyring';
import { encryptYoutubeRefreshToken, decryptYoutubeRefreshToken } from './youtube-oauth-credential-vault';
import { rotateStoredYoutubeOAuthCredential } from './youtube-oauth-credential-rotation-service';
import type { StoredYoutubeOAuthCredential } from './youtube-oauth-credential.d1-repository';

function encode(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export async function runYoutubeOAuthKeyringSyntheticTests(): Promise<Record<string, boolean>> {
  const oldRaw = crypto.getRandomValues(new Uint8Array(32));
  const activeRaw = crypto.getRandomValues(new Uint8Array(32));
  const unknownVersionRaw = crypto.getRandomValues(new Uint8Array(32));
  const json = JSON.stringify({ old: encode(oldRaw), active: encode(activeRaw) });
  const keyring = createYoutubeOAuthKeyring(json, 'active');
  const id = 'synthetic-credential-row-id';
  const ownerId = 'synthetic-owner-id';
  const token = 'synthetic-refresh-token-never-live';
  const oldEnvelope = await encryptYoutubeRefreshToken({
    accountId: id, keyVersion: 'old', rawKey: oldRaw, refreshToken: token,
  });
  const credential: StoredYoutubeOAuthCredential = {
    id, ownerId, youtubeChannelId: 'UC-synthetic', channelTitle: 'Synthetic',
    envelopeVersion: 1, keyVersion: oldEnvelope.keyVersion, iv: oldEnvelope.iv,
    ciphertext: oldEnvelope.ciphertext, status: 'ACTIVE', connectedAt: new Date().toISOString(),
    lastRefreshedAt: null, revokedAt: null, updatedAt: new Date().toISOString(),
  };
  const saved = { envelope: null as { keyVersion: string; iv: string; ciphertext: string } | null, auditEventId: null as string | null };
  let allowSave = true;
  const repository = {
    async replaceEnvelopeWithRotationAudit(input: { id: string; ownerId: string; expectedKeyVersion: string; expectedIv: string; expectedCiphertext: string; nextEnvelope: {envelopeVersion: 1; keyVersion:string;iv:string;ciphertext:string}; now: string; auditEventId: string }) {
      if (input.id !== id || input.ownerId !== ownerId || input.expectedKeyVersion !== 'old' ||
          input.expectedIv !== oldEnvelope.iv || input.expectedCiphertext !== oldEnvelope.ciphertext) {
        throw new Error('Rotation repository did not receive the expected owner-scoped CAS values.');
      }
      if (!allowSave) return false;
      if (!input.auditEventId || input.auditEventId.length > 256) throw new Error('Rotation audit event ID is required.');
      saved.envelope = input.nextEnvelope;
      saved.auditEventId = input.auditEventId;
      return true;
    },
  };
  try {
    const outcome = await rotateStoredYoutubeOAuthCredential({
      credential, keyring, repository, now: new Date().toISOString(),
    });
    if (outcome !== 'rotated' || saved.envelope?.keyVersion !== 'active') {
      throw new Error('Credential rotation did not persist the active key version.');
    }
    const recovered = await decryptYoutubeRefreshToken({
      accountId: id, rawKey: activeRaw, envelope: { envelopeVersion: 1, ...(saved.envelope as { keyVersion: string; iv: string; ciphertext: string }) },
    });
    if (recovered !== token) throw new Error('Rotated credential did not decrypt to original token.');

    allowSave = false;
    const conflict = await rotateStoredYoutubeOAuthCredential({
      credential, keyring, repository, now: new Date().toISOString(),
    });
    if (conflict !== 'conflict') throw new Error('Rotation CAS conflict was not reported.');

    const current = { ...credential, keyVersion: 'active', iv: (saved.envelope as { keyVersion: string; iv: string; ciphertext: string }).iv, ciphertext: (saved.envelope as { keyVersion: string; iv: string; ciphertext: string }).ciphertext };
    const alreadyCurrent = await rotateStoredYoutubeOAuthCredential({
      credential: current, keyring, repository, now: new Date().toISOString(),
    });
    if (alreadyCurrent !== 'already_current') throw new Error('Current key version should not be rotated again.');

    let unavailableVersionRejected = false;
    try { keyring.resolve('not-configured'); } catch { unavailableVersionRejected = true; }
    if (!unavailableVersionRejected) throw new Error('Unknown key version was not rejected.');

    let malformedKeyRejected = false;
    try { createYoutubeOAuthKeyring(JSON.stringify({ active: encode(unknownVersionRaw.slice(0, 16)) }), 'active'); }
    catch { malformedKeyRejected = true; }
    if (!malformedKeyRejected) throw new Error('Malformed AES key length was accepted.');

    return {
      resolvesVersionedWorkerSecretKeys: true,
      rotatesAndVerifiesCredentialEnvelope: true,
      persistsWithOwnerScopedCompareAndSet: true,
      persistsRotationWithStableAuditEventId: typeof saved.auditEventId === 'string',
      reportsConcurrentRotationConflict: true,
      skipsAlreadyCurrentCredential: true,
      rejectsUnknownKeyVersion: true,
      rejectsMalformedKeyMaterial: true,
    };
  } finally {
    keyring.destroy();
    oldRaw.fill(0);
    activeRaw.fill(0);
    unknownVersionRaw.fill(0);
  }
}
