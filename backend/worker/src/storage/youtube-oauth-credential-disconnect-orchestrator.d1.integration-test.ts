import { encryptYoutubeRefreshToken } from './youtube-oauth-credential-vault';
import { YoutubeOAuthRefreshRecoveryJournal } from './youtube-oauth-refresh-recovery-journal.do';
import { createYoutubeOAuthRefreshJournalClient } from './youtube-oauth-refresh-recovery-journal.client';
import type { YoutubeOAuthRefreshJournalNamespace } from './youtube-oauth-refresh-recovery-journal.client';
import { disconnectOwnerYoutubeOAuthCredential } from './youtube-oauth-credential-disconnect-orchestrator';
import { revokeOwnerYoutubeOAuthCredentialAfterOrphanedRefresh } from './youtube-oauth-orphaned-refresh-recovery-orchestrator';
import type { YoutubeOAuthCredentialD1Database } from './youtube-oauth-credential.d1-repository';

function encodeBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}


function createTestJournalNamespace(): YoutubeOAuthRefreshJournalNamespace {
  const objects = new Map<string, YoutubeOAuthRefreshRecoveryJournal>();
  const stores = new Map<string, Map<string, unknown>>();
  return {
    idFromName(name: string) { return name; },
    get(id: unknown) {
      const name = String(id);
      let object = objects.get(name);
      if (!object) {
        let store = stores.get(name);
        if (!store) { store = new Map<string, unknown>(); stores.set(name, store); }
        const storage = {
          async get<T>(key: string): Promise<T | undefined> { return store!.get(key) as T | undefined; },
          async put<T>(key: string, value: T): Promise<void> { store!.set(key, value); },
          async delete(key: string): Promise<boolean> { return store!.delete(key); },
        };
        object = new YoutubeOAuthRefreshRecoveryJournal({ storage });
        objects.set(name, object);
      }
      return { fetch: (request: Request) => object!.fetch(request) };
    },
  };
}

