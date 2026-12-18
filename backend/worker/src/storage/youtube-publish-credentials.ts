import { createYoutubeOAuthCredentialD1Repository, type YoutubeOAuthCredentialD1Database } from './youtube-oauth-credential.d1-repository';
import { refreshOwnerYoutubeOAuthCredential } from './youtube-oauth-credential-refresh-orchestrator';
import type { YoutubeOAuthRefreshJournalNamespace } from './youtube-oauth-refresh-recovery-journal.client';

/**
 * Server-only credential adapter for publishing/reconciliation. It deliberately
 * requires exactly one active channel connection for the owner so a reel is
 * never published to an arbitrarily selected YouTube account.
 */
export function createOwnerYoutubePublishCredentials(input: {
  db: YoutubeOAuthCredentialD1Database;
  keyringSecret?: string;
  activeKeyVersion?: string;
  clientId?: string;
  clientSecret?: string;
  journalNamespace?: YoutubeOAuthRefreshJournalNamespace;
  now?: () => Date;
}) {
  return {
    async getFreshAccessToken(ownerId: string): Promise<string> {
      if (!ownerId || ownerId.length > 256 || /[\\r\\n]/.test(ownerId)) {
        throw new Error('A valid authenticated owner is required for YouTube credentials.');
      }
      const repository = createYoutubeOAuthCredentialD1Repository(input.db);
      const connections = await repository.listActiveMetadataForOwner({ ownerId, limit: 2 });
      if (connections.length !== 1) {
        throw new Error(connections.length === 0
          ? 'The owner has no active YouTube connection.'
          : 'The owner has multiple active YouTube connections; select a channel explicitly.');
      }
      const outcome = await refreshOwnerYoutubeOAuthCredential({
        db: input.db,
        credentialId: connections[0].id,
        ownerId,
        keyringSecret: input.keyringSecret,
        activeKeyVersion: input.activeKeyVersion,
        clientId: input.clientId,
        clientSecret: input.clientSecret,
        journalNamespace: input.journalNamespace,
        now: (input.now ?? (() => new Date()))().toISOString(),
      });
      if (outcome.status !== 'refreshed') {
        throw new Error(outcome.status === 'recovered'
          ? 'YouTube credential recovery completed; retry reconciliation in a new request.'
          : outcome.status === 'conflict'
            ? 'YouTube credential is in conflict and requires account recovery.'
            : 'The owner YouTube connection is unavailable.');
      }
      return outcome.accessToken;
    },
  };
}
