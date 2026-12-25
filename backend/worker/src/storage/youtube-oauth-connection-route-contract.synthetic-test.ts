import {
  canManageYoutubeOAuthConnection,
  createYoutubeOAuthConnectionStatusBody,
  createYoutubeOAuthDisconnectHttpResult,
  createYoutubeOAuthOrphanedRefreshRecoveryHttpResult,
} from './youtube-oauth-connection-route-contract';

export async function runYoutubeOAuthConnectionRouteContractSyntheticTests(): Promise<Record<string, boolean>> {
  const checks: Record<string, boolean> = {};
  checks.onlyOwnerAndAdminCanManage = canManageYoutubeOAuthConnection('OWNER') &&
    canManageYoutubeOAuthConnection('ADMIN') &&
    !canManageYoutubeOAuthConnection('USER') &&
    !canManageYoutubeOAuthConnection('AGENT');
  const body = createYoutubeOAuthConnectionStatusBody([{
    id: 'credential-safe-id',
    youtubeChannelId: 'UC-synthetic',
    channelTitle: 'Synthetic Channel',
    connectedAt: '2026-12-12T00:00:00.000Z',
    lastRefreshedAt: null,
    updatedAt: '2026-12-12T00:00:00.000Z',
  }]);
  const serialized = JSON.stringify(body);
  checks.statusResponseContainsOnlyAllowlistedMetadata = body.connected &&
    body.connections[0].channel.title === 'Synthetic Channel' &&
    !serialized.includes('refreshToken') && !serialized.includes('accessToken') &&
    !serialized.includes('ciphertext') && !serialized.includes('keyVersion');
  const empty = createYoutubeOAuthConnectionStatusBody([]);
  checks.emptyStatusIsExplicitlyDisconnected = empty.connected === false && empty.connections.length === 0;
  const notFound = createYoutubeOAuthDisconnectHttpResult({ local: 'not_found', remote: 'not_attempted' });
  checks.notFoundDoesNotClaimDisconnect = notFound.statusCode === 404 && notFound.body.status === 'not_found';
  const conflict = createYoutubeOAuthDisconnectHttpResult({ local: 'conflict', remote: 'unavailable' });
  checks.concurrentChangeReturnsConflict = conflict.statusCode === 409 && conflict.body.status === 'conflict';
  const confirmed = createYoutubeOAuthDisconnectHttpResult({ local: 'revoked', remote: 'confirmed' });
  checks.confirmedRemoteRevocationIsReported = confirmed.statusCode === 200 &&
    confirmed.body.status === 'disconnected' && confirmed.body.remote === 'confirmed';
  const unavailable = createYoutubeOAuthDisconnectHttpResult({ local: 'revoked', remote: 'unavailable' });
  checks.remoteFailureDoesNotClaimGoogleRevocation = unavailable.statusCode === 200 &&
    unavailable.body.local === 'revoked' && unavailable.body.remote === 'unavailable' &&
    unavailable.body.message.includes('could not confirm remote token revocation');
  const recoveryNotFound = createYoutubeOAuthOrphanedRefreshRecoveryHttpResult({ local: 'not_found', recovery: 'not_performed' });
  checks.orphanedRecoveryNotFoundDoesNotClaimRevocation = recoveryNotFound.statusCode === 404 &&
    recoveryNotFound.body.status === 'not_found' && recoveryNotFound.body.recovery === 'not_performed';
  const recoveryConflict = createYoutubeOAuthOrphanedRefreshRecoveryHttpResult({ local: 'conflict', recovery: 'not_performed' });
  checks.orphanedRecoveryConflictDoesNotClaimRevocation = recoveryConflict.statusCode === 409 &&
    recoveryConflict.body.status === 'conflict' && recoveryConflict.body.recovery === 'not_performed';
  const recoveryRevoked = createYoutubeOAuthOrphanedRefreshRecoveryHttpResult({ local: 'revoked', recovery: 'reconnect_required' });
  checks.orphanedRecoverySuccessRequiresReconnect = recoveryRevoked.statusCode === 200 &&
    recoveryRevoked.body.status === 'revoked' && recoveryRevoked.body.recovery === 'reconnect_required';
  if (Object.values(checks).some((value) => value !== true)) {
    throw new Error(`YouTube OAuth connection route contract checks failed: ${Object.entries(checks).filter(([, value]) => !value).map(([key]) => key).join(', ')}`);
  }
  return checks;
}
