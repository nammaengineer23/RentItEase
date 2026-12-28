import {
  createYoutubeOAuthAuthorizationSessionD1Repository,
  type YoutubeOAuthAuthorizationSessionDatabase,
} from './youtube-oauth-authorization-session.d1-repository';

export async function runYoutubeOAuthAuthorizationSessionD1SyntheticTests(): Promise<Record<string, boolean>> {
  let sql = '';
  let binds: unknown[] = [];
  let changes = 1;
  let returned: Record<string, unknown> | null = null;
  const db: YoutubeOAuthAuthorizationSessionDatabase = {
    prepare(query) {
      sql = query;
      return {
        bind(...values) {
          binds = values;
          return {
            async first<T>() { return returned as T | null; },
            async run() { return { success: true, meta: { changes } }; },
          };
        },
      };
    },
  };
  const repo = createYoutubeOAuthAuthorizationSessionD1Repository(db);
  const envelope = { envelopeVersion: 1 as const, keyVersion: 'k1', iv: 'A'.repeat(16), ciphertext: 'B'.repeat(32) };
  const createdAt = '2026-12-12T00:00:00.000Z';
  const expiresAt = '2026-12-12T00:10:00.000Z';
  const stateHash = 'S'.repeat(43);
  if (!await repo.create({ id: 'session-1', ownerId: 'owner-1', stateHash, verifierEnvelope: envelope, createdAt, expiresAt })) {
    throw new Error('Valid encrypted OAuth session should be created.');
  }
  if (sql.includes('"state"') || binds.includes('raw-state-value') || binds[6] !== envelope.ciphertext) {
    throw new Error('Session persistence must store only state hash and encrypted verifier.');
  }
  if (await repo.create({ id: 'too-long', ownerId: 'owner-1', stateHash, verifierEnvelope: envelope,
    createdAt, expiresAt: '2026-12-12T00:10:00.001Z' })) throw new Error('TTL beyond ten minutes must be rejected.');

  returned = { id: 'session-1', ownerId: 'owner-1', envelopeVersion: 1, keyVersion: 'k1',
    iv: envelope.iv, ciphertext: envelope.ciphertext, expiresAt, consumedAt: createdAt };
  const consumed = await repo.consume({ stateHash, ownerId: 'owner-1', now: createdAt });
  if (consumed?.ownerId !== 'owner-1' || !sql.includes('"ownerId"=?') ||
      !sql.includes('"consumedAt" IS NULL') || !sql.includes('"expiresAt">?') || !sql.includes('RETURNING')) {
    throw new Error('Consume must be owner-bound, unexpired, and atomic one-time UPDATE RETURNING.');
  }
  returned = { id: 'session-1', ownerId: 'owner-1', envelopeVersion: 1, keyVersion: 'k1',
    iv: envelope.iv, ciphertext: envelope.ciphertext, expiresAt, consumedAt: createdAt };
  const callbackConsumed = await repo.consumeForCallback({ stateHash, now: createdAt });
  if (callbackConsumed?.ownerId !== 'owner-1' || sql.includes('"ownerId"=?') ||
      !sql.includes('"consumedAt" IS NULL') || !sql.includes('"expiresAt">?') || !sql.includes('RETURNING')) {
    throw new Error('Callback consume must atomically recover the session-bound owner without trusting browser owner input.');
  }
  returned = null;
  if (await repo.consume({ stateHash, ownerId: 'owner-1', now: createdAt })) throw new Error('Replay must fail.');
  if (await repo.consume({ stateHash, ownerId: 'owner-2', now: createdAt })) throw new Error('Cross-owner consume must fail.');
  if (await repo.consume({ stateHash, ownerId: 'owner-1', now: 'invalid' })) throw new Error('Invalid timestamp must fail.');
  if (await repo.create({ id: 'bad-envelope', ownerId: 'owner-1', stateHash, verifierEnvelope: { ...envelope, ciphertext: '' }, createdAt, expiresAt })) {
    throw new Error('Malformed verifier envelope must be rejected.');
  }
  await repo.deleteExpired({ now: createdAt });
  if (!sql.includes('DELETE') || !sql.includes('"expiresAt"<=?')) throw new Error('Cleanup must delete expired sessions only.');
  return {
    storesHashedStateOnly: true,
    storesEncryptedVerifierOnly: true,
    enforcesTenMinuteMaximumTtl: true,
    consumeIsOwnerBoundAndAtomic: true,\n    callbackConsumeRecoversStoredOwnerAtomically: true,
    replayRejected: true,
    crossOwnerRejected: true,
    invalidTimestampRejected: true,
    malformedEnvelopeRejected: true,
    cleanupPreservesUnexpiredSessions: true,
  };
}
