import { encryptYoutubeRefreshToken, decryptYoutubeRefreshToken } from './youtube-oauth-credential-vault';
import { rotateOwnerYoutubeOAuthCredential } from './youtube-oauth-credential-rotation-orchestrator';
import type { YoutubeOAuthCredentialD1Database } from './youtube-oauth-credential.d1-repository';

function encode(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export async function runYoutubeOAuthCredentialRotationOrchestrationD1Tests(
  db: YoutubeOAuthCredentialD1Database,
): Promise<Record<string, boolean>> {
  const suffix = crypto.randomUUID();
  const ownerId = `yt-rotation-owner-${suffix}`;
  const otherOwnerId = `yt-rotation-other-${suffix}`;
  const credentialId = `yt-rotation-credential-${suffix}`;
  const now = new Date().toISOString();
  const oldKey = crypto.getRandomValues(new Uint8Array(32));
  const providerKey = crypto.getRandomValues(new Uint8Array(32));
  const activeKey = crypto.getRandomValues(new Uint8Array(32));
  const keyringSecret = JSON.stringify({ old: encode(oldKey), provider: encode(providerKey), active: encode(activeKey) });
  const refreshToken = 'synthetic-refresh-token-never-live';
  const providerRotatedToken = 'synthetic-provider-rotated-token-never-live';
  const checks: Record<string, boolean> = {};
  try {
    for (const [id, label] of [[ownerId, 'Rotation owner'], [otherOwnerId, 'Rotation other owner']] as const) {
      const inserted = await db.prepare('INSERT INTO "User" ("id","fullName","email","updatedAt","passwordHash") VALUES (?,?,?,?,?)')
        .bind(id, label, `${id}@example.invalid`, now, 'synthetic-only').run();
      if (!inserted.success || inserted.meta?.changes !== 1) throw new Error('Could not create synthetic rotation owner.');
    }
    const envelope = await encryptYoutubeRefreshToken({
      accountId: credentialId, keyVersion: 'old', rawKey: oldKey, refreshToken,
    });
    const inserted = await db.prepare(`INSERT INTO "YouTubeOAuthCredential"
      ("id","ownerId","youtubeChannelId","channelTitle","envelopeVersion","keyVersion","iv","ciphertext","status","connectedAt","revokedAt","createdAt","updatedAt")
      VALUES (?,?,?,?,?,?,?,?, 'ACTIVE', ?, NULL, ?, ?)`)
      .bind(credentialId, ownerId, `UC-${suffix}`, 'Synthetic', envelope.envelopeVersion,
        envelope.keyVersion, envelope.iv, envelope.ciphertext, now, now, now).run();
    checks.encryptedCredentialSeeded = inserted.success && inserted.meta?.changes === 1;
    const providerEnvelope = await encryptYoutubeRefreshToken({
      accountId: credentialId, keyVersion: 'provider', rawKey: providerKey,
      refreshToken: providerRotatedToken,
    });
    const pendingRecord: import('./youtube-oauth-refresh-recovery-journal.do').YoutubeOAuthRefreshJournalRecord = {
      version: 1, ownerId, credentialId, operationId: `rotation-pending-${suffix}`,
      auditEventId: `rotation-refresh-audit-${suffix}`,
      expectedEnvelope: envelope, envelope: providerEnvelope,
      createdAt: now, expiresAt: new Date(Date.now() + 60_000).toISOString(), status: 'PENDING',
    };
    let journalCompleted = false;
    let journalConflicted = false;
    let operationLock: {
      ownerId: string; operation: 'REFRESH' | 'KEY_ROTATION'; operationId: string;
      phase: 'ACQUIRED' | 'RECOVERY_ONLY' | 'SAFE_TO_RELEASE'; acquiredAt: string;
    } | null = null;
    const journal = {
      async getPending(input: { ownerId: string; credentialId: string }) {
        return input.ownerId === ownerId && input.credentialId === credentialId && !journalCompleted
          ? pendingRecord : null;
      },
      async complete(input: { ownerId: string; credentialId: string; operationId: string }) {
        journalCompleted = input.ownerId === ownerId && input.credentialId === credentialId &&
          input.operationId === pendingRecord.operationId;
      },
      async markConflict() {
        journalConflicted = true;
        pendingRecord.status = 'CONFLICTED';
      },
      async getOperationLock(input: { ownerId: string; credentialId: string }) {
        if (!operationLock || input.ownerId !== operationLock.ownerId || input.credentialId !== credentialId) return null;
        const { ownerId: _ownerId, ...visible } = operationLock;
        return visible;
      },
      async acquireOperation(input: { ownerId: string; credentialId: string; operationId: string; operation: 'REFRESH' | 'KEY_ROTATION' }) {
        if (operationLock) throw new Error('YouTube credential is busy with another operation.');
        if (!journalCompleted && (pendingRecord.status !== 'PENDING' ||
            input.operation !== 'REFRESH' || input.operationId !== pendingRecord.operationId)) {
          throw new Error('Pending refresh journal requires its exact refresh lock.');
        }
        operationLock = { ...input, phase: 'ACQUIRED', acquiredAt: now };
      },
      async markOperationRecoveryOnly(input: { ownerId: string; credentialId: string; operationId: string }) {
        if (!operationLock || operationLock.ownerId !== input.ownerId || operationLock.operation !== 'REFRESH' ||
            operationLock.operationId !== input.operationId || journalCompleted ||
            pendingRecord.status !== 'PENDING') {
          throw new Error('Recovery-only transition is not authorized.');
        }
        operationLock.phase = 'RECOVERY_ONLY';
      },
      async markOperationSafeToRelease(input: { ownerId: string; credentialId: string; operationId: string }) {
        if (!operationLock || operationLock.ownerId !== input.ownerId || operationLock.operationId !== input.operationId ||
            journalConflicted || pendingRecord.status === 'CONFLICTED' || !journalCompleted) {
          throw new Error('Operation is not safe to release.');
        }
        operationLock.phase = 'SAFE_TO_RELEASE';
      },
      async releaseOperation(input: { ownerId: string; credentialId: string; operationId: string }) {
        if (!operationLock || operationLock.ownerId !== input.ownerId || operationLock.operationId !== input.operationId ||
            operationLock.phase !== 'SAFE_TO_RELEASE') throw new Error('Operation lock cannot be released.');
        operationLock = null;
      },
    };

    const wrongOwner = await rotateOwnerYoutubeOAuthCredential({
      db, credentialId, ownerId: otherOwnerId, keyringSecret, activeKeyVersion: 'active', now,
    });
    checks.otherOwnerCannotRotate = wrongOwner === 'not_found';

    const recoveryOnly = await rotateOwnerYoutubeOAuthCredential({
      db, credentialId, ownerId, keyringSecret, activeKeyVersion: 'active', now, journal,
    });
    checks.pendingProviderRotationRecoveredWithoutRotating = recoveryOnly === 'recovered' &&
      journalCompleted && !journalConflicted;

    const afterRecovery = await db.prepare('SELECT "keyVersion","iv","ciphertext","status" FROM "YouTubeOAuthCredential" WHERE "id"=?')
      .bind(credentialId).first<{keyVersion:string;iv:string|null;ciphertext:string|null;status:string}>();
    checks.recoveryInvocationDoesNotRotateKey = afterRecovery?.keyVersion === 'provider';

    const rotated = await rotateOwnerYoutubeOAuthCredential({
      db, credentialId, ownerId, keyringSecret, activeKeyVersion: 'active', now, journal,
    });
    checks.ownerRotationSucceeded = rotated === 'rotated';

    // Simulate a crash after durable rotation and SAFE_TO_RELEASE, before
    // releasing the lock. A retry must finish only the release.
    operationLock = {
      ownerId, credentialId, operationId: `interrupted-safe-release-${suffix}`,
      operation: 'KEY_ROTATION', phase: 'SAFE_TO_RELEASE', acquiredAt: now,
    };
    const rotationAuditBeforeReleaseRetry = await db.prepare(
      'SELECT COUNT(*) AS count FROM "YouTubeOAuthAuditEvent" WHERE "ownerId"=? AND "eventType"=? AND "outcome"=?',
    ).bind(ownerId, 'ROTATED', 'SUCCESS').first<{count:number}>();
    const safeReleaseRetry = await rotateOwnerYoutubeOAuthCredential({
      db, credentialId, ownerId, keyringSecret, activeKeyVersion: 'active', now, journal,
    });
    const rotationAuditAfterReleaseRetry = await db.prepare(
      'SELECT COUNT(*) AS count FROM "YouTubeOAuthAuditEvent" WHERE "ownerId"=? AND "eventType"=? AND "outcome"=?',
    ).bind(ownerId, 'ROTATED', 'SUCCESS').first<{count:number}>();
    checks.safeReleaseCrashRecoveryDoesNotRotateAgain = safeReleaseRetry === 'already_current' &&
      operationLock === null && rotationAuditBeforeReleaseRetry?.count === 1 &&
      rotationAuditAfterReleaseRetry?.count === 1;

    const stored = await db.prepare('SELECT "keyVersion","iv","ciphertext","status" FROM "YouTubeOAuthCredential" WHERE "id"=?')
      .bind(credentialId).first<{keyVersion:string;iv:string|null;ciphertext:string|null;status:string}>();
    checks.activeKeyVersionPersisted = stored?.keyVersion === 'active' && stored.status === 'ACTIVE' &&
      typeof stored.iv === 'string' && typeof stored.ciphertext === 'string';
    if (stored?.iv && stored.ciphertext) {
      const recovered = await decryptYoutubeRefreshToken({
        accountId: credentialId, rawKey: activeKey,
        envelope: { envelopeVersion: 1, keyVersion: 'active', iv: stored.iv, ciphertext: stored.ciphertext },
      });
      checks.refreshTokenSurvivesRotation = recovered === providerRotatedToken;
    } else checks.refreshTokenSurvivesRotation = false;

    const second = await rotateOwnerYoutubeOAuthCredential({
      db, credentialId, ownerId, keyringSecret, activeKeyVersion: 'active', now, journal,
    });
    checks.repeatRotationIsNoOp = second === 'already_current';

    let missingConfigurationRejected = false;
    try {
      await rotateOwnerYoutubeOAuthCredential({
        db, credentialId, ownerId, activeKeyVersion: 'active', now,
      });
    } catch (error) {
      missingConfigurationRejected = error instanceof Error &&
        error.message === 'YouTube credential rotation is not configured.';
    }
    checks.missingKeyringFailsClosed = missingConfigurationRejected;
    let missingJournalRejected = false;
    try {
      await rotateOwnerYoutubeOAuthCredential({
        db, credentialId, ownerId, keyringSecret, activeKeyVersion: 'active', now,
      });
    } catch (error) {
      missingJournalRejected = error instanceof Error &&
        error.message === 'YouTube refresh recovery journal is not configured.';
    }
    checks.missingRecoveryJournalFailsClosed = missingJournalRejected;

    const auditRows = await db.prepare('SELECT "eventType","outcome" FROM "YouTubeOAuthAuditEvent" WHERE "ownerId"=?')
      .bind(ownerId).all<{eventType:string;outcome:string}>();
    checks.successfulRotationIsAudited = (auditRows.results ?? []).filter((row) =>
      row.eventType === 'ROTATED' && row.outcome === 'SUCCESS').length === 1;
    checks.recoveredProviderRefreshIsAudited = (auditRows.results ?? []).filter((row) =>
      row.eventType === 'REFRESHED' && row.outcome === 'SUCCESS').length === 1;

    // Simulate a D1 persistence error after lock acquisition. The lock must
    // remain ACQUIRED; a retry must not assume the rotation did not partially run.
    await db.prepare('UPDATE "YouTubeOAuthCredential" SET "keyVersion"=?,"iv"=?,"ciphertext"=? WHERE "id"=?')
      .bind(envelope.keyVersion, envelope.iv, envelope.ciphertext, credentialId).run();
    let persistenceFailureRejected = false;
    const failingDb: YoutubeOAuthCredentialD1Database = {
      prepare: (sql) => db.prepare(sql),
      batch: async (_statements) => { throw new Error('synthetic ambiguous rotation persistence failure'); },
    };
    try {
      await rotateOwnerYoutubeOAuthCredential({
        db: failingDb, credentialId, ownerId, keyringSecret, activeKeyVersion: 'active', now, journal,
      });
    } catch (error) {
      persistenceFailureRejected = error instanceof Error &&
        error.message === 'synthetic ambiguous rotation persistence failure';
    }
    checks.rotationPersistenceFailureRetainsLock = persistenceFailureRejected &&
      operationLock?.operation === 'KEY_ROTATION' && operationLock.phase === 'ACQUIRED';
    let competingRetryRejected = false;
    try {
      await rotateOwnerYoutubeOAuthCredential({
        db, credentialId, ownerId, keyringSecret, activeKeyVersion: 'active', now, journal,
      });
    } catch (error) {
      competingRetryRejected = error instanceof Error &&
        error.message === 'YouTube credential is busy with an unresolved operation.';
    }
    checks.ambiguousRotationRetryFailsClosed = competingRetryRejected &&
      operationLock?.operation === 'KEY_ROTATION' && operationLock.phase === 'ACQUIRED';

    // A conflicted recovery journal is unresolved and must never authorize lock release.
    journalCompleted = false;
    journalConflicted = true;
    pendingRecord.status = 'CONFLICTED';
    operationLock = {
      ownerId, credentialId, operationId: `conflicted-recovery-${suffix}`,
      operation: 'REFRESH', phase: 'RECOVERY_ONLY', acquiredAt: now,
    };
    let conflictedJournalReleaseRejected = false;
    try {
      await journal.markOperationSafeToRelease({
        ownerId, credentialId, operationId: `conflicted-recovery-${suffix}`,
      });
    } catch (error) {
      conflictedJournalReleaseRejected = error instanceof Error &&
        error.message === 'Operation is not safe to release.';
    }
    checks.conflictedRecoveryJournalRetainsLock = conflictedJournalReleaseRejected &&
      operationLock?.phase === 'RECOVERY_ONLY';

    operationLock = null;
    let conflictedJournalCannotReconstructRefreshLock = false;
    try {
      await journal.acquireOperation({
        ownerId, credentialId, operationId: pendingRecord.operationId, operation: 'REFRESH',
      });
    } catch (error) {
      conflictedJournalCannotReconstructRefreshLock = error instanceof Error &&
        error.message === 'Pending refresh journal requires its exact refresh lock.';
    }
    checks.conflictedJournalCannotReconstructRefreshLock =
      conflictedJournalCannotReconstructRefreshLock && operationLock === null;

    operationLock = {
      ownerId, credentialId, operationId: pendingRecord.operationId,
      operation: 'REFRESH', phase: 'RECOVERY_ONLY', acquiredAt: now,
    };
    let conflictedJournalCannotEnterRecoveryOnly = false;
    try {
      await journal.markOperationRecoveryOnly({
        ownerId, credentialId, operationId: pendingRecord.operationId,
      });
    } catch (error) {
      conflictedJournalCannotEnterRecoveryOnly = error instanceof Error &&
        error.message === 'Recovery-only transition is not authorized.';
    }
    checks.conflictedJournalCannotEnterRecoveryOnly =
      conflictedJournalCannotEnterRecoveryOnly && operationLock.phase === 'RECOVERY_ONLY';

    if (Object.values(checks).some((value) => value !== true)) {
      throw new Error(`YouTube credential rotation orchestration checks failed: ${Object.entries(checks).filter(([, value]) => value !== true).map(([key]) => key).join(', ')}`);
    }
    return checks;
  } finally {
    oldKey.fill(0);
    providerKey.fill(0);
    activeKey.fill(0);
    await db.prepare('DELETE FROM "User" WHERE "id" IN (?,?)').bind(ownerId, otherOwnerId).run().catch(() => undefined);
  }
}
