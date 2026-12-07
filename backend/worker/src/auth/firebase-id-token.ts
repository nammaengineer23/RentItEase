export interface FirebaseIdentity {
  uid: string;
  email?: string;
  emailVerified?: boolean;
  phoneNumber?: string;
  signInProvider?: string;
  displayName?: string;
  picture?: string;
  issuedAt: number;
  authTime: number;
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

interface FirebaseJwksCacheEntry {
  keys: FirebaseJwk[];
  expiresAt: number;
}

interface FirebaseJwksCache {
  entry?: FirebaseJwksCacheEntry;
  inFlight?: Promise<FirebaseJwk[]>;
}

const FIREBASE_JWKS_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const DEFAULT_JWKS_TTL_MS = 60 * 60 * 1000;
const MAX_JWKS_TTL_MS = 6 * 60 * 60 * 1000;
const MAX_JWKS_RESPONSE_BYTES = 64 * 1024;
const jwksCaches = new WeakMap<typeof fetch, FirebaseJwksCache>();

function cacheFor(fetcher: typeof fetch): FirebaseJwksCache {
  let cache = jwksCaches.get(fetcher);
  if (!cache) {
    cache = {};
    jwksCaches.set(fetcher, cache);
  }
  return cache;
}

function jwksTtlMilliseconds(response: Response): number {
  const cacheControl = response.headers.get('cache-control') ?? '';
  const maxAge = /(?:^|,)\s*max-age=(\d+)\s*(?:,|$)/i.exec(cacheControl);
  if (!maxAge) return DEFAULT_JWKS_TTL_MS;
  return Math.min(Number(maxAge[1]) * 1000, MAX_JWKS_TTL_MS);
}

function validateJwks(value: unknown): FirebaseJwk[] {
  if (!isRecord(value) || !Array.isArray(value.keys) || value.keys.length < 1 || value.keys.length > 20) {
    throw new Error('Firebase signing-key response is malformed');
  }
  const keys: FirebaseJwk[] = [];
  const seenKids = new Set<string>();
  for (const candidate of value.keys) {
    if (
      !isRecord(candidate) ||
      candidate.kty !== 'RSA' ||
      candidate.alg !== 'RS256' ||
      candidate.use !== 'sig' ||
      typeof candidate.kid !== 'string' ||
      candidate.kid.length < 1 ||
      candidate.kid.length > 256 ||
      typeof candidate.n !== 'string' ||
      typeof candidate.e !== 'string' ||
      seenKids.has(candidate.kid)
    ) {
      throw new Error('Firebase signing-key entry is malformed');
    }
    seenKids.add(candidate.kid);
    keys.push(candidate as FirebaseJwk);
  }
  return keys;
}

async function getFirebaseJwks(
  fetcher: typeof fetch,
  forceRefresh = false,
): Promise<FirebaseJwk[]> {
  const cache = cacheFor(fetcher);
  const now = Date.now();
  if (!forceRefresh && cache.entry && cache.entry.expiresAt > now) {
    return cache.entry.keys;
  }
  if (cache.inFlight) return cache.inFlight;

  const request = (async () => {
    const response = await fetcher(FIREBASE_JWKS_URL, {
      method: 'GET',
      headers: { accept: 'application/json' },
    });
    if (!response.ok) throw new Error('Firebase signing keys are unavailable');
    const contentLength = Number(response.headers.get('content-length') ?? 0);
    if (contentLength > MAX_JWKS_RESPONSE_BYTES) {
      throw new Error('Firebase signing-key response is too large');
    }
    const keys = validateJwks(await response.json() as unknown);
    cache.entry = {
      keys,
      expiresAt: Date.now() + jwksTtlMilliseconds(response),
    };
    return keys;
  })();
  cache.inFlight = request;
  try {
    return await request;
  } catch (error) {
    cache.entry = undefined;
    throw error;
  } finally {
    if (cache.inFlight === request) cache.inFlight = undefined;
  }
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

  let signingKeys = await getFirebaseJwks(fetcher);
  let jwk = signingKeys.find((key) => key.kid === header.kid);
  if (!jwk) {
    // Google may rotate keys before the cached set expires. Refresh once, then
    // fail closed if the presented key ID is still unknown.
    signingKeys = await getFirebaseJwks(fetcher, true);
    jwk = signingKeys.find((key) => key.kid === header.kid);
  }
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
    (claims.email_verified !== undefined && typeof claims.email_verified !== 'boolean') ||
    (claims.phone_number !== undefined && (typeof claims.phone_number !== 'string' || claims.phone_number.length > 32)) ||
    (claims.name !== undefined && (typeof claims.name !== 'string' || claims.name.length > 256)) ||
    (claims.picture !== undefined && (typeof claims.picture !== 'string' || claims.picture.length > 2048)) ||
    (claims.firebase !== undefined && (!isRecord(claims.firebase) || (claims.firebase.sign_in_provider !== undefined && typeof claims.firebase.sign_in_provider !== 'string')))
  ) {
    throw new Error('Firebase ID token optional claims are invalid');
  }

  return {
    uid: claims.sub,
    ...(typeof claims.email === 'string' ? { email: claims.email } : {}),
    ...(typeof claims.email_verified === 'boolean'
      ? { emailVerified: claims.email_verified }
      : {}),
    ...(typeof claims.phone_number === 'string' ? { phoneNumber: claims.phone_number } : {}),
    ...(isRecord(claims.firebase) && typeof claims.firebase.sign_in_provider === 'string' ? { signInProvider: claims.firebase.sign_in_provider } : {}),
    ...(typeof claims.name === 'string' ? { displayName: claims.name } : {}),
    ...(typeof claims.picture === 'string' ? { picture: claims.picture } : {}),
    issuedAt: claims.iat,
    authTime: claims.auth_time,
    expiresAt: claims.exp,
  };
}
