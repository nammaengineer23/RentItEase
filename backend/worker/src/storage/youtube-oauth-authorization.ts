const GOOGLE_AUTHORIZATION_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const YOUTUBE_SCOPES = [
  'https://www.googleapis.com/auth/youtube.upload',
  'https://www.googleapis.com/auth/youtube.readonly',
] as const;

function base64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, '').replace(/\\+/g, '-').replace(/\\//g, '_');
}

function validRedirectUri(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password &&
      !url.hash && url.href.length <= 2048;
  } catch {
    return false;
  }
}

/**
 * Creates a server-side OAuth authorization request with state and PKCE.
 * The caller must persist state + verifier in a short-lived, one-time server
 * session before redirecting the browser; never send the verifier to a client.
 */
export async function createYoutubeOAuthAuthorizationRequest(input: {
  clientId: string;
  redirectUri: string;
  randomBytes?: (length: number) => Uint8Array;
  digest?: (data: Uint8Array) => Promise<ArrayBuffer>;
}): Promise<{ authorizationUrl: string; state: string; codeVerifier: string }> {
  if (!input.clientId || input.clientId.length > 512 || /[\\r\\n]/.test(input.clientId) ||
      !validRedirectUri(input.redirectUri)) {
    throw new Error('Valid YouTube OAuth client and HTTPS redirect configuration are required.');
  }
  const randomBytes = input.randomBytes ?? ((length: number) => crypto.getRandomValues(new Uint8Array(length)));
  const stateBytes = randomBytes(32);
  const verifierBytes = randomBytes(32);
  if (!(stateBytes instanceof Uint8Array) || stateBytes.length !== 32 ||
      !(verifierBytes instanceof Uint8Array) || verifierBytes.length !== 32) {
    throw new Error('Secure OAuth randomness is unavailable.');
  }
  const state = base64Url(stateBytes);
  const codeVerifier = base64Url(verifierBytes);
  const digest = input.digest ?? ((data: Uint8Array) => crypto.subtle.digest('SHA-256', data));
  const challenge = base64Url(new Uint8Array(await digest(new TextEncoder().encode(codeVerifier))));
  if (challenge.length !== 43) throw new Error('OAuth PKCE challenge generation failed.');

  const url = new URL(GOOGLE_AUTHORIZATION_ENDPOINT);
  url.search = new URLSearchParams({
    client_id: input.clientId,
    redirect_uri: input.redirectUri,
    response_type: 'code',
    scope: YOUTUBE_SCOPES.join(' '),
    access_type: 'offline',
    include_granted_scopes: 'true',
    prompt: 'consent',
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
  }).toString();
  return { authorizationUrl: url.toString(), state, codeVerifier };
}
