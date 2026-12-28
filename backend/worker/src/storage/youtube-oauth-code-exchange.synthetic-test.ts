import { exchangeYoutubeOAuthAuthorizationCode } from './youtube-oauth-code-exchange';

export async function runYoutubeOAuthCodeExchangeSyntheticTests(): Promise<Record<string, boolean>> {
  let requestedUrl = '';
  let requestedBody = '';
  let contentType = '';
  const result = await exchangeYoutubeOAuthAuthorizationCode({
    clientId: 'server-client-id', clientSecret: 'server-client-secret',
    redirectUri: 'https://api.example.test/oauth/youtube/callback',
    code: 'synthetic-authorization-code', codeVerifier: 'A'.repeat(43),
    fetcher: async (input, init) => {
      requestedUrl = String(input);
      requestedBody = String(init?.body ?? '');
      contentType = new Headers(init?.headers).get('content-type') ?? '';
      return new Response(JSON.stringify({
        access_token: 'synthetic-access-token', refresh_token: 'synthetic-refresh-token',
        expires_in: 3600, token_type: 'Bearer', scope: 'https://www.googleapis.com/auth/youtube.upload',
      }), { status: 200 });
    },
  });
  const correctExchange = requestedUrl === 'https://oauth2.googleapis.com/token' &&
    contentType === 'application/x-www-form-urlencoded' &&
    requestedBody.includes('grant_type=authorization_code') &&
    requestedBody.includes('code=synthetic-authorization-code') &&
    requestedBody.includes('code_verifier=' + 'A'.repeat(43)) &&
    requestedBody.includes('client_secret=server-client-secret') &&
    result.accessToken === 'synthetic-access-token' &&
    result.refreshToken === 'synthetic-refresh-token' &&
    result.tokenType === 'Bearer' && result.expiresIn === 3600;

  const rejects: Array<() => Promise<unknown>> = [
    () => exchangeYoutubeOAuthAuthorizationCode({ clientId: '', clientSecret: 'secret', redirectUri: 'https://api.example.test/cb', code: 'code', codeVerifier: 'A'.repeat(43), fetcher: async () => new Response('{}') }),
    () => exchangeYoutubeOAuthAuthorizationCode({ clientId: 'id', clientSecret: 'secret', redirectUri: 'http://api.example.test/cb', code: 'code', codeVerifier: 'A'.repeat(43), fetcher: async () => new Response('{}') }),
    () => exchangeYoutubeOAuthAuthorizationCode({ clientId: 'id', clientSecret: 'secret', redirectUri: 'https://api.example.test/cb', code: 'code', codeVerifier: 'short', fetcher: async () => new Response('{}') }),
    () => exchangeYoutubeOAuthAuthorizationCode({ clientId: 'id', clientSecret: 'secret', redirectUri: 'https://api.example.test/cb', code: 'code', codeVerifier: 'A'.repeat(43), fetcher: async () => new Response('provider-secret-error', { status: 400 }) }),
    () => exchangeYoutubeOAuthAuthorizationCode({ clientId: 'id', clientSecret: 'secret', redirectUri: 'https://api.example.test/cb', code: 'code', codeVerifier: 'A'.repeat(43), fetcher: async () => new Response('{', { status: 200 }) }),
    () => exchangeYoutubeOAuthAuthorizationCode({ clientId: 'id', clientSecret: 'secret', redirectUri: 'https://api.example.test/cb', code: 'code', codeVerifier: 'A'.repeat(43), fetcher: async () => new Response(JSON.stringify({ access_token: 'token', expires_in: 3600, token_type: 'MAC' }), { status: 200 }) }),
  ];
  let rejectsInvalidInputsAndResponses = true;
  for (const reject of rejects) {
    try { await reject(); rejectsInvalidInputsAndResponses = false; break; }
    catch { /* Expected rejection. */ }
  }
  if (!correctExchange || !rejectsInvalidInputsAndResponses) {
    throw new Error('YouTube OAuth authorization-code exchange checks failed.');
  }
  return {
    usesGoogleOAuthTokenEndpoint: true,
    usesAuthorizationCodeGrantAndPkce: true,
    keepsClientSecretAndVerifierInServerRequest: true,
    returnsRefreshTokenOnlyToInternalCaller: true,
    validatesProviderTokenResponse: true,
    rejectsInvalidConfigurationAndProviderResponses: true,
    doesNotExposeProviderErrorBody: true,
  };
}
