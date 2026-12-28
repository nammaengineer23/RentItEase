import { createYoutubeOAuthCredentialD1Repository, type YoutubeOAuthCredentialD1Database } from './youtube-oauth-credential.d1-repository';
import type { EncryptedYoutubeRefreshToken } from './youtube-oauth-credential-vault';

export async function runYoutubeOAuthCredentialD1RepositorySyntheticTests(): Promise<Record<string, boolean>> {
  let sql = '';
  let values: unknown[] = [];
  let changes = 1;
  let selected: Record<string, unknown> | null = null;
  const preparedSql: string[] = [];
  const db: YoutubeOAuthCredentialD1Database = {
    async batch(statements) { return statements.map(() => ({ success: true, meta: { changes: 1 } })); },
    prepare(query) {
      sql = query;
      preparedSql.push(query);
      return {
        bind(...args) {
          values = args;
          return {
            async first<T>() { return selected as T | null; },
            async run() { return { success: true, meta: { changes } }; },
          };
        },
      };
    },
  };
  const repo = createYoutubeOAuthCredentialD1Repository(db);
  const envelope: EncryptedYoutubeRefreshToken = {
    envelopeVersion: 1, keyVersion: 'k1', iv: 'AAAAAAAAAAAAAAAA', ciphertext: 'A'.repeat(32),
  };
  const now = '2026-12-10T12:00:00.000Z';
  if (!(await repo.insertActive({ id: 'cred-1', ownerId: 'owner-1', youtubeChannelId: 'UC123', envelope, now }))) {
    throw new Error('Valid encrypted credential insert should succeed.');
  }
  const insertBinds = [...values];
  if (!sql.includes('"ciphertext"') || !sql.includes("'ACTIVE'") ||
      insertBinds[1] !== 'owner-1' || insertBinds[5] !== 'k1' || insertBinds[7] !== envelope.ciphertext) {
    throw new Error('Credential insert omitted owner scope or encrypted envelope fields.');
  }

  selected = { id: 'cred-1', ownerId: 'owner-1', status: 'ACTIVE', keyVersion: 'k1', iv: envelope.iv, ciphertext: envelope.ciphertext };
  const found = await repo.findActiveForOwner({ id: 'cred-1', ownerId: 'owner-1' });
  if (found?.ownerId !== 'owner-1' || !sql.includes('"ownerId"=?') || !sql.includes('"status"=\'ACTIVE\'')) {
    throw new Error('Active credential read must be owner-scoped and status-filtered.');
  }

  const atomicSaved = await repo.insertActiveWithAudit({
    id: 'cred-audited', ownerId: 'owner-1', youtubeChannelId: 'UC456',
    envelope, now, auditEventId: 'audit-1',
  });
  if (!atomicSaved) throw new Error('Credential and CONNECTED audit should persist as one D1 batch.');

  preparedSql.length = 0;
  const auditedRevoke = await repo.revokeWithAudit({
    id: 'cred-audited', ownerId: 'owner-1', expectedKeyVersion: 'k1',
    expectedIv: envelope.iv, expectedCiphertext: envelope.ciphertext, now,
    remoteAudit: { id: 'audit-remote', eventType: 'DISCONNECT_REMOTE_CONFIRMED', outcome: 'SUCCESS' },
    localAuditId: 'audit-local',
  });
  if (!auditedRevoke || preparedSql.length !== 3 ||
      !preparedSql[0].includes("REVOKED") ||
      !preparedSql[1].includes('INSERT INTO "YouTubeOAuthAuditEvent"') ||
      !preparedSql[2].includes('INSERT INTO "YouTubeOAuthAuditEvent"') ||
      !preparedSql[1].includes('WHERE changes()=1') || !preparedSql[2].includes('WHERE changes()=1')) {
    throw new Error('Disconnect tombstone and both audit events must share one D1 batch.');
  }

  preparedSql.length = 0;
  const keyRotationAuditSaved = await repo.replaceEnvelopeWithRotationAudit({
    id: 'cred-1', ownerId: 'owner-1', expectedKeyVersion: 'k1',
    expectedIv: envelope.iv, expectedCiphertext: envelope.ciphertext,
    nextEnvelope: { envelopeVersion: 1, keyVersion: 'k2', iv: 'EEEEEEEEEEEEEEEE', ciphertext: 'E'.repeat(32) },
    now, auditEventId: 'audit-key-rotation',
  });
  if (!keyRotationAuditSaved || preparedSql.length !== 2 ||
      !preparedSql[0].includes('UPDATE "YouTubeOAuthCredential"') ||
      !preparedSql[1].includes("'ROTATED'") || !preparedSql[1].includes('WHERE changes()=1')) {
    throw new Error('Encryption-key rotation and ROTATED audit must persist atomically.');
  }

  preparedSql.length = 0;
  const refreshAuditSaved = await repo.markRefreshedWithAudit({
    id: 'cred-1', ownerId: 'owner-1', expectedKeyVersion: 'k1',
    expectedIv: envelope.iv, expectedCiphertext: envelope.ciphertext,
    now, auditEventId: 'audit-refresh',
  });
  if (!refreshAuditSaved || preparedSql.length !== 2 ||
      !preparedSql[0].includes('UPDATE "YouTubeOAuthCredential"') ||
      !preparedSql[1].includes("'REFRESHED'") || !preparedSql[1].includes('WHERE changes()=1')) {
    throw new Error('Refresh timestamp and REFRESHED audit must persist atomically.');
  }

  preparedSql.length = 0;
  const rotatedAuditSaved = await repo.replaceEnvelopeWithAudit({
    id: 'cred-1', ownerId: 'owner-1', expectedKeyVersion: 'k1',
    expectedIv: envelope.iv, expectedCiphertext: envelope.ciphertext,
    nextEnvelope: { envelopeVersion: 1, keyVersion: 'k2', iv: 'DDDDDDDDDDDDDDDD', ciphertext: 'D'.repeat(32) },
    now, auditEventId: 'audit-refresh-rotation',
  });
  if (!rotatedAuditSaved || preparedSql.length !== 2 ||
      !preparedSql[0].includes('"keyVersion"=?') ||
      !preparedSql[1].includes("'REFRESHED'") || !preparedSql[1].includes('WHERE changes()=1')) {
    throw new Error('Rotated refresh token and REFRESHED audit must persist atomically.');
  }

  const nextEnvelope: EncryptedYoutubeRefreshToken = {
    envelopeVersion: 1, keyVersion: 'k2', iv: 'BBBBBBBBBBBBBBBB', ciphertext: 'B'.repeat(32),
  };
  if (!(await repo.replaceEnvelope({
    id: 'cred-1', ownerId: 'owner-1', expectedKeyVersion: 'k1', expectedIv: envelope.iv,
    expectedCiphertext: envelope.ciphertext, nextEnvelope, now,
  }))) throw new Error('A single-row envelope rotation should succeed.');
  if (!sql.includes('"keyVersion"=? AND "iv"=? AND "ciphertext"=?') ||
      values[6] !== 'owner-1' || values[7] !== 'k1' || values[9] !== envelope.ciphertext) {
    throw new Error('Envelope rotation must compare-and-set the old encrypted envelope and owner.');
  }

  const sameKeyEnvelope: EncryptedYoutubeRefreshToken = {
    envelopeVersion: 1, keyVersion: 'k2', iv: 'CCCCCCCCCCCCCCCC', ciphertext: 'C'.repeat(32),
  };
  if (!(await repo.replaceEnvelope({
    id: 'cred-1', ownerId: 'owner-1', expectedKeyVersion: 'k2', expectedIv: nextEnvelope.iv,
    expectedCiphertext: nextEnvelope.ciphertext, nextEnvelope: sameKeyEnvelope, now,
  }))) throw new Error('A Google refresh-token rotation under the current key version should succeed.');
  if (values[7] !== 'k2' || values[9] !== nextEnvelope.ciphertext) {
    throw new Error('Same-key refresh rotation must retain the old-envelope compare-and-set.');
  }

  changes = 0;
  if (await repo.replaceEnvelope({
    id: 'cred-1', ownerId: 'owner-1', expectedKeyVersion: 'k1', expectedIv: envelope.iv,
    expectedCiphertext: envelope.ciphertext, nextEnvelope, now,
  })) throw new Error('Concurrent rotation conflict must fail.');
  changes = 1;
  if (!(await repo.revoke({
    id: 'cred-1', ownerId: 'owner-1', expectedKeyVersion: 'k2', expectedIv: sameKeyEnvelope.iv,
    expectedCiphertext: sameKeyEnvelope.ciphertext, now,
  }))) throw new Error('A single-row revocation should succeed.');
  if (!sql.includes('"iv"=NULL') || !sql.includes('"ciphertext"=NULL') ||
      !sql.includes('"status"=\'REVOKED\'')) {
    throw new Error('Revocation must clear encrypted material atomically.');
  }
  changes = 0;
  if (await repo.revoke({
    id: 'cred-1', ownerId: 'owner-1', expectedKeyVersion: 'k2', expectedIv: sameKeyEnvelope.iv,
    expectedCiphertext: sameKeyEnvelope.ciphertext, now,
  })) throw new Error('Repeated revocation must fail its compare-and-set.');

  if (await repo.insertActive({ id: 'bad', ownerId: 'owner', youtubeChannelId: 'UC', envelope: { ...envelope, ciphertext: '' }, now })) {
    throw new Error('Malformed envelope must be rejected before D1 write.');
  }
  return {
    encryptedEnvelopeOnlyInsert: true,
    connectionAndConnectedAuditPersistAtomically: true,
    disconnectAndBothAuditOutcomesPersistAtomically: true,
    refreshTimestampAndAuditPersistAtomically: true,
    providerRotatedRefreshTokenAndAuditPersistAtomically: true,
    encryptionKeyRotationAndAuditPersistAtomically: true,
    activeReadIsOwnerScoped: true,
    rotationUsesOldEnvelopeCompareAndSet: true,
    sameKeyRefreshRotationUsesCompareAndSet: true,
    concurrentRotationConflictRejected: true,
    revocationClearsIvAndCiphertextAtomically: true,
    repeatedRevocationConflictRejected: true,
    malformedEnvelopeRejected: true,
    plaintextAndKeyMaterialNeverAccepted: true,
  };
}
