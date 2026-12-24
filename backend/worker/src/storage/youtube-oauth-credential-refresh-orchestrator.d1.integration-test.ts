import { decryptYoutubeRefreshToken, encryptYoutubeRefreshToken } from './youtube-oauth-credential-vault';
import { refreshOwnerYoutubeOAuthCredential } from './youtube-oauth-credential-refresh-orchestrator';
import type { YoutubeOAuthCredentialD1Database } from './youtube-oauth-credential.d1-repository';

function encode(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export async function runYoutubeOAuthCredentialRefreshOrchestrationD1Tests(
  db: YoutubeOAuthCredentialD1Database,
): Promise<Record<string, boolean>> {
  const suffix = crypto.randomUUID();
  const ownerId = `yt-refresh-owner-${suffix}`;
  const otherOwnerId = `yt-refresh-other-${suffix}`;
  const credentialId = `yt-refresh-credential-${suffix}`;
  const outageCredentialId = `yt-refresh-d1-outage-${suffix}`;
  const journalUnavailableCredentialId = `yt-refresh-journal-unavailable-${suffix}`;
  const revokedCredentialId = `yt-refresh-revoked-race-${suffix}`;
  const now = new Date().toISOString();
  const later = new Date(Date.now() + 1000).toISOString();
  const key = crypto.getRandomValues(new Uint8Array(32));
  const keyringSecret = JSON.stringify({ active: encode(key) });
  const checks: Record<string, boolean> = {};
  let providerCalls = 0;
  const pendingJournals = new Map<string, import('./youtube-oauth-refresh-recovery-journal.do').YoutubeOAuthRefreshJournalRecord>();
  const operationLocks = new Map<string, {
    ownerId: string;
    operation: 'REFRESH' | 'KEY_ROTATION';
    operationId: string;
    phase: 'ACQUIRED' | 'RECOVERY_ONLY' | 'SAFE_TO_RELEASE';
    acquiredAt: string;
  }>();
  let lastCompletedJournal: import('./youtube-oauth-refresh-recovery-journal.do').YoutubeOAuthRefreshJournalRecord | null = null;
  let lastSavedJournalOperationId: string | null = null;
  let lastCompletedJournalOperationId: string | null = null;
  const journal = {
    async getPending(input: { ownerId: string; credentialId: string }) {
      const record = pendingJournals.get(input.credentialId) ?? null;
      return record?.ownerId === input.ownerId ? record : null;
    },
    async savePending(record: Omit<import('./youtube-oauth-refresh-recovery-journal.do').YoutubeOAuthRefreshJournalRecord, 'version' | 'status'>) {
      lastSavedJournalOperationId = record.operationId;
      pendingJournals.set(record.credentialId, { ...record, version: 1, status: 'PENDING' });
    },
    async complete(input: { credentialId: string; operationId: string }) {
      lastCompletedJournalOperationId = input.operationId;
      const record = pendingJournals.get(input.credentialId);
      if (record?.operationId === input.operationId) { lastCompletedJournal = record; pendingJournals.delete(input.credentialId); }
    },
    async markConflict(input: { credentialId: string; operationId: string }) {
      const record = pendingJournals.get(input.credentialId);
      if (record?.operationId === input.operationId) pendingJournals.set(input.credentialId, { ...record, status: 'CONFLICTED' });
    },
    async invalidate(input: { credentialId: string; operationId: string }) {
      const record = pendingJournals.get(input.credentialId);
      if (record?.operationId === input.operationId) pendingJournals.delete(input.credentialId);
    },
    async getOperationLock(input: { ownerId: string; credentialId: string }) {
      const lock = operationLocks.get(input.credentialId);
      if (!lock || lock.ownerId !== input.ownerId) return null;
      const { ownerId: _ownerId, ...publicLock } = lock;
      return publicLock;
    },
    async acquireOperation(input: { ownerId: string; credentialId: string; operationId: string; operation: 'REFRESH' | 'KEY_ROTATION' }) {
      const existing = operationLocks.get(input.credentialId);
      if (existing) throw new Error('Synthetic credential operation lock is already held.');
      operationLocks.set(input.credentialId, {
        ownerId: input.ownerId, operation: input.operation, operationId: input.operationId,
        phase: 'ACQUIRED', acquiredAt: new Date().toISOString(),
      });
    },
    async markOperationRecoveryOnly(input: { ownerId: string; credentialId: string; operationId: string }) {
      const lock = operationLocks.get(input.credentialId);
      const pending = pendingJournals.get(input.credentialId);
      if (!lock || lock.ownerId !== input.ownerId || lock.operation !== 'REFRESH' ||
          lock.operationId !== input.operationId || !pending || pending.operationId !== input.operationId ||
          pending.status !== 'PENDING') {
        throw new Error('Synthetic recovery-only transition is not authorized.');
      }
      lock.phase = 'RECOVERY_ONLY';
    },
    async markOperationSafeToRelease(input: { ownerId: string; credentialId: string; operationId: string }) {
      const lock = operationLocks.get(input.credentialId);
      if (!lock || lock.ownerId !== input.ownerId || lock.operationId !== input.operationId ||
          pendingJournals.has(input.credentialId)) {
        throw new Error('Synthetic operation is not safe to release.');
      }
      lock.phase = 'SAFE_TO_RELEASE';
    },
    async releaseOperation(input: { ownerId: string; credentialId: string; operationId: string }) {
      const lock = operationLocks.get(input.credentialId);
      if (!lock || lock.ownerId !== input.ownerId || lock.operationId !== input.operationId ||
          lock.phase !== 'SAFE_TO_RELEASE') {
        throw new Error('Synthetic operation lock cannot be released.');
      }
      operationLocks.delete(input.credentialId);
    },
  };
  let stage = 'seed synthetic owners';
  try {
    for (const [id, label] of [[ownerId, 'Refresh owner'], [otherOwnerId, 'Refresh other owner']] as const) {
      const inserted = await db.prepare('INSERT INTO "User" ("id","fullName","email","updatedAt","passwordHash") VALUES (?,?,?,?,?)')
        .bind(id, label, `${id}@example.invalid`, now, 'synthetic-only').run();
      if (!inserted.success || inserted.meta?.changes !== 1) throw new Error('Could not create synthetic refresh owner.');
    }
    stage = 'encrypt and seed credential';
    const original = await encryptYoutubeRefreshToken({
      accountId: credentialId, keyVersion: 'active', rawKey: key, refreshToken: 'synthetic-original-refresh-token',
    });
    const inserted = await db.prepare(`INSERT INTO "YouTubeOAuthCredential"
      ("id","ownerId","youtubeChannelId","channelTitle","envelopeVersion","keyVersion","iv","ciphertext","status","connectedAt","revokedAt","createdAt","updatedAt")
      VALUES (?,?,?,?,?,?,?,?,'ACTIVE',?,NULL,?,?)`)
      .bind(credentialId, ownerId, `UC-${suffix}`, 'Synthetic', original.envelopeVersion,
        original.keyVersion, original.iv, original.ciphertext, now, now, now).run();
    checks.encryptedCredentialSeeded = inserted.success && inserted.meta?.changes === 1;
    const outageOriginal = await encryptYoutubeRefreshToken({
      accountId: outageCredentialId, keyVersion: 'active', rawKey: key,
      refreshToken: 'synthetic-outage-original-refresh-token',
    });
    const outageSeeded = await db.prepare(`INSERT INTO "YouTubeOAuthCredential"
      ("id","ownerId","youtubeChannelId","channelTitle","envelopeVersion","keyVersion","iv","ciphertext","status","connectedAt","revokedAt","createdAt","updatedAt")
      VALUES (?,?,?,?,?,?,?,?,'ACTIVE',?,NULL,?,?)`)
      .bind(outageCredentialId, ownerId, `UC-${suffix}-outage`, 'Synthetic D1 outage',
        outageOriginal.envelopeVersion, outageOriginal.keyVersion, outageOriginal.iv,
        outageOriginal.ciphertext, now, now, now).run();
    checks.d1OutageCredentialSeeded = outageSeeded.success && outageSeeded.meta?.changes === 1;
    const journalUnavailableOriginal = await encryptYoutubeRefreshToken({
      accountId: journalUnavailableCredentialId, keyVersion: 'active', rawKey: key,
      refreshToken: 'synthetic-journal-unavailable-original-refresh-token',
    });
    const journalUnavailableSeeded = await db.prepare(`INSERT INTO "YouTubeOAuthCredential"
      ("id","ownerId","youtubeChannelId","channelTitle","envelopeVersion","keyVersion","iv","ciphertext","status","connectedAt","revokedAt","createdAt","updatedAt")
      VALUES (?,?,?,?,?,?,?,?,'ACTIVE',?,NULL,?,?)`)
      .bind(journalUnavailableCredentialId, ownerId, `UC-${suffix}-journal-unavailable`, 'Synthetic journal unavailable',
        journalUnavailableOriginal.envelopeVersion, journalUnavailableOriginal.keyVersion,
        journalUnavailableOriginal.iv, journalUnavailableOriginal.ciphertext, now, now, now).run();
    checks.journalUnavailableCredentialSeeded =
      journalUnavailableSeeded.success && journalUnavailableSeeded.meta?.changes === 1;
    const revokedRaceEnvelope = await encryptYoutubeRefreshToken({
      accountId: revokedCredentialId, keyVersion: 'active', rawKey: key,
      refreshToken: 'synthetic-disconnect-race-refresh-token',
    });
    const revokedRaceInserted = await db.prepare(`INSERT INTO "YouTubeOAuthCredential"
      ("id","ownerId","youtubeChannelId","channelTitle","envelopeVersion","keyVersion","iv","ciphertext","status","connectedAt","revokedAt","createdAt","updatedAt")
      VALUES (?,?,?,?,?,?,?,?,'ACTIVE',?,NULL,?,?)`)
      .bind(revokedCredentialId, ownerId, `UC-${suffix}-revoked-race`, 'Synthetic race',
        revokedRaceEnvelope.envelopeVersion, revokedRaceEnvelope.keyVersion, revokedRaceEnvelope.iv,
        revokedRaceEnvelope.ciphertext, now, now, now).run();
    checks.disconnectRaceCredentialSeeded = revokedRaceInserted.success && revokedRaceInserted.meta?.changes === 1;

    stage = 'define mocked provider';
    const refresh = async ({ refreshToken }: {clientId:string;clientSecret:string;refreshToken:string}) => {
      providerCalls++;
      if (refreshToken !== 'synthetic-original-refresh-token') throw new Error('Unexpected decrypted refresh token.');
      return { accessToken: 'synthetic-short-lived-access-token', expiresIn: 3600, tokenType: 'Bearer' as const };
    };
    stage = 'verify cross-owner denial';
    const denied = await refreshOwnerYoutubeOAuthCredential({
      db, credentialId, ownerId: otherOwnerId, keyringSecret, activeKeyVersion: 'active',
      journal,
      clientId: 'synthetic-client', clientSecret: 'synthetic-secret', now, refresh,
    });
    checks.otherOwnerCannotRefreshOrCallProvider = denied.status === 'not_found' && providerCalls === 0;

    stage = 'perform owner refresh';
    const refreshed = await refreshOwnerYoutubeOAuthCredential({
      db, credentialId, ownerId, keyringSecret, activeKeyVersion: 'active',
      journal,
      clientId: 'synthetic-client', clientSecret: 'synthetic-secret', now: later, refresh,
    });
    const afterRefresh = await db.prepare('SELECT "lastRefreshedAt","keyVersion","iv","ciphertext" FROM "YouTubeOAuthCredential" WHERE "id"=?')
      .bind(credentialId).first<{lastRefreshedAt:string|null;keyVersion:string;iv:string|null;ciphertext:string|null}>();
    checks.ownerRefreshPersistsTimestampAndReturnsAccessToken = refreshed.status === 'refreshed' &&
      refreshed.accessToken === 'synthetic-short-lived-access-token' &&
      afterRefresh?.lastRefreshedAt === later && afterRefresh.keyVersion === 'active';

    stage = 'verify timestamp and access token';
    const rotatedToken = 'synthetic-google-rotated-refresh-token';
    stage = 'persist Google rotated refresh token';
    const rotated = await refreshOwnerYoutubeOAuthCredential({
      db, credentialId, ownerId, keyringSecret, activeKeyVersion: 'active',
      journal,
      clientId: 'synthetic-client', clientSecret: 'synthetic-secret', now: later,
      refresh: async () => {
        providerCalls++;
        return { accessToken: 'synthetic-rotated-access-token', expiresIn: 3600,
          tokenType: 'Bearer' as const, rotatedRefreshToken: rotatedToken };
      },
    });
    const rotatedRow = await db.prepare('SELECT "keyVersion","iv","ciphertext" FROM "YouTubeOAuthCredential" WHERE "id"=?')
      .bind(credentialId).first<{keyVersion:string;iv:string|null;ciphertext:string|null}>();
    let rotatedTokenRecovered = false;
    if (rotatedRow?.iv && rotatedRow.ciphertext) {
      rotatedTokenRecovered = await decryptYoutubeRefreshToken({
        accountId: credentialId, rawKey: key,
        envelope: { envelopeVersion: 1, keyVersion: rotatedRow.keyVersion, iv: rotatedRow.iv, ciphertext: rotatedRow.ciphertext },
      }) === rotatedToken;
    }
    checks.googleRotatedRefreshTokenPersistedEncrypted = rotated.status === 'refreshed' &&
      rotated.accessToken === 'synthetic-rotated-access-token' && rotatedTokenRecovered;
    checks.rotationJournalClearedOnlyAfterD1Commit = !pendingJournals.has(credentialId) && lastCompletedJournal !== null;
    checks.orchestratorOperationIdIsPersistedAndCompletedUnchanged =
      typeof lastSavedJournalOperationId === 'string' && /^[0-9a-f-]{36}$/i.test(lastSavedJournalOperationId) &&
      lastCompletedJournalOperationId === lastSavedJournalOperationId &&
      lastCompletedJournal?.operationId === lastSavedJournalOperationId;

    // Simulate a Worker invocation ending after D1 committed but before journal cleanup.
    // Recovery must confirm the exact envelope/audit pair before invoking Google again.
    if (!lastCompletedJournal) throw new Error('Synthetic rotation journal was not completed.');
    pendingJournals.set(credentialId, lastCompletedJournal);
    const callsBeforeRecovery = providerCalls;
    const recoveryOnly = await refreshOwnerYoutubeOAuthCredential({
      db, credentialId, ownerId, keyringSecret, activeKeyVersion: 'active',
      journal,
      clientId: 'synthetic-client', clientSecret: 'synthetic-secret', now: later,
      refresh: async () => {
        providerCalls++;
        throw new Error('Provider must not be called during a journal recovery invocation.');
      },
    });
    checks.pendingJournalRecoveryStopsBeforeProviderCall =
      recoveryOnly.status === 'recovered' && providerCalls === callsBeforeRecovery && !pendingJournals.has(credentialId);

    const nextInvocation = await refreshOwnerYoutubeOAuthCredential({
      db, credentialId, ownerId, keyringSecret, activeKeyVersion: 'active',
      journal,
      clientId: 'synthetic-client', clientSecret: 'synthetic-secret', now: later,
      refresh: async () => {
        providerCalls++;
        return { accessToken: 'synthetic-after-recovery-access-token', expiresIn: 3600, tokenType: 'Bearer' as const };
      },
    });
    checks.nextInvocationCanRefreshAfterRecovery =
      nextInvocation.status === 'refreshed' && providerCalls === callsBeforeRecovery + 1 && !pendingJournals.has(credentialId);

    // If the independent journal is unavailable before its first durable write,
    // fail closed: never return the access token and retain the operation lock.
    const callsBeforeJournalUnavailable = providerCalls;
    const unavailableJournal = {
      ...journal,
      async savePending() {
        throw new Error('synthetic Durable Object journal unavailable before first write');
      },
    };
    let journalUnavailableFailedClosed = false;
    try {
      await refreshOwnerYoutubeOAuthCredential({
        db, credentialId: journalUnavailableCredentialId, ownerId, keyringSecret,
        activeKeyVersion: 'active', journal: unavailableJournal,
        clientId: 'synthetic-client', clientSecret: 'synthetic-secret', now: later,
        refresh: async () => {
          providerCalls++;
          return {
            accessToken: 'must-not-escape-during-journal-outage', expiresIn: 3600,
            tokenType: 'Bearer' as const,
            rotatedRefreshToken: 'synthetic-journal-outage-rotated-refresh-token',
          };
        },
      });
    } catch { journalUnavailableFailedClosed = true; }
    checks.journalUnavailableBeforeFirstWriteWithholdsAccessToken =
      journalUnavailableFailedClosed && providerCalls === callsBeforeJournalUnavailable + 1 &&
      !pendingJournals.has(journalUnavailableCredentialId) &&
      operationLocks.has(journalUnavailableCredentialId);

    // A rotated token must be journaled before D1. Simulate D1 being unavailable
    // for every persistence retry, then recover on a later invocation.
    const outageCallsBefore = providerCalls;
    const unavailableDb: YoutubeOAuthCredentialD1Database = {
      prepare: (sql) => db.prepare(sql),
      batch: async () => { throw new Error('synthetic D1 outage after journal persistence'); },
    };
    let outageFailedClosed = false;
    try {
      await refreshOwnerYoutubeOAuthCredential({
        db: unavailableDb, credentialId: outageCredentialId, ownerId, keyringSecret,
        activeKeyVersion: 'active', journal, clientId: 'synthetic-client',
        clientSecret: 'synthetic-secret', now: later,
        refresh: async () => {
          providerCalls++;
          return {
            accessToken: 'must-not-escape-during-d1-outage', expiresIn: 3600,
            tokenType: 'Bearer' as const,
            rotatedRefreshToken: 'synthetic-outage-rotated-refresh-token',
          };
        },
      });
    } catch { outageFailedClosed = true; }
    const outagePending = pendingJournals.get(outageCredentialId);
    checks.d1OutageRetainsJournalAndWithholdsAccessToken =
      outageFailedClosed && providerCalls === outageCallsBefore + 1 &&
      outagePending?.status === 'PENDING' && outagePending.ownerId === ownerId &&
      outagePending.credentialId === outageCredentialId;

    const callsBeforeOutageRecovery = providerCalls;
    const outageRecovery = await refreshOwnerYoutubeOAuthCredential({
      db, credentialId: outageCredentialId, ownerId, keyringSecret,
      activeKeyVersion: 'active', journal, clientId: 'synthetic-client',
      clientSecret: 'synthetic-secret', now: later,
      refresh: async () => {
        providerCalls++;
        throw new Error('Google must not be called during D1 outage recovery.');
      },
    });
    const outageRecoveredRow = await db.prepare(
      'SELECT "keyVersion","iv","ciphertext" FROM "YouTubeOAuthCredential" WHERE "id"=?',
    ).bind(outageCredentialId).first<{ keyVersion: string; iv: string | null; ciphertext: string | null }>();
    let outageTokenRecovered = false;
    if (outageRecoveredRow?.iv && outageRecoveredRow.ciphertext) {
      outageTokenRecovered = await decryptYoutubeRefreshToken({
        accountId: outageCredentialId, rawKey: key,
        envelope: {
          envelopeVersion: 1, keyVersion: outageRecoveredRow.keyVersion,
          iv: outageRecoveredRow.iv, ciphertext: outageRecoveredRow.ciphertext,
        },
      }) === 'synthetic-outage-rotated-refresh-token';
    }
    checks.d1OutageRecoversOnLaterInvocationWithoutAnotherProviderCall =
      outageRecovery.status === 'recovered' && providerCalls === callsBeforeOutageRecovery &&
      !pendingJournals.has(outageCredentialId) && outageTokenRecovered;

    stage = 'prepare concurrent envelope';
    const conflictEnvelope = await encryptYoutubeRefreshToken({
      accountId: credentialId, keyVersion: 'active', rawKey: key, refreshToken: 'synthetic-concurrent-refresh-token',
    });
    stage = 'verify concurrent envelope conflict';
    const conflict = await refreshOwnerYoutubeOAuthCredential({
      db, credentialId, ownerId, keyringSecret, activeKeyVersion: 'active',
      journal,
      clientId: 'synthetic-client', clientSecret: 'synthetic-secret', now: later,
      refresh: async () => {
        providerCalls++;
        await db.prepare(`UPDATE "YouTubeOAuthCredential" SET "iv"=?,"ciphertext"=? WHERE "id"=? AND "ownerId"=?`)
          .bind(conflictEnvelope.iv, conflictEnvelope.ciphertext, credentialId, ownerId).run();
        return { accessToken: 'must-not-escape-on-conflict', expiresIn: 3600, tokenType: 'Bearer' as const };
      },
    });
    checks.concurrentEnvelopeChangeDiscardsAccessToken = conflict.status === 'conflict' &&
      !('accessToken' in conflict);

    stage = 'verify disconnect wins while provider refresh is in flight';
    const raceResult = await refreshOwnerYoutubeOAuthCredential({
      db, credentialId: revokedCredentialId, ownerId, keyringSecret, activeKeyVersion: 'active',
      journal,
      clientId: 'synthetic-client', clientSecret: 'synthetic-secret', now: later,
      refresh: async () => {
        providerCalls++;
        await db.prepare(`UPDATE "YouTubeOAuthCredential" SET "status"='REVOKED',"iv"=NULL,"ciphertext"=NULL,"revokedAt"=? WHERE "id"=? AND "ownerId"=?`)
          .bind(later, revokedCredentialId, ownerId).run();
        return { accessToken: 'must-not-escape-after-disconnect', expiresIn: 3600,
          tokenType: 'Bearer' as const, rotatedRefreshToken: 'synthetic-rotated-after-disconnect' };
      },
    });
    const revokedRaceRow = await db.prepare('SELECT "status","iv","ciphertext" FROM "YouTubeOAuthCredential" WHERE "id"=?')
      .bind(revokedCredentialId).first<{status:string;iv:string|null;ciphertext:string|null}>();
    checks.disconnectRaceWithholdsAccessAndClearsJournal =
      raceResult.status === 'conflict' && !('accessToken' in raceResult) &&
      revokedRaceRow?.status === 'REVOKED' && revokedRaceRow.iv === null &&
      revokedRaceRow.ciphertext === null && !pendingJournals.has(revokedCredentialId);

    stage = 'verify concurrent envelope remains stored';
    const finalRow = await db.prepare('SELECT "status","iv","ciphertext" FROM "YouTubeOAuthCredential" WHERE "id"=?')
      .bind(credentialId).first<{status:string;iv:string|null;ciphertext:string|null}>();
    checks.concurrentEnvelopeRemainsStored = finalRow?.status === 'ACTIVE' &&
      finalRow.iv === conflictEnvelope.iv && finalRow.ciphertext === conflictEnvelope.ciphertext;
    const auditRows = await db.prepare('SELECT "eventType","outcome" FROM "YouTubeOAuthAuditEvent" WHERE "ownerId"=?')
      .bind(ownerId).all<{eventType:string;outcome:string}>();
    const auditTypes = (auditRows.results ?? []).map((row) => row.eventType);
    checks.lifecycleRefreshAndConflictAreAudited = auditTypes.filter((type) => type === 'REFRESHED').length === 4 &&
      auditTypes.filter((type) => type === 'REFRESH_CONFLICT').length === 2 &&
      auditTypes.includes('REFRESH_UNAVAILABLE');

    if (Object.values(checks).some((value) => value !== true)) {
      throw new Error(`YouTube OAuth refresh orchestration checks failed: ${Object.entries(checks).filter(([, value]) => value !== true).map(([name]) => name).join(', ')}`);
    }
    return checks;
  } catch (error) {
    throw new Error(`YouTube OAuth refresh orchestration failed during ${stage}: ${error instanceof Error ? error.message : String(error)}`);
  } finally {
    key.fill(0);
    await db.prepare('DELETE FROM "User" WHERE "id" IN (?,?)').bind(ownerId, otherOwnerId).run().catch(() => undefined);
  }
}
