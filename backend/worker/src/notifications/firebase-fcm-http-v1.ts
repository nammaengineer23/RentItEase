export interface FirebaseServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
  token_uri?: string;
}
export interface FcmSender {
  sendToDevice(token: string, title: string, body: string, data?: Record<string, string>): Promise<string>;
}
type Fetcher = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
interface CachedAccessToken { value: string; expiresAt: number; }
let cachedAccessToken: CachedAccessToken | null = null;

function base64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll('=', '').replaceAll('+', '-').replaceAll('/', '_');
}
function encodeJson(value: unknown): string {
  return base64Url(new TextEncoder().encode(JSON.stringify(value)));
}
function pemToDer(pem: string): Uint8Array {
  const body = pem.replaceAll('-----BEGIN PRIVATE KEY-----', '').replaceAll('-----END PRIVATE KEY-----', '').replaceAll(' ', '').replaceAll(String.fromCharCode(10), '').replaceAll(String.fromCharCode(13), '').replaceAll(String.fromCharCode(9), '');
  return Uint8Array.from(atob(body), character => character.charCodeAt(0));
}
function parseServiceAccount(value: string): FirebaseServiceAccount {
  let account: FirebaseServiceAccount;
  try { account = JSON.parse(value) as FirebaseServiceAccount; }
  catch { throw new Error('Firebase service account secret is not valid JSON'); }
  if (!account.project_id || !account.client_email || !account.private_key ||
      !account.private_key.includes('BEGIN PRIVATE KEY')) {
    throw new Error('Firebase service account secret is missing required fields');
  }
  return account;
}
function safeGoogleError(value: unknown): string {
  if (!value || typeof value !== 'object') return 'Google API request failed';
  const error = value as { error?: unknown; error_description?: unknown; message?: unknown };
  return String(error.error_description ?? error.message ?? error.error ?? 'Google API request failed').slice(0, 300);
}

export function createFirebaseFcmHttpV1Sender(options: {
  serviceAccountJson: string;
  fetcher?: Fetcher;
  now?: () => number;
  cryptoProvider?: Crypto;
}): FcmSender {
  const account = parseServiceAccount(options.serviceAccountJson);
  const fetcher = options.fetcher ?? fetch;
  const now = options.now ?? Date.now;
  const cryptoProvider = options.cryptoProvider ?? crypto;
  let signingKey: Promise<CryptoKey> | undefined;

  async function accessToken(): Promise<string> {
    const currentTime = now();
    if (cachedAccessToken && cachedAccessToken.expiresAt > currentTime + 60_000) return cachedAccessToken.value;
    signingKey ??= cryptoProvider.subtle.importKey(
      'pkcs8', pemToDer(account.private_key), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign'],
    );
    const issuedAt = Math.floor(currentTime / 1000);
    const header = encodeJson({ alg: 'RS256', typ: 'JWT' });
    const claims = encodeJson({
      iss: account.client_email,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: account.token_uri ?? 'https://oauth2.googleapis.com/token',
      iat: issuedAt,
      exp: issuedAt + 3600,
    });
    const unsigned = header + '.' + claims;
    const signature = await cryptoProvider.subtle.sign(
      'RSASSA-PKCS1-v1_5', await signingKey, new TextEncoder().encode(unsigned),
    );
    const assertion = unsigned + '.' + base64Url(new Uint8Array(signature));
    const tokenResponse = await fetcher(account.token_uri ?? 'https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion,
      }).toString(),
    });
    const tokenBody = await tokenResponse.json() as { access_token?: string; expires_in?: number; error?: unknown; error_description?: unknown };
    if (!tokenResponse.ok || !tokenBody.access_token) {
      throw new Error('FCM OAuth token exchange failed: ' + safeGoogleError(tokenBody));
    }
    cachedAccessToken = {
      value: tokenBody.access_token,
      expiresAt: currentTime + Math.max(60, Number(tokenBody.expires_in ?? 3600)) * 1000,
    };
    return cachedAccessToken.value;
  }

  return {
    async sendToDevice(token, title, body, data) {
      if (!token || !title || !body) throw new Error('FCM message requires token, title and body');
      const bearer = await accessToken();
      const response = await fetcher(
        'https://fcm.googleapis.com/v1/projects/' + encodeURIComponent(account.project_id) + '/messages:send',
        {
          method: 'POST',
          headers: { authorization: 'Bearer ' + bearer, 'content-type': 'application/json' },
          body: JSON.stringify({
            message: {
              token,
              notification: { title, body },
              ...(data && Object.keys(data).length ? {
                data: Object.fromEntries(Object.entries(data).map(([key, value]) => [key, String(value)])),
              } : {}),
            },
          }),
        },
      );
      const result = await response.json().catch(() => ({})) as {
        name?: string;
        error?: { status?: string; message?: string; details?: Array<{ errorCode?: string }> };
      };
      if (!response.ok || !result.name) {
        const detail = result.error;
        const code = detail?.details?.find(item => item.errorCode)?.errorCode ?? detail?.status;
        const error = new Error('FCM send failed: ' + String(detail?.message ?? detail?.status ?? 'Unknown FCM error').slice(0, 300)) as Error & { code?: string };
        if (code === 'UNREGISTERED') error.code = 'messaging/registration-token-not-registered';
        else if (code) error.code = 'messaging/' + code.toLowerCase();
        throw error;
      }
      return result.name;
    },
  };
}

/** Test helper only: isolate access-token cache between synthetic test cases. */
export function resetFirebaseFcmTokenCacheForTests(): void {
  cachedAccessToken = null;
}
