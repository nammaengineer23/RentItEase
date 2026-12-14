import { decryptYoutubeRefreshToken, encryptYoutubeRefreshToken, type EncryptedYoutubeRefreshToken } from './youtube-oauth-credential-vault';
import type { StoredYoutubeOAuthCredential } from './youtube-oauth-credential.d1-repository';
import type { createYoutubeOAuthKeyring } from './youtube-oauth-keyring';
import type { YoutubeAccessToken } from './youtube-oauth-token';
import type { YoutubeOAuthRefreshJournalRecord } from './youtube-oauth-refresh-recovery-journal.do';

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
  confirmEnvelopeWithAudit(input: {
    id: string; ownerId: string; expectedKeyVersion: string; expectedIv: string;
    expectedCiphertext: string; auditEventId: string; eventType: 'REFRESHED';
  }): Promise<boolean>;
};
type RefreshJournal = {
  savePending(record: Omit<YoutubeOAuthRefreshJournalRecord, 'version' | 'status'>): Promise<void>;
  complete(input: { ownerId: string; credentialId: string; operationId: string }): Promise<void>;
  markConflict(input: { ownerId: string; credentialId: string; operationId: string }): Promise<void>;
};

export type YoutubeOAuthRefreshResult =
  | { status: 'refreshed'; accessToken: string; expiresIn: number; tokenType: 'Bearer' }
  | { status: 'conflict' };

/** Rotated provider tokens are journaled before D1 persistence and never returned until both stores agree. */
export async function refreshStoredYoutubeOAuthCredential(input: {
  credential: StoredYoutubeOAuthCredential;
  keyring: Keyring;
  repository: CredentialRepository;
  journal: RefreshJournal;
  /** Shared with the orchestrator lock so recovery can prove operation ownership. */
  operationId?: string;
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
      envelopeVersion: credential.envelopeVersion, keyVersion: credential.keyVersion,
      iv: credential.iv, ciphertext: credential.ciphertext,
    };
    const refreshToken = await decryptYoutubeRefreshToken({
      accountId: credential.id, rawKey: oldKey, envelope,
    });
    const token = await input.refresh({
      clientId: input.clientId, clientSecret: input.clientSecret, refreshToken,
    });
    if (!token || token.tokenType !== 'Bearer' || !token.accessToken ||
        token.accessToken.length > 8192 || /[\r\n]/.test(token.accessToken) ||
        !Number.isFinite(token.expiresIn) || token.expiresIn < 60 || token.expiresIn > 86400 ||
        (token.rotatedRefreshToken !== undefined &&
          (!token.rotatedRefreshToken || token.rotatedRefreshToken.length > 16_384 || /[\r\n]/.test(token.rotatedRefreshToken)))) {
      throw new Error('The YouTube OAuth refresh result is invalid.');
    }

    if (token.rotatedRefreshToken) {
      activeKey = input.keyring.resolve(input.keyring.activeVersion);
      const nextEnvelope = await encryptYoutubeRefreshToken({
        accountId: credential.id, keyVersion: input.keyring.activeVersion,
        rawKey: activeKey, refreshToken: token.rotatedRefreshToken,
      });
      const operationId = input.operationId ?? crypto.randomUUID();
      const auditEventId = crypto.randomUUID();
      // This independent durable write MUST succeed before attempting the D1 CAS.
      await input.journal.savePending({
        ownerId: credential.ownerId, credentialId: credential.id, operationId, auditEventId,
        expectedEnvelope: envelope, envelope: nextEnvelope,
        createdAt: input.now, expiresAt: new Date(Date.parse(input.now) + 24 * 60 * 60_000).toISOString(),
      });
      const persistenceInput = {
        id: credential.id, ownerId: credential.ownerId,
        expectedKeyVersion: credential.keyVersion, expectedIv: credential.iv,
        expectedCiphertext: credential.ciphertext, nextEnvelope,
        now: input.now, auditEventId,
      };
      let persisted = false;
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          persisted = await input.repository.replaceEnvelopeWithAudit(persistenceInput);
          if (persisted) break;
          await input.journal.markConflict({
            ownerId: credential.ownerId, credentialId: credential.id, operationId,
          });
          return { status: 'conflict' };
        } catch {
          try {
            persisted = await input.repository.confirmEnvelopeWithAudit({
              id: credential.id, ownerId: credential.ownerId,
              expectedKeyVersion: nextEnvelope.keyVersion, expectedIv: nextEnvelope.iv,
              expectedCiphertext: nextEnvelope.ciphertext, auditEventId, eventType: 'REFRESHED',
            });
            if (persisted) break;
          } catch {
            // Retain the durable journal and retry only D1; never call Google again here.
          }
        }
      }
      if (!persisted) throw new Error('YouTube refresh token replacement is journaled but D1 confirmation is unavailable.');
      // A failure here intentionally withholds the access token; next invocation recovers idempotently.
      await input.journal.complete({
        ownerId: credential.ownerId, credentialId: credential.id, operationId,
      });
    } else {
      const persisted = await input.repository.markRefreshedWithAudit({
        id: credential.id, ownerId: credential.ownerId,
        expectedKeyVersion: credential.keyVersion, expectedIv: credential.iv,
        expectedCiphertext: credential.ciphertext, now: input.now, auditEventId: crypto.randomUUID(),
      });
      if (!persisted) return { status: 'conflict' };
    }
    return { status: 'refreshed', accessToken: token.accessToken, expiresIn: token.expiresIn, tokenType: 'Bearer' };
  } finally {
    oldKey?.fill(0);
    activeKey?.fill(0);
  }
}
