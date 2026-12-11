import { createYoutubeOAuthAuthorizationRequest } from './youtube-oauth-authorization';

export async function runYoutubeOAuthAuthorizationSyntheticTests(): Promise<Record<string, boolean>> {
  let counter = 0;
  const request = await createYoutubeOAuthAuthorizationRequest({
    clientId: 'synthetic-client-id.apps.googleusercontent.com',
    redirectUri: 'https://staging.example.invalid/oauth/youtube/callback',
    randomBytes: (length) => {
      counter++;
      return Uint8Array.from({ length }, (_, index) => (index + counter) % 256);
    },
  });
  const url = new URL(request.authorizationUrl);
  const params = url.searchParams;
  const expectedChallenge = btoa(String.fromCharCode(...new Uint8Array(
    await crypto.subtle.digest('SHA-256', new TextEncoder().encode(request.codeVerifier)),
  ))).replace(/=/g, '').replace(/\\+/g, '-').replace(/\\//g, '_');
  const checks: Record<string, boolean> = {
    usesGoogleAuthorizationEndpoint: url.origin === 'https://accounts.google.com' && url.pathname === '/o/oauth2/v2/auth',
    requestsOnlyRequiredYoutubeScopes: params.get('scope') === [
      'https://www.googleapis.com/auth/youtube.upload',
      'https://www.googleapis.com/auth/youtube.readonly',
    ].join(' '),
    requestsOfflineConsent: params.get('access_type') === 'offline' && params.get('prompt') === 'consent',
    bindsStateAndPkceS256: params.get('state') === request.state &&
      params.get('code_challenge_method') === 'S256' &&
      params.get('code_challenge') === expectedChallenge,
    keepsVerifierServerSide: request.codeVerifier.length === 43 &&
      !request.authorizationUrl.includes(request.codeVerifier),
    generatesIndependentStateAndVerifier: request.state.length === 43 && request.state !== request.codeVerifier,
  };
  let rejectedHttpRedirect = false;
  try {
    await createYoutubeOAuthAuthorizationRequest({
      clientId: 'synthetic-client',
      redirectUri: 'http://staging.example.invalid/callback',
      randomBytes: (length) => new Uint8Array(length),
    });
  } catch {
    rejectedHttpRedirect = true;
  }
  checks.rejectsInsecureRedirectUri = rejectedHttpRedirect;
  let rejectedBadRandomness = false;
  try {
    await createYoutubeOAuthAuthorizationRequest({
      clientId: 'synthetic-client',
      redirectUri: 'https://staging.example.invalid/callback',
      randomBytes: () => new Uint8Array(8),
    });
  } catch {
    rejectedBadRandomness = true;
  }
  checks.rejectsInsufficientRandomness = rejectedBadRandomness;
  if (Object.values(checks).some((value) => value !== true)) {
    throw new Error(`YouTube OAuth authorization checks failed: ${Object.entries(checks).filter(([, value]) => !value).map(([key]) => key).join(', ')}`);
  }
  return checks;
}
