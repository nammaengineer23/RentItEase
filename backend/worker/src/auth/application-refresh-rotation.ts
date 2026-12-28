export interface PreparedRefreshTokenPair {
  accessToken: string;
  refreshToken: string;
  replacementHash: string;
  replacementExpiresAt: Date;
}

/**
 * Prepare replacement credentials privately, consume the previously matched
 * refresh session exactly once, and release only the token pair after a
 * confirmed one-row CAS success.
 *
 * The CAS callback receives the exact hash and expiry associated with the
 * prepared refresh token. A false CAS result or any thrown/ambiguous write
 * error never returns either token. Callers must not retry a thrown consume.
 */
export async function consumeThenReleaseRefreshTokenPair(
  prepare: () => Promise<PreparedRefreshTokenPair>,
  consume: (prepared: PreparedRefreshTokenPair) => Promise<boolean>,
): Promise<Pick<PreparedRefreshTokenPair, 'accessToken' | 'refreshToken'> | null> {
  const prepared = await prepare();
  if (
    !prepared ||
    typeof prepared.accessToken !== 'string' ||
    prepared.accessToken.length === 0 ||
    typeof prepared.refreshToken !== 'string' ||
    prepared.refreshToken.length === 0 ||
    typeof prepared.replacementHash !== 'string' ||
    !/^\$2[aby]\$10\$[./A-Za-z0-9]{53}$/.test(prepared.replacementHash) ||
    !(prepared.replacementExpiresAt instanceof Date) ||
    !Number.isFinite(prepared.replacementExpiresAt.getTime()) ||
    prepared.replacementExpiresAt.getTime() <= Date.now()
  ) {
    throw new Error('Prepared refresh-token rotation is invalid');
  }

  const consumed = await consume(prepared);
  if (consumed === false) return null;
  if (consumed !== true) throw new Error('Refresh-session consumption was not confirmed');

  return {
    accessToken: prepared.accessToken,
    refreshToken: prepared.refreshToken,
  };
}
