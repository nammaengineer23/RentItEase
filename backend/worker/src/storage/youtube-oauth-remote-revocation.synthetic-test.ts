import { revokeYoutubeOAuthRefreshToken } from './youtube-oauth-remote-revocation';

export async function runYoutubeOAuthRemoteRevocationSyntheticTests(): Promise<Record<string, boolean>> {
  let requestedUrl = '';
  let requestedBody = '';
  let requestedContentType = '';
  const confirmed = await revokeYoutubeOAuthRefreshToken({
    refreshToken: 'synthetic-refresh-token',
    fetcher: async (input, init) => {
      requestedUrl = String(input);
      requestedBody = String(init?.body ?? '');
      requestedContentType = new Headers(init?.headers).get('content-type') ?? '';
      return new Response('', { status: 200 });
    },
  });
  if (requestedUrl !== 'https://oauth2.googleapis.com/revoke' ||
      !requestedBody.includes('token=synthetic-refresh-token') ||
      requestedContentType !== 'application/x-www-form-urlencoded' ||
      confirmed !== 'confirmed') {
    throw new Error('Google OAuth remote revocation request did not match the expected contract.');
  }

  const rejected = await revokeYoutubeOAuthRefreshToken({
    refreshToken: 'synthetic-refresh-token',
    fetcher: async () => new Response('provider private detail must not escape', { status: 400 }),
  });
  let networkRejected = false;
  try {
    await revokeYoutubeOAuthRefreshToken({
      refreshToken: 'synthetic-refresh-token',
      fetcher: async () => { throw new Error('network secret detail'); },
    });
  } catch (error) {
    networkRejected = error instanceof Error &&
      error.message === 'Google OAuth revocation request failed.' &&
      !error.message.includes('network secret detail');
  }
  let invalidRejected = false;
  try {
    await revokeYoutubeOAuthRefreshToken({
      refreshToken: 'bad\ntoken',
      fetcher: async () => new Response('', { status: 200 }),
    });
  } catch { invalidRejected = true; }

  const checks = {
    usesGoogleRevocationEndpoint: requestedUrl === 'https://oauth2.googleapis.com/revoke',
    sendsRefreshTokenAsFormData: requestedBody.includes('token=synthetic-refresh-token') &&
      requestedContentType === 'application/x-www-form-urlencoded',
    confirmsHttp200: confirmed === 'confirmed',
    rejectsNon200WithoutReadingProviderBody: rejected === 'rejected',
    sanitizesNetworkErrors: networkRejected,
    rejectsMalformedTokensBeforeNetwork: invalidRejected,
  };
  if (Object.values(checks).some((value) => value !== true)) {
    throw new Error('YouTube OAuth remote revocation checks failed.');
  }
  return checks;
}
