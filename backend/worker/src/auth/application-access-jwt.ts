export interface RentItEaseAccessIdentity {
  userId: string;
  email: string;
  issuedAt: number;
  expiresAt: number;
}

export interface RentItEaseAccessTokenOptions {
  secret: string;
  nowSeconds?: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function decodeBase64Url(value: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) {
    throw new Error('Malformed application access token encoding');
  }
  const base64 = value.replaceAll('-', '+').replaceAll('_', '/')
    .padEnd(Math.ceil(value.length / 4) * 4, '=');
  const binary = atob(base64);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function decodeJsonSegment(value: string): unknown {
  return JSON.parse(new TextDecoder().decode(decodeBase64Url(value))) as unknown;
}

/**
 * Verifies the HS256 access JWT issued by NestJS AuthService.generateTokens().
 * The verifier intentionally does not accept Firebase ID tokens or refresh tokens.
 */
export async function verifyRentItEaseAccessToken(
  token: string,
  options: RentItEaseAccessTokenOptions,
): Promise<RentItEaseAccessIdentity> {
  const { secret } = options;
  const now = options.nowSeconds ?? Math.floor(Date.now() / 1000);

  if (typeof secret !== 'string' || secret.length < 32 || secret.length > 4096) {
    throw new Error('Application access-token secret is missing or invalid');
  }
  if (!Number.isSafeInteger(now) || now < 0) {
    throw new Error('Application access-token clock is invalid');
  }
  if (typeof token !== 'string' || token.length < 80 || token.length > 8192) {
    throw new Error('Application access token is missing or has an invalid size');
  }

  const segments = token.split('.');
  if (segments.length !== 3) throw new Error('Malformed application access token');

  const headerValue = decodeJsonSegment(segments[0]);
  const claimsValue = decodeJsonSegment(segments[1]);
  if (!isRecord(headerValue) || !isRecord(claimsValue)) {
    throw new Error('Application access token header or claims are malformed');
  }

  const header = headerValue;
  const claims = claimsValue;
  if (
    header.alg !== 'HS256' ||
    (header.typ !== undefined && header.typ !== 'JWT') ||
    header.crit !== undefined ||
    header.b64 !== undefined
  ) {
    throw new Error('Unsupported application access-token header');
  }

  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['verify'],
  );
  const signatureValid = await crypto.subtle.verify(
    'HMAC',
    key,
    decodeBase64Url(segments[2]),
    new TextEncoder().encode(segments[0] + '.' + segments[1]),
  );
  if (!signatureValid) throw new Error('Invalid application access-token signature');

  if (
    typeof claims.sub !== 'string' ||
    claims.sub.length < 1 ||
    claims.sub.length > 128 ||
    typeof claims.email !== 'string' ||
    claims.email.length < 3 ||
    claims.email.length > 320 ||
    typeof claims.iat !== 'number' ||
    !Number.isSafeInteger(claims.iat) ||
    typeof claims.exp !== 'number' ||
    !Number.isSafeInteger(claims.exp) ||
    claims.exp <= claims.iat ||
    claims.iat > now + 60 ||
    claims.exp <= now ||
    (claims.nbf !== undefined &&
      (typeof claims.nbf !== 'number' ||
        !Number.isSafeInteger(claims.nbf) ||
        claims.nbf > now))
  ) {
    throw new Error('Application access-token claims are invalid or expired');
  }

  return {
    userId: claims.sub,
    email: claims.email,
    issuedAt: claims.iat,
    expiresAt: claims.exp,
  };
}
