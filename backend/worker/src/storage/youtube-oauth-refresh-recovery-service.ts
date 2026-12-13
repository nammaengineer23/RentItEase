import type { EncryptedYoutubeRefreshToken } from './youtube-oauth-credential-vault';
import type { YoutubeOAuthRefreshJournalRecord } from './youtube-oauth-refresh-recovery-journal.do';

type RecoveryRepository = {
  replaceEnvelopeWithAudit(input: {
    id: string; ownerId: string; expectedKeyVersion: string; expectedIv: string;
    expectedCiphertext: string; nextEnvelope: EncryptedYoutubeRefreshToken;
    now: string; auditEventId: string;
  }): Promise<boolean>;
  confirmEnvelopeWithAudit(input: {
    id: string; ownerId: string; expectedKeyVersion: string; expectedIv: string;
    expectedCiphertext: string; auditEventId: string; eventType: 'REFRESHED';
  }): Promise<boolean>;
};

export type YoutubeOAuthRefreshRecoveryOutcome =
  | 'recovered'
  | 'already_committed'
  | 'conflict';

/**
 * Applies a journaled provider rotation without contacting Google.
 * The journal is trusted only after the caller has authenticated its Durable Object
 * namespace identity and checked ownerId/credentialId against the D1 row.
 */
export async function recoverJournaledYoutubeOAuthRefresh(input: {
  record: YoutubeOAuthRefreshJournalRecord;
  repository: RecoveryRepository;
  now: string;
}): Promise<YoutubeOAuthRefreshRecoveryOutcome> {
  const { record } = input;
  if (record.version !== 1 || record.status !== 'PENDING' ||
      !record.ownerId || !record.credentialId || !record.operationId ||
      !Number.isFinite(Date.parse(input.now)) ||
      !Number.isFinite(Date.parse(record.expiresAt)) ||
      Date.parse(record.expiresAt) <= Date.parse(input.now)) {
    return 'conflict';
  }
  const expected = record.expectedEnvelope;
  const next = record.envelope;
  if (!expected || !next || expected.envelopeVersion !== 1 || next.envelopeVersion !== 1 ||
      !expected.keyVersion || !expected.iv || !expected.ciphertext ||
      !next.keyVersion || !next.iv || !next.ciphertext ||
      (expected.keyVersion === next.keyVersion && expected.iv === next.iv &&
        expected.ciphertext === next.ciphertext)) {
    return 'conflict';
  }

  try {
    const committed = await input.repository.replaceEnvelopeWithAudit({
      id: record.credentialId,
      ownerId: record.ownerId,
      expectedKeyVersion: expected.keyVersion,
      expectedIv: expected.iv,
      expectedCiphertext: expected.ciphertext,
      nextEnvelope: next,
      now: input.now,
      auditEventId: record.auditEventId,
    });
    if (committed) return 'recovered';
  } catch {
    // D1 batch outcome can be ambiguous; confirm the exact replacement and audit ID.
  }

  try {
    const confirmed = await input.repository.confirmEnvelopeWithAudit({
      id: record.credentialId,
      ownerId: record.ownerId,
      expectedKeyVersion: next.keyVersion,
      expectedIv: next.iv,
      expectedCiphertext: next.ciphertext,
      auditEventId: record.auditEventId,
      eventType: 'REFRESHED',
    });
    if (confirmed) return 'already_committed';
  } catch {
    // Caller must retain the journal and retry on a later invocation.
  }
  return 'conflict';
}
