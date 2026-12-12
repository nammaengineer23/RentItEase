import type { YoutubeOAuthCredentialSafeMetadata } from './youtube-oauth-credential.d1-repository';
import type { YoutubeOAuthDisconnectResult } from './youtube-oauth-credential-disconnect-orchestrator';

export function canManageYoutubeOAuthConnection(role: string): boolean {
  return role === 'OWNER' || role === 'ADMIN';
}

/** Explicit allowlist prevents repository/internal credential fields reaching clients. */
export function createYoutubeOAuthConnectionStatusBody(
  connections: YoutubeOAuthCredentialSafeMetadata[],
) {
  return {
    status: 'ok' as const,
    connected: connections.length > 0,
    connections: connections.map((connection) => ({
      id: connection.id,
      channel: { id: connection.youtubeChannelId, title: connection.channelTitle },
      connectedAt: connection.connectedAt,
      lastRefreshedAt: connection.lastRefreshedAt,
      updatedAt: connection.updatedAt,
    })),
  };
}

export function createYoutubeOAuthDisconnectHttpResult(result: YoutubeOAuthDisconnectResult) {
  if (result.local === 'not_found') {
    return { statusCode: 404 as const, body: { status: 'not_found' as const } };
  }
  if (result.local === 'conflict') {
    return {
      statusCode: 409 as const,
      body: { status: 'conflict' as const, error: 'Connection state changed; refresh and retry.' },
    };
  }
  return {
    statusCode: 200 as const,
    body: {
      status: 'disconnected' as const,
      local: 'revoked' as const,
      remote: result.remote,
      message: result.remote === 'confirmed'
        ? 'YouTube access was revoked and the local connection was removed.'
        : 'The local connection was removed, but Google could not confirm remote token revocation. Review Google Account access if needed.',
    },
  };
}
