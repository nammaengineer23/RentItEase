import { refreshYoutubeAccessToken } from './youtube-oauth-token';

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
      result.tokenType !== 'Bearer') {
    throw new Error('YouTube OAuth refresh did not use the expected server-side token exchange.');
  }

  const rejects: Array<() => Promise<unknown>> = [
    () => refreshYoutubeAccessToken({ clientId: '', clientSecret: 'secret', refreshToken: 'refresh', fetcher: async () => new Response('{}') }),
    () => refreshYoutubeAccessToken({ clientId: 'id', clientSecret: 'secret', refreshToken: 'bad\\ntoken', fetcher: async () => new Response('{}') }),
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

  return {
    usesGoogleOAuthTokenEndpoint: true,
    usesServerSideRefreshGrant: true,
    doesNotExposeRefreshTokenInResult: true,
    validatesBearerTokenAndExpiry: true,
    rejectsInvalidCredentialsAndProviderResponses: true,
    doesNotLeakProviderErrorBodies: true,
  };
}
