import { consumeYoutubeOAuthCallbackState } from './youtube-oauth-authorization-session';
import { exchangeYoutubeOAuthAuthorizationCode } from './youtube-oauth-code-exchange';
import { encryptYoutubeRefreshToken } from './youtube-oauth-credential-vault';
import { revokeYoutubeOAuthRefreshToken } from './youtube-oauth-remote-revocation';
import type { createYoutubeOAuthKeyring } from './youtube-oauth-keyring';

type Keyring = ReturnType<typeof createYoutubeOAuthKeyring>;
type SessionRepository = Parameters<typeof consumeYoutubeOAuthCallbackState>[0]['repository'];
type CredentialRepository = {
  insertActiveWithAudit(input: {
    id: string; ownerId: string; youtubeChannelId: string; channelTitle?: string | null;
    envelope: { envelopeVersion: 1; keyVersion: string; iv: string; ciphertext: string }; now: string; auditEventId: string;
  }): Promise<boolean>;
};

export type YoutubeChannelIdentity = { channelId: string; title: string | null };

export async function fetchYoutubeChannelIdentity(input: {
  accessToken: string;
  fetcher?: typeof fetch;
}): Promise<YoutubeChannelIdentity> {
  if (!input.accessToken || input.accessToken.length > 8192 || /[\r\n]/.test(input.accessToken)) {
    throw new Error('A valid YouTube access token is required.');
  }
  const response = await (input.fetcher ?? fetch)(
    'https://www.googleapis.com/youtube/v3/channels?part=id%2Csnippet&mine=true',
    { headers: { authorization: `Bearer ${input.accessToken}`, accept: 'application/json' } },
  );
  if (!response.ok) throw new Error('YouTube channel identity could not be verified.');
  let payload: unknown;
  try { payload = await response.json(); }
  catch { throw new Error('YouTube returned an invalid channel response.'); }
  const items = payload && typeof payload === 'object' ? (payload as { items?: unknown }).items : null;
  if (!Array.isArray(items) || items.length !== 1 || !items[0] || typeof items[0] !== 'object') {
    throw new Error('A single authorized YouTube channel is required.');
  }
  const channel = items[0] as { id?: unknown; snippet?: { title?: unknown } };
  if (typeof channel.id !== 'string' || !/^UC[A-Za-z0-9_-]{20,30}$/.test(channel.id)) {
    throw new Error('YouTube channel identity is invalid.');
  }
  const title = typeof channel.snippet?.title === 'string' ? channel.snippet.title.slice(0, 200) : null;
  return { channelId: channel.id, title };
}

/**
 * Completes a public OAuth redirect using state as a one-time capability.
 * It consumes state before any external exchange and never trusts a browser-supplied owner.
 */
export async function completeYoutubeOAuthCallback(input: {
  state: string;
  code: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  keyring: Keyring;
  sessionRepository: SessionRepository;
  credentialRepository: CredentialRepository;
  now?: string;
  createId?: () => string;
  exchange?: typeof exchangeYoutubeOAuthAuthorizationCode;
  lookupChannel?: (accessToken: string) => Promise<YoutubeChannelIdentity>;
  /** Best-effort compensation if a provider grant cannot be safely persisted. */
  revoke?: (token: string) => Promise<unknown>;
}): Promise<{ status: 'connected'; credentialId: string; channelId: string; channelTitle: string | null } | { status: 'invalid_state' }> {
  const now = input.now ?? new Date().toISOString();
  const consumed = await consumeYoutubeOAuthCallbackState({
    state: input.state, keyring: input.keyring, repository: input.sessionRepository, now,
  });
  if (!consumed) return { status: 'invalid_state' };

  const token = await (input.exchange ?? exchangeYoutubeOAuthAuthorizationCode)({
    clientId: input.clientId, clientSecret: input.clientSecret, redirectUri: input.redirectUri,
    code: input.code, codeVerifier: consumed.codeVerifier,
  });
  // If any post-exchange step fails, revoke the just-issued grant so an
  // unpersisted Google authorization is not left active. Prefer refresh token;
  // access-token revocation is still useful when offline consent was omitted.
  const revokeToken = token.refreshToken ?? token.accessToken;
  let rawKey: Uint8Array | undefined;
  try {
    if (!token.refreshToken) {
      throw new Error('Google did not issue an offline refresh token; reconnect with consent.');
    }
    const channel = await (input.lookupChannel ?? (async (accessToken) =>
      fetchYoutubeChannelIdentity({ accessToken })))(token.accessToken);
    const credentialId = input.createId?.() ?? crypto.randomUUID();
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(credentialId)) throw new Error('A valid credential ID is required.');

    rawKey = input.keyring.resolve(input.keyring.activeVersion);
    const envelope = await encryptYoutubeRefreshToken({
      accountId: credentialId, keyVersion: input.keyring.activeVersion,
      rawKey, refreshToken: token.refreshToken,
    });
    const saved = await input.credentialRepository.insertActiveWithAudit({
      id: credentialId, ownerId: consumed.ownerId, youtubeChannelId: channel.channelId,
      channelTitle: channel.title, envelope, now, auditEventId: crypto.randomUUID(),
    });
    if (!saved) throw new Error('YouTube connection could not be stored.');
    return { status: 'connected', credentialId, channelId: channel.channelId, channelTitle: channel.title };
  } catch (error) {
    try {
      await (input.revoke ?? (async (value) =>
        revokeYoutubeOAuthRefreshToken({ refreshToken: value })))(revokeToken);
    } catch {
      // Preserve the original failure and never surface provider response details.
    }
    throw error;
  } finally {
    rawKey?.fill(0);
  }
}


/** Consumes a denied Google consent callback without exchanging a code or creating a credential. */
export async function consumeYoutubeOAuthCallbackDenial(input: {
  state: string;
  keyring: Keyring;
  sessionRepository: SessionRepository;
  now?: string;
}): Promise<boolean> {
  const consumed = await consumeYoutubeOAuthCallbackState({
    state: input.state,
    keyring: input.keyring,
    repository: input.sessionRepository,
    now: input.now,
  });
  return consumed !== null;
}
