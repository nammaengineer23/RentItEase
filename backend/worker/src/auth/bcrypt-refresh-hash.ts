import bcrypt from 'bcryptjs';

/**
 * PostgreSQL stores refresh JWTs with bcrypt cost 10. bcryptjs uses the
 * standard bcrypt encoding and is Worker-compatible (no native Node addon).
 * Keep this isolated from password hashing until full auth-port review.
 */
export async function compareStoredRefreshToken(
  presentedToken: string,
  storedHash: string,
): Promise<boolean> {
  if (
    typeof presentedToken !== 'string' ||
    presentedToken.length < 1 ||
    presentedToken.length > 8192 ||
    typeof storedHash !== 'string' ||
    !/^\$2[aby]\$10\$[./A-Za-z0-9]{53}$/.test(storedHash)
  ) {
    return false;
  }

  try {
    return await bcrypt.compare(presentedToken, storedHash);
  } catch {
    return false;
  }
}

/** Creates the same bcrypt cost/format used by NestJS saveRefreshToken(). */
export async function hashRefreshTokenForStorage(
  token: string,
): Promise<string> {
  if (typeof token !== 'string' || token.length < 1 || token.length > 8192) {
    throw new Error('Refresh token is missing or too large');
  }
  return bcrypt.hash(token, 10);
}
