function encodeBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, '').replace(/\\+/g, '-').replace(/\\//g, '_');
}

function encodeJson(value: unknown): string {
  return encodeBase64Url(new TextEncoder().encode(JSON.stringify(value)));
}

/** Signs the HS256 JWT contract used by NestJS AuthService.generateTokens(). */
export async function signRentItEaseJwt(
  claims: { sub: string; email: string; iat: number; exp: number },
  secret: string,
): Promise<string> {
  if (typeof secret !== 'string' || secret.length < 32 || secret.length > 4096) {
    throw new Error('Application JWT signing secret is missing or invalid');
  }
  if (
    !claims.sub || claims.sub.length > 128 ||
    !claims.email || claims.email.length > 320 ||
    !Number.isSafeInteger(claims.iat) ||
    !Number.isSafeInteger(claims.exp) ||
    claims.exp <= claims.iat
  ) {
    throw new Error('Application JWT claims are invalid');
  }

  const header = encodeJson({ alg: 'HS256', typ: 'JWT' });
  const payload = encodeJson(claims);
  const signingInput = header + '.' + payload;
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode(signingInput),
  );
  return signingInput + '.' + encodeBase64Url(new Uint8Array(signature));
}

/** NestJS parity: 15-minute access JWT and seven-day refresh JWT. */
export async function createRentItEaseTokenPair(
  userId: string,
  email: string,
  accessSecret: string,
  refreshSecret: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): Promise<{ accessToken: string; refreshToken: string }> {
  if (!Number.isSafeInteger(nowSeconds) || nowSeconds < 0) {
    throw new Error('Application JWT clock is invalid');
  }
  const claims = { sub: userId, email, iat: nowSeconds };
  const [accessToken, refreshToken] = await Promise.all([
    signRentItEaseJwt({ ...claims, exp: nowSeconds + 15 * 60 }, accessSecret),
    signRentItEaseJwt({ ...claims, exp: nowSeconds + 7 * 24 * 60 * 60 }, refreshSecret),
  ]);
  return { accessToken, refreshToken };
}
