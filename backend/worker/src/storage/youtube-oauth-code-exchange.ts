export type YoutubeOAuthCodeExchangeResult = {
  accessToken: string;
  expiresIn: number;
  tokenType: 'Bearer';
  scope?: string;
  refreshToken?: string;
};

export type YoutubeOAuthCodeExchangeFetcher = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

function validHttpsRedirectUri(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && !url.hash && url.href.length <= 2048;
  } catch {
    return false;
  }
}

/**
 * Exchanges a Google authorization code only on the Worker. Callers must first
 * consume the owner-bound, one-time OAuth state and retrieve its PKCE verifier.
 * Never expose this function directly to an untrusted client.
 */
export async function exchangeYoutubeOAuthAuthorizationCode(input: {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  code: string;
  codeVerifier: string;
  fetcher?: YoutubeOAuthCodeExchangeFetcher;
}): Promise<YoutubeOAuthCodeExchangeResult> {
  if (!input.clientId || input.clientId.length > 512 || /[\\r\\n]/.test(input.clientId) ||
      !input.clientSecret || input.clientSecret.length > 8192 || /[\\r\\n]/.test(input.clientSecret) ||
      !validHttpsRedirectUri(input.redirectUri) ||
      !input.code || input.code.length > 8192 || /[\\r\\n]/.test(input.code) ||
      !/^[A-Za-z0-9_-]{43,128}$/.test(input.codeVerifier)) {
    throw new Error('Valid server-side YouTube OAuth authorization details are required.');
  }

  const body = new URLSearchParams({
    client_id: input.clientId,
    client_secret: input.clientSecret,
    code: input.code,
    code_verifier: input.codeVerifier,
    redirect_uri: input.redirectUri,
    grant_type: 'authorization_code',
  });
  const response = await (input.fetcher ?? fetch)('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
    body: body.toString(),
  });
  if (!response.ok) {
    throw new Error(response.status === 400 || response.status === 401
      ? 'YouTube OAuth authorization was rejected.'
      : 'YouTube OAuth token request failed.');
  }

  let payload: unknown;
  try { payload = await response.json(); }
  catch { throw new Error('Google returned an invalid OAuth token response.'); }
  if (!payload || typeof payload !== 'object') throw new Error('Google returned an incomplete OAuth token response.');
  const token = payload as Record<string, unknown>;
  if (typeof token.access_token !== 'string' || !token.access_token || token.access_token.length > 8192 ||
      /[\\r\\n]/.test(token.access_token) || token.token_type !== 'Bearer' ||
      typeof token.expires_in !== 'number' || !Number.isFinite(token.expires_in) ||
      token.expires_in < 60 || token.expires_in > 86400) {
    throw new Error('Google returned an incomplete OAuth token response.');
  }
  if (token.refresh_token !== undefined &&
      (typeof token.refresh_token !== 'string' || !token.refresh_token ||
       token.refresh_token.length > 16384 || /[\\r\\n]/.test(token.refresh_token))) {
    throw new Error('Google returned an invalid OAuth refresh token.');
  }
  return {
    accessToken: token.access_token,
    expiresIn: token.expires_in,
    tokenType: 'Bearer',
    scope: typeof token.scope === 'string' ? token.scope : undefined,
    refreshToken: typeof token.refresh_token === 'string' ? token.refresh_token : undefined,
  };
}
