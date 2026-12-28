import type { Context } from 'hono';
import { ApiError } from '../http/api-error';
import { parseValidatedJson, type JsonValidator } from '../http/json-validation';
import { consumeThenReleaseRefreshTokenPair } from './application-refresh-rotation';
import type { MatchedCanonicalRefreshSession } from './application-refresh-session';

interface RefreshInput { refreshToken: string; }
export type VerifyRefresh = (token: string) => Promise<{ userId: string }>;
export type FindRefreshSession = (
  identity: { userId: string },
  presentedToken: string,
  now: Date,
) => Promise<MatchedCanonicalRefreshSession | null>;
export type PrepareRefreshPair = (userId: string, email: string) => Promise<{
  accessToken: string;
  refreshToken: string;
  replacementHash: string;
  replacementExpiresAt: Date;
}>;
export type ConsumeRefreshSession = (
  matched: MatchedCanonicalRefreshSession,
  replacementHash: string,
  replacementExpiresAt: Date,
  now: Date,
) => Promise<boolean>;

const validateRefreshInput: JsonValidator<RefreshInput> = (value) => {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return { success: false, issues: [{ path: '', message: 'Expected an object' }] };
  }
  const input = value as Record<string, unknown>;
  const issues: Array<{ path: string; message: string }> = [];
  for (const key of Object.keys(input)) {
    if (key !== 'refreshToken') issues.push({ path: key, message: 'Unknown field' });
  }
  if (typeof input.refreshToken !== 'string' ||
      input.refreshToken.length < 80 || input.refreshToken.length > 8192) {
    issues.push({ path: 'refreshToken', message: 'Must be a valid refresh token string' });
  }
  return issues.length
    ? { success: false, issues }
    : { success: true, data: { refreshToken: input.refreshToken as string } };
};

/**
 * Rotates only a bcrypt-matched, unexpired session for the canonical active
 * user. The replacement pair is withheld until the D1 compare-and-swap wins.
 */
export function createAuthRefreshHandler(
  verifyRefresh: VerifyRefresh,
  findSession: FindRefreshSession,
  preparePair: PrepareRefreshPair,
  consumeSession: ConsumeRefreshSession,
  clock: () => Date = () => new Date(),
) {
  return async (context: Context) => {
    const input = await parseValidatedJson(context.req.raw, validateRefreshInput);
    let identity: { userId: string };
    try {
      identity = await verifyRefresh(input.refreshToken);
    } catch {
      throw new ApiError('unauthorized', 'Invalid refresh token.');
    }

    const now = clock();
    const matched = await findSession(identity, input.refreshToken, now);
    if (!matched) throw new ApiError('unauthorized', 'Invalid refresh token.');

    const tokens = await consumeThenReleaseRefreshTokenPair(
      () => preparePair(matched.user.id, matched.user.email),
      (prepared) => consumeSession(
        matched,
        prepared.replacementHash,
        prepared.replacementExpiresAt,
        now,
      ),
    );
    if (!tokens) throw new ApiError('unauthorized', 'Invalid refresh token.');

    return context.json({
      success: true,
      message: 'Token refreshed successfully.',
      ...tokens,
    });
  };
}
