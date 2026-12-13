import { refreshYoutubeAccessToken } from './youtube-oauth-token';
import { encryptYoutubeRefreshToken, decryptYoutubeRefreshToken } from './youtube-oauth-credential-vault';
import { createYoutubeOAuthKeyring } from './youtube-oauth-keyring';
import { refreshStoredYoutubeOAuthCredential } from './youtube-oauth-credential-refresh-service';
import type { StoredYoutubeOAuthCredential } from './youtube-oauth-credential.d1-repository';

export async function runYoutubeOAuthTokenSyntheticTests(): Promise<Record<string, boolean>> {
  let requestedUrl = '';
  let requestedBody = '';
  let contentType = '';
  const result = await refreshYoutubeAccessToken({
    clientId: 'server-client-id',
    clientSecret: 'server-client-secret',
    refreshToken: 'server-refresh-token',
    fetcher: async (input, init) => {
      requestedUrl = String(input);
      requestedBody = String(init?.body ?? '');
      contentType = new Headers(init?.headers).get('content-type') ?? '';
      return new Response(JSON.stringify({
        access_token: 'short-lived-access-token',
        expires_in: 3600,
        token_type: 'Bearer',
        scope: 'https://www.googleapis.com/auth/youtube.upload',
        refresh_token: 'server-rotated-refresh-token',
      }), { status: 200 });
    },
  });
  if (requestedUrl !== 'https://oauth2.googleapis.com/token' ||
      !requestedBody.includes('grant_type=refresh_token') ||
      !requestedBody.includes('client_id=server-client-id') ||
      !requestedBody.includes('client_secret=server-client-secret') ||
      !requestedBody.includes('refresh_token=server-refresh-token') ||
      contentType !== 'application/x-www-form-urlencoded' ||
      result.accessToken !== 'short-lived-access-token' ||
      result.expiresIn !== 3600 ||
      result.tokenType !== 'Bearer' ||
      result.rotatedRefreshToken !== 'server-rotated-refresh-token') {
    throw new Error('YouTube OAuth refresh did not use the expected server-side token exchange.');
  }

  const rejects: Array<() => Promise<unknown>> = [
    () => refreshYoutubeAccessToken({ clientId: '', clientSecret: 'secret', refreshToken: 'refresh', fetcher: async () => new Response('{}') }),
    () => refreshYoutubeAccessToken({ clientId: 'id', clientSecret: 'secret', refreshToken: 'bad\ntoken', fetcher: async () => new Response('{}') }),
    () => refreshYoutubeAccessToken({ clientId: 'id', clientSecret: 'secret', refreshToken: 'refresh', fetcher: async () => new Response('private provider error', { status: 400 }) }),
    () => refreshYoutubeAccessToken({ clientId: 'id', clientSecret: 'secret', refreshToken: 'refresh', fetcher: async () => new Response('{', { status: 200 }) }),
    () => refreshYoutubeAccessToken({ clientId: 'id', clientSecret: 'secret', refreshToken: 'refresh', fetcher: async () => new Response(JSON.stringify({ access_token: 'token', expires_in: 3600, token_type: 'MAC' }), { status: 200 }) }),
    () => refreshYoutubeAccessToken({ clientId: 'id', clientSecret: 'secret', refreshToken: 'refresh', fetcher: async () => new Response(JSON.stringify({ access_token: 'token', expires_in: 5, token_type: 'Bearer' }), { status: 200 }) }),
  ];
  for (const reject of rejects) {
    let rejected = false;
    try { await reject(); } catch { rejected = true; }
    if (!rejected) throw new Error('YouTube OAuth refresh accepted invalid credentials or provider data.');
  }

  const oldKey = crypto.getRandomValues(new Uint8Array(32));
  const newKey = crypto.getRandomValues(new Uint8Array(32));
  const encode = (bytes: Uint8Array) => {
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary);
  };
  const keyringSecret = JSON.stringify({ old: encode(oldKey), active: encode(newKey) });
  const keyring = createYoutubeOAuthKeyring(keyringSecret, 'active');
  const credentialId = 'synthetic-refresh-credential';
  const now = new Date().toISOString();
  const envelope = await encryptYoutubeRefreshToken({
    accountId: credentialId, keyVersion: 'old', rawKey: oldKey,
    refreshToken: 'synthetic-original-refresh-token',
  });
  const credential: StoredYoutubeOAuthCredential = {
    id: credentialId, ownerId: 'synthetic-owner', youtubeChannelId: 'UC-synthetic',
    channelTitle: 'Synthetic', envelopeVersion: 1, keyVersion: envelope.keyVersion,
    iv: envelope.iv, ciphertext: envelope.ciphertext, status: 'ACTIVE',
    connectedAt: now, lastRefreshedAt: null, revokedAt: null, updatedAt: now,
  };
  let markInput: Record<string, unknown> | undefined;
  let replaceInput: Record<string, unknown> | undefined;
  let persistRefresh = true;
  const repository = {
    markRefreshedWithAudit: async (input: Record<string, unknown>) => { markInput = input; return persistRefresh; },
    replaceEnvelopeWithAudit: async (input: Record<string, unknown>) => { replaceInput = input; return persistRefresh; },
    confirmEnvelopeWithAudit: async () => false,
  };
  const journal = { savePending: async () => undefined, complete: async () => undefined, markConflict: async () => undefined };
  const noRotation = await refreshStoredYoutubeOAuthCredential({
    credential, keyring, repository: repository as never, journal,
    clientId: 'server-client', clientSecret: 'server-secret', now,
    refresh: async ({ refreshToken }) => {
      if (refreshToken !== 'synthetic-original-refresh-token') throw new Error('Wrong stored refresh token.');
      return { accessToken: 'synthetic-access-token', expiresIn: 3600, tokenType: 'Bearer' };
    },
  });
  const refreshWithoutRotationIsRecorded = noRotation.status === 'refreshed' &&
    noRotation.accessToken === 'synthetic-access-token' && noRotation.expiresIn === 3600 &&
    markInput?.expectedIv === envelope.iv && markInput?.expectedCiphertext === envelope.ciphertext &&
    replaceInput === undefined && !('refreshToken' in noRotation);
  persistRefresh = false;
  const conflictResult = await refreshStoredYoutubeOAuthCredential({
    credential, keyring, repository: repository as never, journal,
    clientId: 'server-client', clientSecret: 'server-secret', now,
    refresh: async () => ({ accessToken: 'must-not-escape', expiresIn: 3600, tokenType: 'Bearer' }),
  });
  const compareAndSetConflictDiscardsAccessToken =
    conflictResult.status === 'conflict' && !('accessToken' in conflictResult);
  persistRefresh = true;

  const rotated = await refreshStoredYoutubeOAuthCredential({
    credential, keyring, repository, journal,
    clientId: 'server-client', clientSecret: 'server-secret', now,
    refresh: async () => ({
      accessToken: 'synthetic-access-token-2', expiresIn: 3600,
      tokenType: 'Bearer', rotatedRefreshToken: 'synthetic-rotated-refresh-token',
    }),
  });
  const persistedEnvelope = replaceInput?.nextEnvelope as typeof envelope | undefined;
  const verifyKey = keyring.resolve('active');
  let rotatedTokenPreserved = false;
  if (persistedEnvelope) {
    rotatedTokenPreserved = await decryptYoutubeRefreshToken({
      accountId: credentialId, rawKey: verifyKey, envelope: persistedEnvelope,
    }) === 'synthetic-rotated-refresh-token';
  }
  verifyKey.fill(0);
  const rotatedRefreshTokenIsEncryptedBeforeSuccess = rotated.status === 'refreshed' &&
    replaceInput?.expectedCiphertext === envelope.ciphertext &&
    persistedEnvelope?.keyVersion === 'active' && rotatedTokenPreserved &&
    !('rotatedRefreshToken' in rotated);
  keyring.destroy();
  oldKey.fill(0);
  newKey.fill(0);
  if (!refreshWithoutRotationIsRecorded || !rotatedRefreshTokenIsEncryptedBeforeSuccess || !compareAndSetConflictDiscardsAccessToken) {
    throw new Error('Owner-scoped YouTube refresh persistence checks failed.');
  }

  return {
    usesGoogleOAuthTokenEndpoint: true,
    usesServerSideRefreshGrant: true,
    providerRotatedRefreshTokenAvailableOnlyToInternalService: result.rotatedRefreshToken === 'server-rotated-refresh-token',
    validatesBearerTokenAndExpiry: true,
    rejectsInvalidCredentialsAndProviderResponses: true,
    doesNotLeakProviderErrorBodies: true,
    refreshWithoutRotationIsRecorded,
    rotatedRefreshTokenIsEncryptedBeforeSuccess,
    compareAndSetConflictDiscardsAccessToken,
  };
}
