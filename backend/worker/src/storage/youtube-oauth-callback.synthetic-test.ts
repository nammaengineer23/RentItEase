import { createYoutubeOAuthCallbackSecurityHeaders } from './youtube-oauth-callback-security-headers';
import { startYoutubeOAuthAuthorization } from './youtube-oauth-authorization-session';
import { completeYoutubeOAuthCallback, consumeYoutubeOAuthCallbackDenial } from './youtube-oauth-callback';
import { decryptYoutubeRefreshToken } from './youtube-oauth-credential-vault';

export async function runYoutubeOAuthCallbackSyntheticTests(): Promise<Record<string, boolean>> {
  const callbackHeaders = new Headers(createYoutubeOAuthCallbackSecurityHeaders());
  const callbackHeadersPreventCachingAndReferrers =
    callbackHeaders.get('Cache-Control') === 'no-store' &&
    callbackHeaders.get('Pragma') === 'no-cache' &&
    callbackHeaders.get('Referrer-Policy') === 'no-referrer';
  if (!callbackHeadersPreventCachingAndReferrers) {
    throw new Error('YouTube OAuth callback security headers are incomplete.');
  }
  const rawKey = new Uint8Array(32).fill(9);
  const keyring = { activeVersion: 'synthetic-v1', resolve: () => rawKey.slice() } as never;
  type Row = { id: string; ownerId: string; stateHash: string; envelopeVersion: 1; keyVersion: string; iv: string; ciphertext: string; expiresAt: string; consumedAt: string | null };
  const rows = new Map<string, Row>();
  const sessions = {
    async create(input: { id: string; ownerId: string; stateHash: string; verifierEnvelope: { envelopeVersion: 1; keyVersion: string; iv: string; ciphertext: string }; createdAt: string; expiresAt: string }) {
      rows.set(input.stateHash, { id: input.id, ownerId: input.ownerId, stateHash: input.stateHash,
        ...input.verifierEnvelope, expiresAt: input.expiresAt, consumedAt: null });
      return true;
    },
    async consume(input: { stateHash: string; ownerId: string; now: string }) {
      const row = rows.get(input.stateHash);
      if (!row || row.ownerId !== input.ownerId || row.consumedAt || Date.parse(row.expiresAt) <= Date.parse(input.now)) return null;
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
  const started = await startYoutubeOAuthAuthorization({
    ownerId: 'owner-from-session', clientId: 'synthetic.apps.googleusercontent.com',
    redirectUri: 'https://staging.example.invalid/oauth/youtube/callback',
    keyring, repository: sessions, now, createId: () => 'session-callback',
  });
  const state = new URL(started.authorizationUrl).searchParams.get('state')!;
  const deniedStart = await startYoutubeOAuthAuthorization({
    ownerId: 'owner-denied', clientId: 'synthetic.apps.googleusercontent.com',
    redirectUri: 'https://staging.example.invalid/oauth/youtube/callback',
    keyring, repository: sessions, now, createId: () => 'session-denied',
  });
  const deniedState = new URL(deniedStart.authorizationUrl).searchParams.get('state')!;
  const denialConsumesState = await consumeYoutubeOAuthCallbackDenial({
    state: deniedState, keyring, sessionRepository: sessions, now,
  });
  const denialRejectsReplay = !(await consumeYoutubeOAuthCallbackDenial({
    state: deniedState, keyring, sessionRepository: sessions, now,
  }));
  let exchangeCalled = false;
  let insert: Record<string, unknown> | undefined;
  const result = await completeYoutubeOAuthCallback({
    state, code: 'synthetic-code', clientId: 'synthetic-client',
    clientSecret: 'synthetic-secret', redirectUri: 'https://staging.example.invalid/oauth/youtube/callback',
    keyring, sessionRepository: sessions,
    credentialRepository: { async insertActive(input) { insert = input; return true; } },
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
  const envelope = insert?.envelope as { envelopeVersion: 1; keyVersion: string; iv: string; ciphertext: string } | undefined;
  const decrypted = envelope ? await decryptYoutubeRefreshToken({
    accountId: 'credential-callback', rawKey,
    envelope,
  }) : '';
  const savedOwnerIsSessionOwner = insert?.ownerId === 'owner-from-session';
  const persistedOnlyEncryptedRefreshToken = !!envelope && decrypted === 'synthetic-refresh';
  const safeResult = result.status === 'connected' && result.channelId === 'UC1234567890123456789012' &&
    !('refreshToken' in result) && !('accessToken' in result);
  const replay = await completeYoutubeOAuthCallback({
    state, code: 'replay-code', clientId: 'synthetic-client', clientSecret: 'synthetic-secret',
    redirectUri: 'https://staging.example.invalid/oauth/youtube/callback',
    keyring, sessionRepository: sessions,
    credentialRepository: { async insertActive() { return true; } }, now,
    exchange: async () => { throw new Error('Replay must not exchange.'); },
  });
  rawKey.fill(0);
  const checks = {
    callbackHeadersPreventCachingAndReferrers,\n    denialConsumesState,\n    denialRejectsReplay,
    consumesStateBeforeExternalExchange: exchangeCalled,
    derivesOwnerOnlyFromStoredSession: savedOwnerIsSessionOwner,
    verifiesChannelBeforePersistence: insert?.youtubeChannelId === 'UC1234567890123456789012',
    encryptsRefreshTokenBeforeD1Persistence: persistedOnlyEncryptedRefreshToken,
    returnsOnlySafeConnectionMetadata: safeResult,
    rejectsStateReplayBeforeExchange: replay.status === 'invalid_state',
  };
  if (Object.values(checks).some((value) => !value)) throw new Error('YouTube OAuth callback synthetic checks failed.');
  return checks;
}
