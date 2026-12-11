export type YoutubeOAuthRemoteRevocationResult = 'confirmed' | 'rejected';

/**
 * Calls Google's OAuth token revocation endpoint with a server-held refresh
 * token. Provider response bodies are deliberately never read or surfaced.
 */
export async function revokeYoutubeOAuthRefreshToken(input: {
  refreshToken: string;
  fetcher?: typeof fetch;
}): Promise<YoutubeOAuthRemoteRevocationResult> {
  if (typeof input.refreshToken !== 'string' || !input.refreshToken ||
      input.refreshToken.length > 16_384 || /[\r\n]/.test(input.refreshToken)) {
    throw new Error('A valid YouTube refresh token is required for revocation.');
  }
  const fetcher = input.fetcher ?? fetch;
  const body = new URLSearchParams({ token: input.refreshToken });
  let response: Response;
  try {
    response = await fetcher('https://oauth2.googleapis.com/revoke', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
  } catch {
    throw new Error('Google OAuth revocation request failed.');
  }
  // Google documents HTTP 200 for a successful revocation. Do not expose
  // provider response bodies, which may contain implementation details.
  return response.status === 200 ? 'confirmed' : 'rejected';
}
