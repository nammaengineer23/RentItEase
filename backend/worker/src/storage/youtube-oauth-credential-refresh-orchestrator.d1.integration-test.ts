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
  const now = new Date().toISOString();
  const later = new Date(Date.now() + 1000).toISOString();
  const key = crypto.getRandomValues(new Uint8Array(32));
  const keyringSecret = JSON.stringify({ active: encode(key) });
  const checks: Record<string, boolean> = {};
  let providerCalls = 0;
  try {
    for (const [id, label] of [[ownerId, 'Refresh owner'], [otherOwnerId, 'Refresh other owner']] as const) {
      const inserted = await db.prepare('INSERT INTO "User" ("id","fullName","email","updatedAt","passwordHash") VALUES (?,?,?,?,?)')
        .bind(id, label, `${id}@example.invalid`, now, 'synthetic-only').run();
      if (!inserted.success || inserted.meta?.changes !== 1) throw new Error('Could not create synthetic refresh owner.');
    }
    const original = await encryptYoutubeRefreshToken({
      accountId: credentialId, keyVersion: 'active', rawKey: key, refreshToken: 'synthetic-original-refresh-token',
    });
    const inserted = await db.prepare(`INSERT INTO "YouTubeOAuthCredential"
      ("id","ownerId","youtubeChannelId","channelTitle","envelopeVersion","keyVersion","iv","ciphertext","status","connectedAt","revokedAt","createdAt","updatedAt")
      VALUES (?,?,?,?,?,?,?,?,'ACTIVE',?,NULL,?,?)`)
      .bind(credentialId, ownerId, `UC-${suffix}`, 'Synthetic', original.envelopeVersion,
        original.keyVersion, original.iv, original.ciphertext, now, now, now).run();
    checks.encryptedCredentialSeeded = inserted.success && inserted.meta?.changes === 1;

    const refresh = async ({ refreshToken }: {clientId:string;clientSecret:string;refreshToken:string}) => {
      providerCalls++;
      if (refreshToken !== 'synthetic-original-refresh-token') throw new Error('Unexpected decrypted refresh token.');
      return { accessToken: 'synthetic-short-lived-access-token', expiresIn: 3600, tokenType: 'Bearer' as const };
    };
    const denied = await refreshOwnerYoutubeOAuthCredential({
      db, credentialId, ownerId: otherOwnerId, keyringSecret, activeKeyVersion: 'active',
      clientId: 'synthetic-client', clientSecret: 'synthetic-secret', now, refresh,
    });
    checks.otherOwnerCannotRefreshOrCallProvider = denied.status === 'not_found' && providerCalls === 0;

    const refreshed = await refreshOwnerYoutubeOAuthCredential({
      db, credentialId, ownerId, keyringSecret, activeKeyVersion: 'active',
      clientId: 'synthetic-client', clientSecret: 'synthetic-secret', now: later, refresh,
    });
    const afterRefresh = await db.prepare('SELECT "lastRefreshedAt","keyVersion","iv","ciphertext" FROM "YouTubeOAuthCredential" WHERE "id"=?')
      .bind(credentialId).first<{lastRefreshedAt:string|null;keyVersion:string;iv:string|null;ciphertext:string|null}>();
    checks.ownerRefreshPersistsTimestampAndReturnsAccessToken = refreshed.status === 'refreshed' &&
      refreshed.accessToken === 'synthetic-short-lived-access-token' &&
      afterRefresh?.lastRefreshedAt === later && afterRefresh.keyVersion === 'active';

    const rotatedToken = 'synthetic-google-rotated-refresh-token';
    const rotated = await refreshOwnerYoutubeOAuthCredential({
      db, credentialId, ownerId, keyringSecret, activeKeyVersion: 'active',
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

    const conflictEnvelope = await encryptYoutubeRefreshToken({
      accountId: credentialId, keyVersion: 'active', rawKey: key, refreshToken: 'synthetic-concurrent-refresh-token',
    });
    const conflict = await refreshOwnerYoutubeOAuthCredential({
      db, credentialId, ownerId, keyringSecret, activeKeyVersion: 'active',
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

    const finalRow = await db.prepare('SELECT "status","iv","ciphertext" FROM "YouTubeOAuthCredential" WHERE "id"=?')
      .bind(credentialId).first<{status:string;iv:string|null;ciphertext:string|null}>();
    checks.concurrentEnvelopeRemainsStored = finalRow?.status === 'ACTIVE' &&
      finalRow.iv === conflictEnvelope.iv && finalRow.ciphertext === conflictEnvelope.ciphertext;
    if (Object.values(checks).some((value) => value !== true)) {
      throw new Error(`YouTube OAuth refresh orchestration checks failed: ${Object.entries(checks).filter(([, value]) => value !== true).map(([name]) => name).join(', ')}`);
    }
    return checks;
  } finally {
    key.fill(0);
    await db.prepare('DELETE FROM "User" WHERE "id" IN (?,?)').bind(ownerId, otherOwnerId).run().catch(() => undefined);
  }
}
