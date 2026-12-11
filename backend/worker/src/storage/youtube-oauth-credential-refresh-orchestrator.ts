import { createYoutubeOAuthCredentialD1Repository, type YoutubeOAuthCredentialD1Database } from './youtube-oauth-credential.d1-repository';
import { refreshStoredYoutubeOAuthCredential } from './youtube-oauth-credential-refresh-service';
import { createYoutubeOAuthKeyring } from './youtube-oauth-keyring';
import { refreshYoutubeAccessToken, type YoutubeAccessToken } from './youtube-oauth-token';
import { recordYoutubeOAuthAuditEvent } from './youtube-oauth-audit-writer';

export type YoutubeOAuthCredentialRefreshOutcome =
  | { status: 'not_found' | 'conflict' }
  | { status: 'refreshed'; accessToken: string; expiresIn: number; tokenType: 'Bearer' };

/**
 * Owner-scoped refresh orchestration. The owner ID must come from verified
 * application auth context. No route is registered by this module.
 */
export async function refreshOwnerYoutubeOAuthCredential(input: {
  db: YoutubeOAuthCredentialD1Database;
  credentialId: string;
  ownerId: string;
  keyringSecret?: string;
  activeKeyVersion?: string;
  clientId?: string;
  clientSecret?: string;
  now: string;
  /** Test seam; production callers omit this and use Google's token endpoint. */
  refresh?: (args: { clientId: string; clientSecret: string; refreshToken: string }) => Promise<YoutubeAccessToken>;
}): Promise<YoutubeOAuthCredentialRefreshOutcome> {
  if (!Number.isFinite(Date.parse(input.now))) throw new Error('A valid refresh timestamp is required.');
  const repository = createYoutubeOAuthCredentialD1Repository(input.db);
  const credential = await repository.findActiveForOwner({
    id: input.credentialId,
    ownerId: input.ownerId,
  });
  if (!credential) return { status: 'not_found' };
  if (!input.keyringSecret || !input.activeKeyVersion || !input.clientId || !input.clientSecret) {
    throw new Error('YouTube OAuth refresh is not configured.');
  }

  const keyring = createYoutubeOAuthKeyring(input.keyringSecret, input.activeKeyVersion);
  try {
    const result = await (async () => {
      try {
        return await refreshStoredYoutubeOAuthCredential({
        credential,
        keyring,
        repository,
        clientId: input.clientId,
        clientSecret: input.clientSecret,
        now: input.now,
        refresh: input.refresh ?? (({ clientId, clientSecret, refreshToken }) =>
          refreshYoutubeAccessToken({ clientId, clientSecret, refreshToken })),
        });
      } catch (error) {
        await recordYoutubeOAuthAuditEvent({
          db: input.db, ownerId: credential.ownerId, credentialId: credential.id,
          eventType: 'REFRESH_UNAVAILABLE', outcome: 'UNAVAILABLE', createdAt: input.now,
        });
        throw error;
      }
    })();
    await recordYoutubeOAuthAuditEvent({
      db: input.db, ownerId: credential.ownerId, credentialId: credential.id,
      eventType: result.status === 'refreshed' ? 'REFRESHED' : 'REFRESH_CONFLICT',
      outcome: result.status === 'refreshed' ? 'SUCCESS' : 'CONFLICT', createdAt: input.now,
    });
    return result;
  } finally {
    keyring.destroy();
  }
}