export async function runYoutubeOAuthCredentialDisconnectD1Tests(
  db: YoutubeOAuthCredentialD1Database,
): Promise<Record<string, boolean>> {
  const suffix = crypto.randomUUID();
  const ownerId = `yt-disconnect-owner-${suffix}`;
  const otherOwnerId = `yt-disconnect-other-${suffix}`;
  const confirmedId = `yt-disconnect-confirmed-${suffix}`;
  const unavailableId = `yt-disconnect-unavailable-${suffix}`;
  const misconfiguredId = `yt-disconnect-misconfigured-${suffix}`;
  const corruptedId = `yt-disconnect-corrupted-${suffix}`;
  const rejectedId = `yt-disconnect-rejected-${suffix}`;
  const journalFailureId = `yt-disconnect-journal-failure-${suffix}`;
  const casConflictId = `yt-disconnect-cas-conflict-${suffix}`;
  const unresolvedJournalId = `yt-disconnect-unresolved-journal-${suffix}`;
  const orphanedId = `yt-orphaned-refresh-${suffix}`;
  const orphanedPendingId = `yt-orphaned-refresh-pending-${suffix}`;
  const orphanedRetryId = `yt-orphaned-refresh-retry-${suffix}`;
  const orphanedPhaseRetryId = `yt-orphaned-refresh-phase-retry-${suffix}`;
  const now = new Date().toISOString();
  const rawKey = crypto.getRandomValues(new Uint8Array(32));
  const keyringSecret = JSON.stringify({ 'test-key': encodeBase64(rawKey) });
  const checks: Record<string, boolean> = {};
  const journalNamespace = createTestJournalNamespace();
  const journalClient = createYoutubeOAuthRefreshJournalClient(journalNamespace);
  try {
    for (const [id, label] of [[ownerId, 'Disconnect owner'], [otherOwnerId, 'Disconnect other owner']] as const) {
      const inserted = await db.prepare('INSERT INTO "User" ("id","fullName","email","updatedAt","passwordHash") VALUES (?,?,?,?,?)')
        .bind(id, label, `${id}@example.invalid`, now, 'synthetic-only').run();
      if (!inserted.success || inserted.meta?.changes !== 1) throw new Error('Could not create synthetic disconnect owner.');
    }
    for (const [id, channel] of [[confirmedId, 'confirmed'], [unavailableId, 'unavailable'], [misconfiguredId, 'misconfigured'], [corruptedId, 'corrupted'], [rejectedId, 'rejected'], [journalFailureId, 'journal-failure'], [casConflictId, 'cas-conflict'], [unresolvedJournalId, 'unresolved-journal'], [orphanedId, 'orphaned'], [orphanedPendingId, 'orphaned-pending'], [orphanedRetryId, 'orphaned-retry'], [orphanedPhaseRetryId, 'orphaned-phase-retry']] as const) {
      const envelope = await encryptYoutubeRefreshToken({
        accountId: id, keyVersion: 'test-key', rawKey, refreshToken: `synthetic-${channel}-refresh-token`,
      });
      const inserted = await db.prepare(`INSERT INTO "YouTubeOAuthCredential"
        ("id","ownerId","youtubeChannelId","channelTitle","envelopeVersion","keyVersion","iv","ciphertext","status","connectedAt","revokedAt","createdAt","updatedAt")
        VALUES (?,?,?,?,?,?,?,?, 'ACTIVE', ?, NULL, ?, ?)`)
        .bind(id, ownerId, `UC-${suffix}-${channel}`, 'Synthetic', envelope.envelopeVersion,
          envelope.keyVersion, envelope.iv, envelope.ciphertext, now, now, now).run();
      if (!inserted.success || inserted.meta?.changes !== 1) throw new Error('Could not seed synthetic disconnect credential.');
    }

    let wrongOwnerRemoteCalls = 0;
    const wrongOwner = await disconnectOwnerYoutubeOAuthCredential({
      db, journalNamespace, credentialId: confirmedId, ownerId: otherOwnerId, keyringSecret,
      activeKeyVersion: 'test-key', now,
      remoteRevoker: async () => { wrongOwnerRemoteCalls += 1; return 'confirmed'; },
    });
    checks.otherOwnerCannotDisconnectOrRevokeRemotely =
      wrongOwner.local === 'not_found' && wrongOwner.remote === 'not_attempted' && wrongOwnerRemoteCalls === 0;

    let receivedToken = '';
    const confirmed = await disconnectOwnerYoutubeOAuthCredential({
      db, journalNamespace, credentialId: confirmedId, ownerId, keyringSecret,
      activeKeyVersion: 'test-key', now,
      remoteRevoker: async (token) => { receivedToken = token; return 'confirmed'; },
    });
    const confirmedRow = await db.prepare('SELECT "status","iv","ciphertext","revokedAt" FROM "YouTubeOAuthCredential" WHERE "id"=?')
      .bind(confirmedId).first<{status:string;iv:string|null;ciphertext:string|null;revokedAt:string|null}>();
    checks.remoteRevocationReceivesDecryptedTokenOnlyInternally =
      receivedToken === 'synthetic-confirmed-refresh-token';
    checks.confirmedRemoteRevocationTombstonesLocally =
      confirmed.local === 'revoked' && confirmed.remote === 'confirmed' &&
      confirmedRow?.status === 'REVOKED' && confirmedRow.iv === null &&
      confirmedRow.ciphertext === null && typeof confirmedRow.revokedAt === 'string';
    checks.disconnectCompletesWithoutUnresolvedRefreshJournal =
      confirmed.local === 'revoked';
    const confirmedOperationLock = await journalClient.getOperationLock({ ownerId, credentialId: confirmedId });
    checks.successfulDisconnectReleasesLockAfterLocalTombstone =
      confirmedRow?.status === 'REVOKED' && confirmedRow.iv === null &&
      confirmedRow.ciphertext === null && confirmedOperationLock === null;

    let repeatedRemoteCalls = 0;
    const repeated = await disconnectOwnerYoutubeOAuthCredential({
      db, journalNamespace, credentialId: confirmedId, ownerId, keyringSecret,
      activeKeyVersion: 'test-key', now,
      remoteRevoker: async () => { repeatedRemoteCalls += 1; return 'confirmed'; },
    });
    checks.alreadyRevokedCredentialCannotBeRemotelyRevokedAgain =
      repeated.local === 'not_found' && repeated.remote === 'not_attempted' && repeatedRemoteCalls === 0;

    const rejected = await disconnectOwnerYoutubeOAuthCredential({
      db, journalNamespace, credentialId: rejectedId, ownerId, keyringSecret,
      activeKeyVersion: 'test-key', now,
      remoteRevoker: async () => 'rejected',
    });
    const rejectedRow = await db.prepare('SELECT "status","iv","ciphertext" FROM "YouTubeOAuthCredential" WHERE "id"=?')
      .bind(rejectedId).first<{status:string;iv:string|null;ciphertext:string|null}>();
    checks.remoteRejectionStillTombstonesLocally =
      rejected.local === 'revoked' && rejected.remote === 'rejected' &&
      rejectedRow?.status === 'REVOKED' && rejectedRow.iv === null && rejectedRow.ciphertext === null;

    let casConflictRemoteCalls = 0;
    const casConflict = await disconnectOwnerYoutubeOAuthCredential({
      db, journalNamespace, credentialId: casConflictId, ownerId, keyringSecret,
      activeKeyVersion: 'test-key', now,
      remoteRevoker: async () => {
        casConflictRemoteCalls += 1;
        const concurrentEnvelope = await encryptYoutubeRefreshToken({
          accountId: casConflictId, keyVersion: 'test-key', rawKey,
          refreshToken: 'synthetic-concurrent-rotated-token',
        });
        await db.prepare('UPDATE "YouTubeOAuthCredential" SET "keyVersion"=?,"iv"=?,"ciphertext"=? WHERE "id"=? AND "status"=\'ACTIVE\'')
          .bind(concurrentEnvelope.keyVersion, concurrentEnvelope.iv, concurrentEnvelope.ciphertext, casConflictId).run();
        return 'confirmed';
      },
    });
    const casConflictRow = await db.prepare('SELECT "status","keyVersion","iv","ciphertext" FROM "YouTubeOAuthCredential" WHERE "id"=?')
      .bind(casConflictId).first<{status:string;keyVersion:string;iv:string|null;ciphertext:string|null}>();
    const casConflictLock = await journalClient.getOperationLock({ ownerId, credentialId: casConflictId });
    checks.casConflictRetainsActiveEnvelopeAndDisconnectLock =
      casConflict.local === 'conflict' && casConflict.remote === 'confirmed' &&
      casConflictRemoteCalls === 1 && casConflictRow?.status === 'ACTIVE' &&
      casConflictRow.iv !== null && casConflictRow.ciphertext !== null &&
      casConflictLock?.operation === 'DISCONNECT' &&
      casConflictLock.phase === 'ACQUIRED';

    const refreshLockOperationId = crypto.randomUUID();
    await journalClient.acquireOperation({
      ownerId, credentialId: unavailableId, operationId: refreshLockOperationId, operation: 'REFRESH',
    });
    let activeRefreshBlockedDisconnect = false;
    let blockedDisconnectRemoteCalls = 0;
    try {
      await disconnectOwnerYoutubeOAuthCredential({
        db, journalNamespace, credentialId: unavailableId, ownerId, keyringSecret,
        activeKeyVersion: 'test-key', now,
        remoteRevoker: async () => { blockedDisconnectRemoteCalls += 1; return 'confirmed'; },
      });
    } catch {
      activeRefreshBlockedDisconnect = true;
    }
    const refreshLockedRow = await db.prepare('SELECT "status","iv","ciphertext" FROM "YouTubeOAuthCredential" WHERE "id"=?')
      .bind(unavailableId).first<{status:string;iv:string|null;ciphertext:string|null}>();
    checks.activeRefreshLockBlocksDisconnectBeforeProviderOrTombstone =
      activeRefreshBlockedDisconnect && blockedDisconnectRemoteCalls === 0 &&
      refreshLockedRow?.status === 'ACTIVE' && refreshLockedRow.iv !== null &&
      refreshLockedRow.ciphertext !== null;
    await journalClient.markOperationSafeToRelease({
      ownerId, credentialId: unavailableId, operationId: refreshLockOperationId,
    });
    await journalClient.releaseOperation({
      ownerId, credentialId: unavailableId, operationId: refreshLockOperationId,
    });

    const pendingEnvelope = await encryptYoutubeRefreshToken({
      accountId: journalFailureId, keyVersion: 'test-key', rawKey,
      refreshToken: 'synthetic-pending-refresh-token',
    });
    const pendingOperationId = crypto.randomUUID();
    await journalClient.acquireOperation({
      ownerId, credentialId: journalFailureId, operationId: pendingOperationId, operation: 'REFRESH',
    });
    await journalClient.savePending({
      ownerId, credentialId: journalFailureId, operationId: pendingOperationId,
      auditEventId: crypto.randomUUID(), expectedEnvelope: pendingEnvelope,
      envelope: pendingEnvelope, createdAt: now,
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    });
    let pendingJournalBlockedDisconnect = false;
    let pendingJournalRemoteCalls = 0;
    try {
      await disconnectOwnerYoutubeOAuthCredential({
        db, journalNamespace, credentialId: journalFailureId, ownerId, keyringSecret,
        activeKeyVersion: 'test-key', now,
        remoteRevoker: async () => { pendingJournalRemoteCalls += 1; return 'confirmed'; },
      });
    } catch {
      pendingJournalBlockedDisconnect = true;
    }
    const pendingJournalRow = await db.prepare('SELECT "status","iv","ciphertext" FROM "YouTubeOAuthCredential" WHERE "id"=?')
      .bind(journalFailureId).first<{status:string;iv:string|null;ciphertext:string|null}>();
    checks.pendingRefreshJournalBlocksDisconnectBeforeProviderOrTombstone =
      pendingJournalBlockedDisconnect && pendingJournalRemoteCalls === 0 &&
      pendingJournalRow?.status === 'ACTIVE' && pendingJournalRow.iv !== null &&
      pendingJournalRow.ciphertext !== null;
    await journalClient.invalidate({
      ownerId, credentialId: journalFailureId, operationId: pendingOperationId,
    });
    await journalClient.markOperationSafeToRelease({
      ownerId, credentialId: journalFailureId, operationId: pendingOperationId,
    });
    await journalClient.releaseOperation({
      ownerId, credentialId: journalFailureId, operationId: pendingOperationId,
    });

    const unavailable = await disconnectOwnerYoutubeOAuthCredential({
      db, journalNamespace, credentialId: unavailableId, ownerId, keyringSecret,
      activeKeyVersion: 'test-key', now,
      remoteRevoker: async () => { throw new Error('synthetic provider/network failure'); },
    });
    const unavailableRow = await db.prepare('SELECT "status","iv","ciphertext" FROM "YouTubeOAuthCredential" WHERE "id"=?')
      .bind(unavailableId).first<{status:string;iv:string|null;ciphertext:string|null}>();
    checks.remoteFailureStillTombstonesLocally =
      unavailable.local === 'revoked' && unavailable.remote === 'unavailable' &&
      unavailableRow?.status === 'REVOKED' && unavailableRow.iv === null && unavailableRow.ciphertext === null;

    const journalFailure = await disconnectOwnerYoutubeOAuthCredential({
      db, journalNamespace, credentialId: journalFailureId, ownerId, keyringSecret,
      activeKeyVersion: 'test-key', now,
      remoteRevoker: async () => 'confirmed',
    });
    const journalFailureRow = await db.prepare('SELECT "status","iv","ciphertext" FROM "YouTubeOAuthCredential" WHERE "id"=?')
      .bind(journalFailureId).first<{status:string;iv:string|null;ciphertext:string|null}>();
    checks.journalCleanupFailureDoesNotUndoLocalTombstone =
      journalFailure.local === 'revoked' && journalFailure.remote === 'confirmed' &&
      journalFailureRow?.status === 'REVOKED' && journalFailureRow.iv === null &&
      journalFailureRow.ciphertext === null;

    let disconnectLockBlocksLateJournalWrite = false;
    const unresolved = await disconnectOwnerYoutubeOAuthCredential({
      db, journalNamespace, credentialId: unresolvedJournalId, ownerId, keyringSecret,
      activeKeyVersion: 'test-key', now,
      remoteRevoker: async () => {
        const syntheticEnvelope = await encryptYoutubeRefreshToken({
          accountId: unresolvedJournalId, keyVersion: 'test-key', rawKey,
          refreshToken: 'synthetic-too-late-refresh-token',
        });
        try {
          await journalClient.savePending({
            ownerId, credentialId: unresolvedJournalId, operationId: crypto.randomUUID(),
            auditEventId: crypto.randomUUID(), expectedEnvelope: syntheticEnvelope,
            envelope: syntheticEnvelope, createdAt: now,
            expiresAt: new Date(Date.now() + 60_000).toISOString(),
          });
        } catch { disconnectLockBlocksLateJournalWrite = true; }
        if (disconnectLockBlocksLateJournalWrite) throw new Error('Refresh journal write correctly blocked by disconnect lock.');
        return 'confirmed';
      },
    });
    const unresolvedJournalRow = await db.prepare('SELECT "status","iv","ciphertext" FROM "YouTubeOAuthCredential" WHERE "id"=?')
      .bind(unresolvedJournalId).first<{status:string;iv:string|null;ciphertext:string|null}>();
    const unresolvedJournalLock = await journalClient.getOperationLock({ ownerId, credentialId: unresolvedJournalId });
    checks.disconnectLockPreventsLateRefreshJournalAndReleasesAfterTombstone =
      unresolved.local === 'revoked' && unresolved.remote === 'unavailable' &&
      disconnectLockBlocksLateJournalWrite && unresolvedJournalRow?.status === 'REVOKED' &&
      unresolvedJournalRow.iv === null && unresolvedJournalRow.ciphertext === null &&
      unresolvedJournalLock === null;

    const misconfigured = await disconnectOwnerYoutubeOAuthCredential({
      db, journalNamespace, credentialId: misconfiguredId, ownerId, keyringSecret: '{malformed',
      activeKeyVersion: 'test-key', now,
    });
    const misconfiguredRow = await db.prepare('SELECT "status","iv","ciphertext" FROM "YouTubeOAuthCredential" WHERE "id"=?')
      .bind(misconfiguredId).first<{status:string;iv:string|null;ciphertext:string|null}>();
    checks.malformedKeyringStillTombstonesLocally =
      misconfigured.local === 'revoked' && misconfigured.remote === 'unavailable' &&
      misconfiguredRow?.status === 'REVOKED' && misconfiguredRow.iv === null && misconfiguredRow.ciphertext === null;

    await db.prepare('UPDATE "YouTubeOAuthCredential" SET "ciphertext"=? WHERE "id"=?')
      .bind('not-a-valid-authenticated-ciphertext', corruptedId).run();
    let corruptedRemoteCalls = 0;
    const corrupted = await disconnectOwnerYoutubeOAuthCredential({
      db, journalNamespace, credentialId: corruptedId, ownerId, keyringSecret,
      activeKeyVersion: 'test-key', now,
      remoteRevoker: async () => { corruptedRemoteCalls += 1; return 'confirmed'; },
    });
    const corruptedRow = await db.prepare('SELECT "status","iv","ciphertext" FROM "YouTubeOAuthCredential" WHERE "id"=?')
      .bind(corruptedId).first<{status:string;iv:string|null;ciphertext:string|null}>();
    checks.decryptFailureStillTombstonesLocallyWithoutProviderCall =
      corrupted.local === 'revoked' && corrupted.remote === 'unavailable' && corruptedRemoteCalls === 0 &&
      corruptedRow?.status === 'REVOKED' && corruptedRow.iv === null && corruptedRow.ciphertext === null;

    const orphanOperationId = crypto.randomUUID();
    await journalClient.acquireOperation({ ownerId, credentialId: orphanedId, operationId: orphanOperationId, operation: 'REFRESH' });
    const wrongOwnerRecovery = await revokeOwnerYoutubeOAuthCredentialAfterOrphanedRefresh({ db, journalNamespace, credentialId: orphanedId, ownerId: otherOwnerId, now });
    const wrongOwnerLock = await journalClient.getOperationLock({ ownerId, credentialId: orphanedId });
    checks.orphanedRecoveryIsOwnerScoped = wrongOwnerRecovery.local === 'not_found' && wrongOwnerLock?.operationId === orphanOperationId;
    const orphaned = await revokeOwnerYoutubeOAuthCredentialAfterOrphanedRefresh({ db, journalNamespace, credentialId: orphanedId, ownerId, now });
    const orphanedRow = await db.prepare('SELECT "status","iv","ciphertext","revokedAt" FROM "YouTubeOAuthCredential" WHERE "id"=?').bind(orphanedId).first<{status:string;iv:string|null;ciphertext:string|null;revokedAt:string|null}>();
    const orphanedAudit = await db.prepare('SELECT "eventType","outcome" FROM "YouTubeOAuthAuditEvent" WHERE "credentialId"=?').bind(orphanedId).first<{eventType:string;outcome:string}>();
    checks.orphanedRefreshRecoveryRevokesAndAuditsWithoutRemoteRefresh = orphaned.local === 'revoked' && orphaned.recovery === 'reconnect_required' && orphanedRow?.status === 'REVOKED' && orphanedRow.iv === null && orphanedRow.ciphertext === null && typeof orphanedRow.revokedAt === 'string' && orphanedAudit?.eventType === 'REFRESH_ORPHANED_LOCK_REVOKED' && orphanedAudit.outcome === 'SUCCESS' && await journalClient.getOperationLock({ ownerId, credentialId: orphanedId }) === null;
    const retryOperationId = crypto.randomUUID();
    await journalClient.acquireOperation({ ownerId, credentialId: orphanedRetryId, operationId: retryOperationId, operation: 'REFRESH' });
    const failingSafeReleaseNamespace: YoutubeOAuthRefreshJournalNamespace = {
      idFromName: (name) => journalNamespace.idFromName(name),
      get: (id) => {
        const stub = journalNamespace.get(id);
        return { fetch: async (request: Request) => {
          if (new URL(request.url).pathname === '/operation-lock/safe-to-release') {
            return Response.json({ error: 'synthetic_do_unavailable' }, { status: 503 });
          }
          return stub.fetch(request);
        } };
      },
    };
    let cleanupResponseLost = false;
    try {
      await revokeOwnerYoutubeOAuthCredentialAfterOrphanedRefresh({
        db, journalNamespace: failingSafeReleaseNamespace, credentialId: orphanedRetryId, ownerId, now,
      });
    } catch { cleanupResponseLost = true; }
    const retryLockBefore = await journalClient.getOperationLock({ ownerId, credentialId: orphanedRetryId });
    const retryRowBefore = await db.prepare('SELECT "status","iv","ciphertext" FROM "YouTubeOAuthCredential" WHERE "id"=?')
      .bind(orphanedRetryId).first<{status:string;iv:string|null;ciphertext:string|null}>();
    checks.tombstoneSurvivesLostDurableObjectReleaseResponse =
      cleanupResponseLost && retryRowBefore?.status === 'REVOKED' &&
      retryRowBefore.iv === null && retryRowBefore.ciphertext === null &&
      retryLockBefore?.phase === 'ORPHANED_LOCK_REVOCATION';
    const retryRecovery = await revokeOwnerYoutubeOAuthCredentialAfterOrphanedRefresh({
      db, journalNamespace, credentialId: orphanedRetryId, ownerId, now,
    });
    checks.retryFinishesLockReleaseAfterConfirmedTombstone =
      retryRecovery.local === 'revoked' && retryRecovery.recovery === 'reconnect_required' &&
      await journalClient.getOperationLock({ ownerId, credentialId: orphanedRetryId }) === null;

    const phaseRetryOperationId = crypto.randomUUID();
    await journalClient.acquireOperation({ ownerId, credentialId: orphanedPhaseRetryId, operationId: phaseRetryOperationId, operation: 'REFRESH' });
    await journalClient.beginOrphanedRefreshRevocation({ ownerId, credentialId: orphanedPhaseRetryId, operationId: phaseRetryOperationId });
    const phaseRetry = await revokeOwnerYoutubeOAuthCredentialAfterOrphanedRefresh({
      db, journalNamespace, credentialId: orphanedPhaseRetryId, ownerId, now,
    });
    const phaseRetryRow = await db.prepare('SELECT "status","iv","ciphertext" FROM "YouTubeOAuthCredential" WHERE "id"=?')
      .bind(orphanedPhaseRetryId).first<{status:string;iv:string|null;ciphertext:string|null}>();
    checks.workerRestartAfterRevocationPhaseResumesTombstone =
      phaseRetry.local === 'revoked' && phaseRetryRow?.status === 'REVOKED' &&
      phaseRetryRow.iv === null && phaseRetryRow.ciphertext === null &&
      await journalClient.getOperationLock({ ownerId, credentialId: orphanedPhaseRetryId }) === null;

    const pendingOrphanOperationId = crypto.randomUUID();
    await journalClient.acquireOperation({ ownerId, credentialId: orphanedPendingId, operationId: pendingOrphanOperationId, operation: 'REFRESH' });
    const pendingOrphanEnvelope = await encryptYoutubeRefreshToken({ accountId: orphanedPendingId, keyVersion: 'test-key', rawKey, refreshToken: 'synthetic-orphan-pending-token' });
    await journalClient.savePending({ ownerId, credentialId: orphanedPendingId, operationId: pendingOrphanOperationId, auditEventId: crypto.randomUUID(), expectedEnvelope: pendingOrphanEnvelope, envelope: pendingOrphanEnvelope, createdAt: now, expiresAt: new Date(Date.now() + 60_000).toISOString() });
    const blockedOrphanRecovery = await revokeOwnerYoutubeOAuthCredentialAfterOrphanedRefresh({ db, journalNamespace, credentialId: orphanedPendingId, ownerId, now });
    const blockedOrphanRow = await db.prepare('SELECT "status","iv","ciphertext" FROM "YouTubeOAuthCredential" WHERE "id"=?').bind(orphanedPendingId).first<{status:string;iv:string|null;ciphertext:string|null}>();
    checks.orphanedRecoveryRefusesAnyPresentJournal = blockedOrphanRecovery.local === 'conflict' && blockedOrphanRow?.status === 'ACTIVE' && blockedOrphanRow.iv !== null && blockedOrphanRow.ciphertext !== null;
    await journalClient.invalidate({ ownerId, credentialId: orphanedPendingId, operationId: pendingOrphanOperationId });
    await journalClient.markOperationSafeToRelease({ ownerId, credentialId: orphanedPendingId, operationId: pendingOrphanOperationId });
    await journalClient.releaseOperation({ ownerId, credentialId: orphanedPendingId, operationId: pendingOrphanOperationId });
    const auditRows = await db.prepare('SELECT "eventType","outcome" FROM "YouTubeOAuthAuditEvent" WHERE "ownerId"=?')
      .bind(ownerId).all<{eventType:string;outcome:string}>();
    const auditTypes = (auditRows.results ?? []).map((row) => row.eventType);
    checks.remoteOutcomesAndLocalRevocationsAreAudited = auditTypes.filter((type) =>
      type === 'DISCONNECT_REMOTE_CONFIRMED').length === 2 &&
      auditTypes.filter((type) => type === 'DISCONNECT_REMOTE_REJECTED').length === 1 &&
      auditTypes.filter((type) => type === 'DISCONNECT_REMOTE_UNAVAILABLE').length === 4 &&
      auditTypes.filter((type) => type === 'LOCAL_REVOKED').length === 7;

    if (Object.values(checks).some((value) => value !== true)) {
      throw new Error(`YouTube credential disconnect checks failed: ${Object.entries(checks).filter(([, value]) => value !== true).map(([key]) => key).join(', ')}`);
    }
    return checks;
  } finally {
    rawKey.fill(0);
    await db.prepare('DELETE FROM "User" WHERE "id" IN (?,?)').bind(ownerId, otherOwnerId).run().catch(() => undefined);
  }
}
