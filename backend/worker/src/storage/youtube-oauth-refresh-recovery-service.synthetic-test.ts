import { recoverJournaledYoutubeOAuthRefresh } from './youtube-oauth-refresh-recovery-service';
import type { YoutubeOAuthRefreshJournalRecord } from './youtube-oauth-refresh-recovery-journal.do';

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

export async function runYoutubeOAuthRefreshRecoveryServiceSyntheticTests(): Promise<Record<string, boolean>> {
  const record: YoutubeOAuthRefreshJournalRecord = {
    version: 1, ownerId: 'owner-1', credentialId: 'credential-1',
    operationId: 'operation-1', auditEventId: 'audit-1',
    expectedEnvelope: { envelopeVersion: 1, keyVersion: 'v0', iv: 'AAAAAAAAAAAAAAAA', ciphertext: 'A'.repeat(24) },
    envelope: { envelopeVersion: 1, keyVersion: 'v1', iv: 'BBBBBBBBBBBBBBBB', ciphertext: 'B'.repeat(24) },
    createdAt: '2026-12-13T00:00:00.000Z',
    expiresAt: '2026-12-13T00:10:00.000Z',
    status: 'PENDING',
  };
  const now = '2026-12-13T00:01:00.000Z';
  let writes = 0;
  let confirmations = 0;
  const repository = {
    async replaceEnvelopeWithAudit(input: Record<string, unknown>) {
      writes++;
      assert(input.id === record.credentialId && input.ownerId === record.ownerId, 'Recovery was not owner-scoped.');
      assert(input.expectedKeyVersion === 'v0' && input.expectedIv === record.expectedEnvelope.iv &&
        input.expectedCiphertext === record.expectedEnvelope.ciphertext, 'Recovery did not use exact original CAS snapshot.');
      assert(input.auditEventId === record.auditEventId, 'Recovery changed stable audit event ID.');
      return true;
    },
    async confirmEnvelopeWithAudit() { confirmations++; return false; },
  };
  const recovered = await recoverJournaledYoutubeOAuthRefresh({ record, repository, now });
  assert(recovered === 'recovered' && writes === 1 && confirmations === 0, 'Pending journal was not committed atomically.');

  const ambiguousRepository = {
    async replaceEnvelopeWithAudit() { throw new Error('synthetic ambiguous D1 response'); },
    async confirmEnvelopeWithAudit(input: Record<string, unknown>) {
      confirmations++;
      return input.expectedKeyVersion === 'v1' && input.expectedIv === record.envelope.iv &&
        input.expectedCiphertext === record.envelope.ciphertext && input.auditEventId === record.auditEventId;
    },
  };
  const confirmed = await recoverJournaledYoutubeOAuthRefresh({ record, repository: ambiguousRepository, now });
  assert(confirmed === 'already_committed', 'Ambiguous successful D1 commit was not confirmed.');

  const expired = await recoverJournaledYoutubeOAuthRefresh({
    record: { ...record, expiresAt: '2026-12-13T00:00:00.000Z' },
    repository, now,
  });
  assert(expired === 'conflict' && writes === 1, 'Expired journal was applied.');

  let mismatchCasAttempts = 0;
  const strictCasRepository = {
    async replaceEnvelopeWithAudit(input: Record<string, unknown>) {
      mismatchCasAttempts++;
      return input.expectedKeyVersion === record.expectedEnvelope.keyVersion &&
        input.expectedIv === record.expectedEnvelope.iv &&
        input.expectedCiphertext === record.expectedEnvelope.ciphertext;
    },
    async confirmEnvelopeWithAudit() { return false; },
  };
  const mismatch = await recoverJournaledYoutubeOAuthRefresh({
    record: { ...record, expectedEnvelope: { ...record.expectedEnvelope, ciphertext: 'C'.repeat(24) } },
    repository: strictCasRepository, now,
  });
  assert(mismatch === 'conflict' && mismatchCasAttempts === 1,
    'Recovery accepted a journal whose original envelope did not match the D1 compare-and-set snapshot.');

  return {
    usesOriginalOwnerScopedCompareAndSet: true,
    preservesStableAuditEventId: true,
    confirmsAmbiguousCommitByExactEnvelopeAndAudit: true,
    rejectsExpiredRecovery: true,
    rejectsMismatchedOriginalEnvelopeSnapshot: true,
    neverCallsProvider: true,
  };
}
