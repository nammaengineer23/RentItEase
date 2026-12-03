export interface FirebaseIdentity {
  uid: string;
  email?: string;
  emailVerified?: boolean;
  issuedAt: number;
  expiresAt: number;
}

export interface FirebaseTokenVerifierOptions {
  projectId: string;
  fetcher?: typeof fetch;
  nowSeconds?: number;
}

interface FirebaseJwk extends JsonWebKey {
  kid?: string;
  alg?: string;
  use?: string;
}

function decodeBase64Url(value: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) {
    throw new Error('Malformed Firebase ID token encoding');
  }
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/')
    .padEnd(Math.ceil(value.length / 4) * 4, '=');
  const binary = atob(base64);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function decodeJsonSegment<T>(value: string): T {
  const bytes = decodeBase64Url(value);
  return JSON.parse(new TextDecoder().decode(bytes)) as T;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Verifies Firebase Authentication ID tokens using Google's published Secure Token JWKS.
 * No user-supplied key URL, algorithm negotiation, or unsigned-token fallback is allowed.
 */
export async function verifyFirebaseIdToken(
  token: string,
  options: FirebaseTokenVerifierOptions,
): Promise<FirebaseIdentity> {
  const projectId = options.projectId;
  const fetcher = options.fetcher ?? fetch;
  const now = options.nowSeconds ?? Math.floor(Date.now() / 1000);

  if (!Number.isInteger(now) || now < 0) {
    throw new Error('Firebase token verification clock is invalid');
  }
  if (!/^[a-z0-9][a-z0-9-]{3,62}$/.test(projectId)) {
    throw new Error('Firebase project ID is missing or invalid');
  }
  if (typeof token !== 'string' || token.length < 100 || token.length > 16384) {
    throw new Error('Firebase ID token is missing or has an invalid size');
  }

  const segments = token.split('.');
  if (segments.length !== 3) throw new Error('Malformed Firebase ID token');

  const headerValue = decodeJsonSegment<unknown>(segments[0]);
  const claimsValue = decodeJsonSegment<unknown>(segments[1]);
  if (!isRecord(headerValue) || !isRecord(claimsValue)) {
    throw new Error('Firebase ID token header or claims are malformed');
  }
  const header = headerValue;
  const claims = claimsValue;
  if (
    header.alg !== 'RS256' ||
    typeof header.kid !== 'string' ||
    !header.kid ||
    (header.typ !== undefined && header.typ !== 'JWT')
  ) {
    throw new Error('Unsupported Firebase ID token header');
  }

  const jwksResponse = await fetcher(
    'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com',
    { method: 'GET', headers: { accept: 'application/json' } },
  );
  if (!jwksResponse.ok) throw new Error('Firebase signing keys are unavailable');
  const jwks = await jwksResponse.json() as { keys?: FirebaseJwk[] };
  const jwk = jwks.keys?.find((key) =>
    key.kid === header.kid &&
    key.kty === 'RSA' &&
    key.alg === 'RS256' &&
    (key.use === undefined || key.use === 'sig')
  );
  if (!jwk) throw new Error('Unknown Firebase ID token signing key');

  const publicKey = await crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify'],
  );
  const validSignature = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    publicKey,
    decodeBase64Url(segments[2]),
    new TextEncoder().encode(segments[0] + '.' + segments[1]),
  );
  if (!validSignature) throw new Error('Invalid Firebase ID token signature');

  const issuer = 'https://securetoken.google.com/' + projectId;
  if (
    claims.iss !== issuer ||
    claims.aud !== projectId ||
    typeof claims.sub !== 'string' ||
    claims.sub.length < 1 ||
    claims.sub.length > 128 ||
    typeof claims.exp !== 'number' ||
    !Number.isInteger(claims.exp) ||
    typeof claims.iat !== 'number' ||
    !Number.isInteger(claims.iat) ||
    typeof claims.auth_time !== 'number' ||
    !Number.isInteger(claims.auth_time)
  ) {
    throw new Error('Firebase ID token claims are invalid');
  }
  if (
    claims.exp <= now ||
    claims.exp <= claims.iat ||
    claims.exp - claims.iat > 3660 ||
    claims.iat > now + 60 ||
    claims.auth_time > now + 60 ||
    claims.auth_time > claims.iat + 60 ||
    claims.iat < claims.auth_time - 60
  ) {
    throw new Error('Firebase ID token is expired or has invalid time claims');
  }
  if (
    (claims.email !== undefined && typeof claims.email !== 'string') ||
    (claims.email_verified !== undefined && typeof claims.email_verified !== 'boolean')
  ) {
    throw new Error('Firebase ID token optional claims are invalid');
  }

  return {
    uid: claims.sub,
    ...(typeof claims.email === 'string' ? { email: claims.email } : {}),
    ...(typeof claims.email_verified === 'boolean'
      ? { emailVerified: claims.email_verified }
      : {}),
    issuedAt: claims.iat,
    expiresAt: claims.exp,
  };
}
