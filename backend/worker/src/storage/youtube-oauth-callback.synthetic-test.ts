import { createYoutubeOAuthCallbackPage, createYoutubeOAuthCallbackSecurityHeaders } from './youtube-oauth-callback-security-headers';
import { startYoutubeOAuthAuthorization } from './youtube-oauth-authorization-session';
import { completeYoutubeOAuthCallback, consumeYoutubeOAuthCallbackDenial } from './youtube-oauth-callback';
import { decryptYoutubeRefreshToken } from './youtube-oauth-credential-vault';

export async function runYoutubeOAuthCallbackSyntheticTests(): Promise<Record<string, boolean>> {
  const callbackNonce = 'synthetic-callback-nonce';
  const callbackHeaders = new Headers(createYoutubeOAuthCallbackSecurityHeaders(callbackNonce));
  const callbackPage = createYoutubeOAuthCallbackPage(callbackNonce, 'received');
  const callbackPageScrubsBrowserUrl = callbackPage.includes(`nonce="${callbackNonce}"`) &&
    callbackPage.includes("history.replaceState(null, '', location.pathname)") &&
    !callbackPage.includes('code=') && !callbackPage.includes('state=');
  const callbackPageDoesNotRenderProviderSecrets = !callbackPage.includes('synthetic-code') &&
    !callbackPage.includes('synthetic-refresh') && !callbackPage.includes('owner-from-session');
  const callbackHeadersPreventCachingAndReferrers =
    callbackHeaders.get('Cache-Control') === 'no-store' &&
    callbackHeaders.get('Pragma') === 'no-cache' &&
    callbackHeaders.get('Referrer-Policy') === 'no-referrer';
  const callbackHeadersPreventContentEmbeddingAndSniffing =
    callbackHeaders.get('Content-Security-Policy') === `default-src 'none'; script-src 'nonce-${callbackNonce}'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'` &&
    callbackHeaders.get('X-Content-Type-Options') === 'nosniff' &&
    callbackHeaders.get('X-Frame-Options') === 'DENY' &&
    callbackHeaders.get('X-Robots-Tag') === 'noindex, nofollow, noarchive';
  if (!callbackHeadersPreventCachingAndReferrers || !callbackHeadersPreventContentEmbeddingAndSniffing ||
      !callbackPageScrubsBrowserUrl || !callbackPageDoesNotRenderProviderSecrets) {
    throw new Error('YouTube OAuth callback security headers are incomplete.');
  }

  const rawKey = new Uint8Array(32).fill(9);
  const keyring = { activeVersion: 'synthetic-v1', resolve: () => rawKey.slice() } as never;
  type Row = {
    id: string; ownerId: string; stateHash: string; envelopeVersion: 1; keyVersion: string;
    iv: string; ciphertext: string; expiresAt: string; consumedAt: string | null;
  };
  const rows = new Map<string, Row>();
  const sessions = {
    async create(input: {
      id: string; ownerId: string; stateHash: string;
      verifierEnvelope: { envelopeVersion: 1; keyVersion: string; iv: string; ciphertext: string };
      createdAt: string; expiresAt: string;
    }) {
      rows.set(input.stateHash, {
        id: input.id, ownerId: input.ownerId, stateHash: input.stateHash,
        ...input.verifierEnvelope, expiresAt: input.expiresAt, consumedAt: null,
      });
      return true;
    },
    async consume(input: { stateHash: string; ownerId: string; now: string }) {
      const row = rows.get(input.stateHash);
      if (!row || row.ownerId !== input.ownerId || row.consumedAt ||
          Date.parse(row.expiresAt) <= Date.parse(input.now)) return null;
      row.consumedAt = input.now;
      return { ...row, consumedAt: input.now };
    },
    async consumeForCallback(input: { stateHash: string; now: string }) {
      const row = rows.get(input.stateHash);
      if (!row || row.consumedAt || Date.parse(row.expiresAt) <= Date.parse(input.now)) return null;
      row.consumedAt = input.now;
      return { ...row, consumedAt: input.now };
    },
  };
  const now = '2026-12-12T00:00:00.000Z';
  let sessionSequence = 0;
  const createState = async (ownerId: string) => {
    sessionSequence += 1;
    const started = await startYoutubeOAuthAuthorization({
      ownerId, clientId: 'synthetic.apps.googleusercontent.com',
      redirectUri: 'https://staging.example.invalid/oauth/youtube/callback',
      keyring, repository: sessions, now, createId: () => `session-${sessionSequence}`,
    });
    return new URL(started.authorizationUrl).searchParams.get('state')!;
  };

  const state = await createState('owner-from-session');
  const deniedState = await createState('owner-denied');
  const denialConsumesState = await consumeYoutubeOAuthCallbackDenial({
    state: deniedState, keyring, sessionRepository: sessions, now,
  });
  const denialRejectsReplay = !(await consumeYoutubeOAuthCallbackDenial({
    state: deniedState, keyring, sessionRepository: sessions, now,
  }));

  let exchangeCalled = false;
  let insert: Record<string, unknown> | undefined;
  let auditEventId: string | undefined;
  const result = await completeYoutubeOAuthCallback({
    state, code: 'synthetic-code', clientId: 'synthetic-client',
    clientSecret: 'synthetic-secret', redirectUri: 'https://staging.example.invalid/oauth/youtube/callback',
    keyring, sessionRepository: sessions,
    credentialRepository: { async insertActiveWithAudit(input) { insert = input; auditEventId = input.auditEventId; return true; } },
    now, createId: () => 'credential-callback',
    exchange: async (input) => {
      exchangeCalled = true;
      if (input.codeVerifier.length !== 43) throw new Error('PKCE verifier missing.');
      if ([...rows.values()][0]?.consumedAt !== now) throw new Error('OAuth state must be consumed before exchange.');
      return { accessToken: 'synthetic-access', refreshToken: 'synthetic-refresh', tokenType: 'Bearer', expiresIn: 3600 };
    },
    lookupChannel: async (accessToken) => {
      if (accessToken !== 'synthetic-access') throw new Error('Unexpected access token.');
      return { channelId: 'UC1234567890123456789012', title: 'Synthetic Channel' };
    },
  });
  const envelope = insert?.envelope as {
    envelopeVersion: 1; keyVersion: string; iv: string; ciphertext: string;
  } | undefined;
  const decrypted = envelope ? await decryptYoutubeRefreshToken({
    accountId: 'credential-callback', rawKey, envelope,
  }) : '';
  const savedOwnerIsSessionOwner = insert?.ownerId === 'owner-from-session';
  const persistedOnlyEncryptedRefreshToken = !!envelope && decrypted === 'synthetic-refresh';
  const connectionHasAuditIdentity = typeof auditEventId === 'string' && auditEventId.length > 0;
  const safeResult = result.status === 'connected' &&
    result.channelId === 'UC1234567890123456789012' &&
    !('refreshToken' in result) && !('accessToken' in result);
  const replay = await completeYoutubeOAuthCallback({
    state, code: 'replay-code', clientId: 'synthetic-client', clientSecret: 'synthetic-secret',
    redirectUri: 'https://staging.example.invalid/oauth/youtube/callback',
    keyring, sessionRepository: sessions,
    credentialRepository: { async insertActiveWithAudit() { return true; } }, now,
    exchange: async () => { throw new Error('Replay must not exchange.'); },
  });

  const exchangeFailureState = await createState('owner-exchange-failure');
  let exchangeFailureInsertCalls = 0;
  let exchangeFailureCalls = 0;
  let exchangeFailureRejected = false;
  try {
    await completeYoutubeOAuthCallback({
      state: exchangeFailureState, code: 'synthetic-failing-code',
      clientId: 'synthetic-client', clientSecret: 'synthetic-secret',
      redirectUri: 'https://staging.example.invalid/oauth/youtube/callback',
      keyring, sessionRepository: sessions, now,
      credentialRepository: { async insertActiveWithAudit() { exchangeFailureInsertCalls += 1; return true; } },
      exchange: async () => { exchangeFailureCalls += 1; throw new Error('Synthetic token endpoint outage.'); },
    });
  } catch { exchangeFailureRejected = true; }
  let exchangeFailureReplayCalls = 0;
  const exchangeFailureReplay = await completeYoutubeOAuthCallback({
    state: exchangeFailureState, code: 'synthetic-retry-code',
    clientId: 'synthetic-client', clientSecret: 'synthetic-secret',
    redirectUri: 'https://staging.example.invalid/oauth/youtube/callback',
    keyring, sessionRepository: sessions,
    credentialRepository: { async insertActiveWithAudit() { return true; } }, now,
    exchange: async () => { exchangeFailureReplayCalls += 1; throw new Error('Consumed state must reject replay.'); },
  });
  const exchangeFailureIsTerminalAndUnpersisted =
    exchangeFailureRejected && exchangeFailureCalls === 1 && exchangeFailureInsertCalls === 0 &&
    exchangeFailureReplay.status === 'invalid_state' && exchangeFailureReplayCalls === 0;

  const channelFailureState = await createState('owner-channel-failure');
  let channelFailureInsertCalls = 0;
  let channelFailureRevocations = 0;
  let channelFailureRejected = false;
  try {
    await completeYoutubeOAuthCallback({
      state: channelFailureState, code: 'synthetic-channel-code',
      clientId: 'synthetic-client', clientSecret: 'synthetic-secret',
      redirectUri: 'https://staging.example.invalid/oauth/youtube/callback',
      keyring, sessionRepository: sessions, now,
      credentialRepository: { async insertActiveWithAudit() { channelFailureInsertCalls += 1; return true; } },
      exchange: async () => ({
        accessToken: 'synthetic-access', refreshToken: 'synthetic-refresh',
        tokenType: 'Bearer', expiresIn: 3600,
      }),
      lookupChannel: async () => { throw new Error('Synthetic channel lookup outage.'); },
      revoke: async (value) => { if (value !== 'synthetic-refresh') throw new Error('Unexpected revoke token.'); channelFailureRevocations += 1; },
    });
  } catch { channelFailureRejected = true; }
  let channelFailureReplayCalls = 0;
  const channelFailureReplay = await completeYoutubeOAuthCallback({
    state: channelFailureState, code: 'synthetic-channel-retry-code',
    clientId: 'synthetic-client', clientSecret: 'synthetic-secret',
    redirectUri: 'https://staging.example.invalid/oauth/youtube/callback',
    keyring, sessionRepository: sessions,
    credentialRepository: { async insertActiveWithAudit() { return true; } }, now,
    exchange: async () => {
      channelFailureReplayCalls += 1;
      return { accessToken: 'synthetic-access', refreshToken: 'synthetic-refresh', tokenType: 'Bearer', expiresIn: 3600 };
    },
  });
  const channelFailureIsTerminalAndUnpersisted =
    channelFailureRejected && channelFailureInsertCalls === 0 && channelFailureRevocations === 1 &&
    channelFailureReplay.status === 'invalid_state' && channelFailureReplayCalls === 0;

  const missingOfflineState = await createState('owner-missing-offline');
  let missingOfflineRevokedAccessToken = false;
  let missingOfflinePersistCalls = 0;
  let missingOfflineRejected = false;
  try {
    await completeYoutubeOAuthCallback({
      state: missingOfflineState, code: 'synthetic-no-offline-code',
      clientId: 'synthetic-client', clientSecret: 'synthetic-secret',
      redirectUri: 'https://staging.example.invalid/oauth/youtube/callback',
      keyring, sessionRepository: sessions, now,
      credentialRepository: { async insertActiveWithAudit() { missingOfflinePersistCalls += 1; return true; } },
      exchange: async () => ({
        accessToken: 'synthetic-access-only', tokenType: 'Bearer', expiresIn: 3600,
      } as never),
      revoke: async (value) => {
        if (value !== 'synthetic-access-only') throw new Error('Unexpected compensation token.');
        missingOfflineRevokedAccessToken = true;
      },
    });
  } catch (error) {
    missingOfflineRejected = error instanceof Error &&
      error.message.includes('offline refresh token');
  }
  const missingOfflineGrantIsRevokedAndNeverPersisted =
    missingOfflineRejected && missingOfflineRevokedAccessToken && missingOfflinePersistCalls === 0;

  const revokeFailureState = await createState('owner-revoke-failure');
  let revokeFailureInsertCalls = 0;
  let revokeFailurePreservesOriginalError = false;
  try {
    await completeYoutubeOAuthCallback({
      state: revokeFailureState, code: 'synthetic-revoke-failure-code',
      clientId: 'synthetic-client', clientSecret: 'synthetic-secret',
      redirectUri: 'https://staging.example.invalid/oauth/youtube/callback',
      keyring, sessionRepository: sessions, now,
      credentialRepository: { async insertActiveWithAudit() { revokeFailureInsertCalls += 1; return false; } },
      exchange: async () => ({
        accessToken: 'synthetic-access', refreshToken: 'synthetic-refresh',
        tokenType: 'Bearer', expiresIn: 3600,
      }),
      lookupChannel: async () => ({ channelId: 'UC1234567890123456789012', title: 'Synthetic Channel' }),
      revoke: async () => { throw new Error('Synthetic provider revocation failure with secret-like detail.'); },
    });
  } catch (error) {
    revokeFailurePreservesOriginalError = error instanceof Error &&
      error.message === 'YouTube connection could not be stored.';
  }
  const revokeFailureDoesNotMaskPersistenceFailure =
    revokeFailurePreservesOriginalError && revokeFailureInsertCalls === 1;

  const persistenceFailureState = await createState('owner-persistence-failure');
  let persistenceFailureRejected = false;
  let persistenceFailureCalls = 0;
  let persistenceFailureRevocations = 0;
  try {
    await completeYoutubeOAuthCallback({
      state: persistenceFailureState, code: 'synthetic-persistence-code',
      clientId: 'synthetic-client', clientSecret: 'synthetic-secret',
      redirectUri: 'https://staging.example.invalid/oauth/youtube/callback',
      keyring, sessionRepository: sessions, now,
      credentialRepository: { async insertActiveWithAudit() { persistenceFailureCalls += 1; return false; } },
      exchange: async () => ({
        accessToken: 'synthetic-access', refreshToken: 'synthetic-refresh',
        tokenType: 'Bearer', expiresIn: 3600,
      }),
      lookupChannel: async () => ({ channelId: 'UC1234567890123456789012', title: 'Synthetic Channel' }),
      revoke: async (value) => { if (value !== 'synthetic-refresh') throw new Error('Unexpected revoke token.'); persistenceFailureRevocations += 1; },
    });
  } catch { persistenceFailureRejected = true; }
  let persistenceFailureReplayCalls = 0;
  const persistenceFailureReplay = await completeYoutubeOAuthCallback({
    state: persistenceFailureState, code: 'synthetic-persistence-retry-code',
    clientId: 'synthetic-client', clientSecret: 'synthetic-secret',
    redirectUri: 'https://staging.example.invalid/oauth/youtube/callback',
    keyring, sessionRepository: sessions,
    credentialRepository: { async insertActiveWithAudit() { return true; } }, now,
    exchange: async () => {
      persistenceFailureReplayCalls += 1;
      return { accessToken: 'synthetic-access', refreshToken: 'synthetic-refresh', tokenType: 'Bearer', expiresIn: 3600 };
    },
  });
  const persistenceFailureIsTerminalAndUnpersisted =
    persistenceFailureRejected && persistenceFailureCalls === 1 && persistenceFailureRevocations === 1 &&
    persistenceFailureReplay.status === 'invalid_state' && persistenceFailureReplayCalls === 0;

  rawKey.fill(0);
  const checks = {
    callbackHeadersPreventCachingAndReferrers,
    callbackHeadersPreventContentEmbeddingAndSniffing,
    callbackPageScrubsBrowserUrl,
    callbackPageDoesNotRenderProviderSecrets,
    denialConsumesState,
    denialRejectsReplay,
    consumesStateBeforeExternalExchange: exchangeCalled,
    derivesOwnerOnlyFromStoredSession: savedOwnerIsSessionOwner,
    verifiesChannelBeforePersistence: insert?.youtubeChannelId === 'UC1234567890123456789012',
    encryptsRefreshTokenBeforeD1Persistence: persistedOnlyEncryptedRefreshToken,
    returnsOnlySafeConnectionMetadata: safeResult,
    assignsConnectedAuditEvent: connectionHasAuditIdentity,
    rejectsStateReplayBeforeExchange: replay.status === 'invalid_state',
    exchangeFailureIsTerminalAndUnpersisted,
    channelFailureIsTerminalAndUnpersisted,
    missingOfflineGrantIsRevokedAndNeverPersisted,
    revokeFailureDoesNotMaskPersistenceFailure,
    persistenceFailureIsTerminalAndUnpersisted,
  };
  if (Object.values(checks).some((value) => !value)) {
    throw new Error('YouTube OAuth callback synthetic checks failed.');
  }
  return checks;
}
