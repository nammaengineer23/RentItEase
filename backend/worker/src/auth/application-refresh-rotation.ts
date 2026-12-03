export interface PreparedRefreshTokenPair {
  accessToken: string;
  refreshToken: string;
}

/**
 * Prepare replacement credentials privately, consume the previously matched
 * refresh session exactly once, and release only the token pair after a
 * confirmed one-row CAS success.
 *
 * A false CAS result or any thrown/ambiguous write error never returns either
 * token. Callers must not retry a thrown consume operation automatically.
 */
export async function consumeThenReleaseRefreshTokenPair(
  prepare: () => Promise<PreparedRefreshTokenPair>,
  consume: () => Promise<boolean>,
): Promise<PreparedRefreshTokenPair | null> {
  const prepared = await prepare();
  if (
    !prepared ||
    typeof prepared.accessToken !== 'string' ||
    prepared.accessToken.length === 0 ||
    typeof prepared.refreshToken !== 'string' ||
    prepared.refreshToken.length === 0
  ) {
    throw new Error('Prepared refresh-token pair is invalid');
  }

  const consumed = await consume();
  if (consumed === false) return null;
  if (consumed !== true) throw new Error('Refresh-session consumption was not confirmed');

  return {
    accessToken: prepared.accessToken,
    refreshToken: prepared.refreshToken,
  };
}
