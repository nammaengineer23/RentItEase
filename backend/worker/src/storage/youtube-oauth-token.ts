export type YoutubeOAuthFetcher = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

export type YoutubeAccessToken = {
  accessToken: string;
  expiresIn: number;
  tokenType: 'Bearer';
  scope?: string;
  rotatedRefreshToken?: string;
};

/**
 * Exchanges a server-held refresh token for a short-lived access token.
 * OAuth client credentials and refresh tokens must come from Worker secrets;
 * never call this with values supplied by a mobile or browser client.
 */
export async function refreshYoutubeAccessToken(input: {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  fetcher?: YoutubeOAuthFetcher;
}): Promise<YoutubeAccessToken> {
  for (const [name, value] of Object.entries({
    clientId: input.clientId,
    clientSecret: input.clientSecret,
    refreshToken: input.refreshToken,
  })) {
    if (!value || value.length > 8192 || /[\r\n]/.test(value)) {
      throw new Error('Valid server-side YouTube OAuth credentials are required.');
    }
    if (name === 'clientId' && value.length > 512) {
      throw new Error('Valid server-side YouTube OAuth credentials are required.');
    }
  }

  const body = new URLSearchParams({
    client_id: input.clientId,
    client_secret: input.clientSecret,
    refresh_token: input.refreshToken,
    grant_type: 'refresh_token',
  });
  const response = await (input.fetcher ?? fetch)(
    'https://oauth2.googleapis.com/token',
    {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        accept: 'application/json',
      },
      body: body.toString(),
    },
  );
  if (!response.ok) {
    // Do not forward Google response bodies or any credential material.
    throw new Error(response.status === 400 || response.status === 401
      ? 'YouTube OAuth refresh was rejected.'
      : 'YouTube OAuth token request failed.');
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new Error('Google returned an invalid OAuth token response.');
  }
  if (!payload || typeof payload !== 'object') {
    throw new Error('Google returned an incomplete OAuth token response.');
  }
  const token = payload as Record<string, unknown>;
  if (typeof token.access_token !== 'string' ||
      !token.access_token ||
      token.access_token.length > 8192 ||
      /[\r\n]/.test(token.access_token) ||
      token.token_type !== 'Bearer' ||
      typeof token.expires_in !== 'number' ||
      !Number.isFinite(token.expires_in) ||
      token.expires_in < 60 ||
      token.expires_in > 86400) {
    throw new Error('Google returned an incomplete OAuth token response.');
  }
  const rotatedRefreshToken = token.refresh_token;
  if (rotatedRefreshToken !== undefined && (typeof rotatedRefreshToken !== 'string' || !rotatedRefreshToken || rotatedRefreshToken.length > 16_384 || /[\r\n]/.test(rotatedRefreshToken))) {
    throw new Error('Google returned an invalid OAuth refresh token.');
  }
  return {
    accessToken: token.access_token,
    expiresIn: token.expires_in,
    tokenType: 'Bearer',
    scope: typeof token.scope === 'string' ? token.scope : undefined,
    rotatedRefreshToken: typeof rotatedRefreshToken === 'string' ? rotatedRefreshToken : undefined,
  };
}
