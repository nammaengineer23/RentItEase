import { createYoutubeOAuthCredentialD1Repository, type YoutubeOAuthCredentialD1Database } from './youtube-oauth-credential.d1-repository';
import { rotateStoredYoutubeOAuthCredential } from './youtube-oauth-credential-rotation-service';
import { createYoutubeOAuthKeyring } from './youtube-oauth-keyring';
import { recordYoutubeOAuthAuditEvent } from './youtube-oauth-audit-writer';

export type YoutubeOAuthCredentialRotationOutcome =
  | 'rotated' | 'already_current' | 'conflict' | 'not_found';

/**
 * Owner-scoped Worker orchestration. The owner must come from verified auth
 * context; this function never accepts or returns plaintext refresh tokens.
 */
export async function rotateOwnerYoutubeOAuthCredential(input: {
  db: YoutubeOAuthCredentialD1Database;
  credentialId: string;
  ownerId: string;
  keyringSecret?: string;
  activeKeyVersion?: string;
  now: string;
}): Promise<YoutubeOAuthCredentialRotationOutcome> {
  if (!input.keyringSecret || !input.activeKeyVersion) {
    throw new Error('YouTube credential rotation is not configured.');
  }
  const repository = createYoutubeOAuthCredentialD1Repository(input.db);
  const credential = await repository.findActiveForOwner({
    id: input.credentialId,
    ownerId: input.ownerId,
  });
  if (!credential) return 'not_found';

  const keyring = createYoutubeOAuthKeyring(input.keyringSecret, input.activeKeyVersion);
  try {
    const result = await rotateStoredYoutubeOAuthCredential({
      credential, keyring, repository, now: input.now,
    });
    if (result !== 'already_current') {
      await recordYoutubeOAuthAuditEvent({
        db: input.db, ownerId: credential.ownerId, credentialId: credential.id,
        eventType: result === 'rotated' ? 'ROTATED' : 'ROTATION_CONFLICT',
        outcome: result === 'rotated' ? 'SUCCESS' : 'CONFLICT', createdAt: input.now,
      });
    }
    return result;
  } finally {
    keyring.destroy();
  }
}
