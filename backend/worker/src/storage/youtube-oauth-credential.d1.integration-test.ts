import { createYoutubeOAuthCredentialD1Repository, type YoutubeOAuthCredentialD1Database } from './youtube-oauth-credential.d1-repository';

export async function runYoutubeOAuthCredentialD1IntegrationTests(db: YoutubeOAuthCredentialD1Database): Promise<Record<string, boolean>> {
  const suffix = crypto.randomUUID();
  const ownerId = `yt-credential-owner-${suffix}`;
  const otherOwnerId = `yt-credential-other-${suffix}`;
  const credentialId = `yt-credential-${suffix}`;
  const channelId = `UC-${suffix}`;
  const now = new Date().toISOString();
  const rotatedAt = new Date(Date.now() + 1000).toISOString();
  const revokedAt = new Date(Date.now() + 2000).toISOString();
  const checks: Record<string, boolean> = {};
  const repo = createYoutubeOAuthCredentialD1Repository(db);
  const firstEnvelope = { envelopeVersion: 1 as const, keyVersion: 'integration-k1', iv: 'AAAAAAAAAAAAAAAA', ciphertext: 'A'.repeat(32) };
  const secondEnvelope = { envelopeVersion: 1 as const, keyVersion: 'integration-k2', iv: 'BBBBBBBBBBBBBBBB', ciphertext: 'B'.repeat(32) };
  try {
    for (const [id, label] of [[ownerId, 'YouTube credential owner'], [otherOwnerId, 'YouTube credential other owner']] as const) {
      const result = await db.prepare('INSERT INTO "User" ("id","fullName","email","updatedAt","passwordHash") VALUES (?,?,?,?,?)')
        .bind(id, label, `${id}@example.invalid`, now, 'synthetic-only').run();
      if (!result.success || result.meta?.changes !== 1) throw new Error('Could not create synthetic YouTube credential User.');
    }
    checks.encryptedCredentialInserted = await repo.insertActive({
      id: credentialId, ownerId, youtubeChannelId: channelId, channelTitle: 'Synthetic channel', envelope: firstEnvelope, now,
    });
    const callbackCredentialId = `yt-callback-credential-${suffix}`;
    const callbackAuditId = `yt-callback-audit-${suffix}`;
    const callbackChannelId = `UC-callback-${suffix}`;
    const callbackEnvelope = { envelopeVersion: 1 as const, keyVersion: 'integration-callback-k1', iv: 'CCCCCCCCCCCCCCCC', ciphertext: 'C'.repeat(32) };
    checks.callbackCredentialAndConnectedAuditPersistAtomically = await repo.insertActiveWithAudit({
      id: callbackCredentialId, ownerId, youtubeChannelId: callbackChannelId,
      channelTitle: 'Synthetic callback channel', envelope: callbackEnvelope, now,
      auditEventId: callbackAuditId,
    });
    const callbackRead = await repo.findActiveForOwner({ id: callbackCredentialId, ownerId });
    const callbackAudit = await db.prepare(`SELECT "ownerId","credentialId","eventType","outcome" FROM "YouTubeOAuthAuditEvent" WHERE "id"=?`)
      .bind(callbackAuditId).first<{ownerId:string;credentialId:string;eventType:string;outcome:string}>();
    checks.callbackPersistsOnlySessionResolvedOwnerAndEncryptedEnvelope =
      callbackRead?.ownerId === ownerId && callbackRead.keyVersion === callbackEnvelope.keyVersion &&
      callbackRead.ciphertext === callbackEnvelope.ciphertext &&
      callbackAudit?.ownerId === ownerId && callbackAudit.credentialId === callbackCredentialId &&
      callbackAudit.eventType === 'CONNECTED' && callbackAudit.outcome === 'SUCCESS';
    checks.callbackCredentialCannotBeReadByOtherOwner =
      await repo.findActiveForOwner({ id: callbackCredentialId, ownerId: otherOwnerId }) === null;
    const collisionCredentialId = `yt-callback-collision-${suffix}`;
    const collisionWriteSucceeded = await repo.insertActiveWithAudit({
      id: collisionCredentialId, ownerId, youtubeChannelId: `UC-collision-${suffix}`,
      envelope: { ...callbackEnvelope, keyVersion: 'integration-callback-k2' }, now,
      auditEventId: callbackAuditId,
    }).catch(() => false);
    const auditCollisionRejected = collisionWriteSucceeded === false;
    const collisionCredential = await db.prepare('SELECT "id" FROM "YouTubeOAuthCredential" WHERE "id"=?')
      .bind(collisionCredentialId).first<{id:string}>();
    checks.auditCollisionRollsBackCredentialInsert = auditCollisionRejected && collisionCredential === null;
    const ownerRead = await repo.findActiveForOwner({ id: credentialId, ownerId });
    checks.ownerCanReadActiveEnvelope = ownerRead?.ownerId === ownerId &&
      ownerRead.keyVersion === firstEnvelope.keyVersion && ownerRead.ciphertext === firstEnvelope.ciphertext;
    checks.otherOwnerCannotReadEnvelope = await repo.findActiveForOwner({ id: credentialId, ownerId: otherOwnerId }) === null;
    checks.refreshTimestampUsesOwnerAndEnvelopeCompareAndSet = await repo.markRefreshed({
      id: credentialId, ownerId, expectedKeyVersion: firstEnvelope.keyVersion,
      expectedIv: firstEnvelope.iv, expectedCiphertext: firstEnvelope.ciphertext, now: rotatedAt,
    });
    checks.staleRefreshCannotMarkNewEnvelope = !(await repo.markRefreshed({
      id: credentialId, ownerId, expectedKeyVersion: firstEnvelope.keyVersion,
      expectedIv: 'stale-iv', expectedCiphertext: firstEnvelope.ciphertext, now: revokedAt,
    }));
    const ownerMetadata = await repo.listActiveMetadataForOwner({ ownerId, limit: 50 });
    checks.ownerCanListSafeConnectionMetadata = ownerMetadata.length === 2 &&
      ownerMetadata.some((item) => item.id === credentialId && item.youtubeChannelId === channelId) &&
      ownerMetadata.some((item) => item.id === callbackCredentialId && item.youtubeChannelId === callbackChannelId) &&
      ownerMetadata.every((item) => !('ciphertext' in item) && !('iv' in item) && !('keyVersion' in item));
    checks.otherOwnerCannotListConnectionMetadata =
      (await repo.listActiveMetadataForOwner({ ownerId: otherOwnerId })).length === 0;
    checks.rotationCompareAndSetSucceeded = await repo.replaceEnvelope({
      id: credentialId, ownerId, expectedKeyVersion: firstEnvelope.keyVersion,
      expectedIv: firstEnvelope.iv, expectedCiphertext: firstEnvelope.ciphertext, nextEnvelope: secondEnvelope, now: rotatedAt,
    });
    checks.staleRotationCannotOverwriteNewEnvelope = !(await repo.replaceEnvelope({
      id: credentialId, ownerId, expectedKeyVersion: firstEnvelope.keyVersion,
      expectedIv: firstEnvelope.iv, expectedCiphertext: firstEnvelope.ciphertext,
      nextEnvelope: { ...firstEnvelope, keyVersion: 'integration-k3' }, now: rotatedAt,
    }));
    const rotatedRead = await repo.findActiveForOwner({ id: credentialId, ownerId });
    checks.newEnvelopeIsActive = rotatedRead?.keyVersion === secondEnvelope.keyVersion &&
      rotatedRead.iv === secondEnvelope.iv && rotatedRead.ciphertext === secondEnvelope.ciphertext;
    checks.otherOwnerCannotRevoke = !(await repo.revoke({
      id: credentialId, ownerId: otherOwnerId, expectedKeyVersion: secondEnvelope.keyVersion,
      expectedIv: secondEnvelope.iv, expectedCiphertext: secondEnvelope.ciphertext, now: revokedAt,
    }));
    checks.ownerRevocationClearsEnvelope = await repo.revoke({
      id: credentialId, ownerId, expectedKeyVersion: secondEnvelope.keyVersion,
      expectedIv: secondEnvelope.iv, expectedCiphertext: secondEnvelope.ciphertext, now: revokedAt,
    });
    const revoked = await db.prepare('SELECT "status","iv","ciphertext","revokedAt" FROM "YouTubeOAuthCredential" WHERE "id"=?')
      .bind(credentialId).first<{status:string;iv:string|null;ciphertext:string|null;revokedAt:string|null}>();
    checks.revokedRowHasNoEncryptedMaterial = revoked?.status === 'REVOKED' &&
      revoked.iv === null && revoked.ciphertext === null && revoked.revokedAt === revokedAt;
    checks.revokedCredentialCannotBeRead = await repo.findActiveForOwner({ id: credentialId, ownerId }) === null;
    const remainingOwnerMetadata = await repo.listActiveMetadataForOwner({ ownerId, limit: 50 });
    checks.revokedCredentialAbsentFromSafeMetadata =
      remainingOwnerMetadata.length === 1 &&
      remainingOwnerMetadata[0].id === callbackCredentialId &&
      remainingOwnerMetadata[0].youtubeChannelId === callbackChannelId;
    if (Object.values(checks).some((value) => value !== true)) {
      throw new Error(`YouTube OAuth credential D1 integration checks failed: ${Object.entries(checks).filter(([, value]) => value !== true).map(([key]) => key).join(', ')}`);
    }
    return checks;
  } finally {
    await db.prepare('DELETE FROM "User" WHERE "id" IN (?,?)').bind(ownerId, otherOwnerId).run().catch(() => undefined);
  }
}
