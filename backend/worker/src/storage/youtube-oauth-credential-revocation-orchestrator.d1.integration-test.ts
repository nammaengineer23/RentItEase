import { encryptYoutubeRefreshToken } from './youtube-oauth-credential-vault';
import { revokeOwnerYoutubeOAuthCredential } from './youtube-oauth-credential-revocation-orchestrator';
import type { YoutubeOAuthCredentialD1Database } from './youtube-oauth-credential.d1-repository';

export async function runYoutubeOAuthCredentialRevocationD1Tests(
  db: YoutubeOAuthCredentialD1Database,
): Promise<Record<string, boolean>> {
  const suffix = crypto.randomUUID();
  const ownerId = `yt-revoke-owner-${suffix}`;
  const otherOwnerId = `yt-revoke-other-${suffix}`;
  const credentialId = `yt-revoke-credential-${suffix}`;
  const now = new Date().toISOString();
  const rawKey = crypto.getRandomValues(new Uint8Array(32));
  const checks: Record<string, boolean> = {};
  try {
    for (const [id, label] of [[ownerId, 'Revocation owner'], [otherOwnerId, 'Revocation other owner']] as const) {
      const inserted = await db.prepare('INSERT INTO "User" ("id","fullName","email","updatedAt","passwordHash") VALUES (?,?,?,?,?)')
        .bind(id, label, `${id}@example.invalid`, now, 'synthetic-only').run();
      if (!inserted.success || inserted.meta?.changes !== 1) throw new Error('Could not create synthetic revocation owner.');
    }
    const envelope = await encryptYoutubeRefreshToken({
      accountId: credentialId, keyVersion: 'test-key', rawKey, refreshToken: 'synthetic-revocation-token',
    });
    const inserted = await db.prepare(`INSERT INTO "YouTubeOAuthCredential"
      ("id","ownerId","youtubeChannelId","channelTitle","envelopeVersion","keyVersion","iv","ciphertext","status","connectedAt","revokedAt","createdAt","updatedAt")
      VALUES (?,?,?,?,?,?,?,?, 'ACTIVE', ?, NULL, ?, ?)`)
      .bind(credentialId, ownerId, `UC-${suffix}`, 'Synthetic', envelope.envelopeVersion,
        envelope.keyVersion, envelope.iv, envelope.ciphertext, now, now, now).run();
    checks.encryptedCredentialSeeded = inserted.success && inserted.meta?.changes === 1;

    const wrongOwner = await revokeOwnerYoutubeOAuthCredential({
      db, credentialId, ownerId: otherOwnerId, now,
    });
    checks.otherOwnerCannotRevoke = wrongOwner === 'not_found';

    const revoked = await revokeOwnerYoutubeOAuthCredential({ db, credentialId, ownerId, now });
    checks.ownerCanRevoke = revoked === 'revoked';

    const stored = await db.prepare('SELECT "status","iv","ciphertext","revokedAt" FROM "YouTubeOAuthCredential" WHERE "id"=?')
      .bind(credentialId).first<{status:string;iv:string|null;ciphertext:string|null;revokedAt:string|null}>();
    checks.revocationClearsEncryptedMaterial = stored?.status === 'REVOKED' &&
      stored.iv === null && stored.ciphertext === null && typeof stored.revokedAt === 'string';

    const repeated = await revokeOwnerYoutubeOAuthCredential({ db, credentialId, ownerId, now });
    checks.repeatRevocationIsNotFound = repeated === 'not_found';

    if (Object.values(checks).some((value) => value !== true)) {
      throw new Error(`YouTube credential revocation checks failed: ${Object.entries(checks).filter(([, value]) => value !== true).map(([key]) => key).join(', ')}`);
    }
    return checks;
  } finally {
    rawKey.fill(0);
    await db.prepare('DELETE FROM "User" WHERE "id" IN (?,?)').bind(ownerId, otherOwnerId).run().catch(() => undefined);
  }
}
