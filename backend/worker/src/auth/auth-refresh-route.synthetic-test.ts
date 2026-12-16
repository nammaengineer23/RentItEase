import { Hono } from 'hono';
import { apiErrorHandler } from '../http/api-error';
import { createAuthRefreshHandler } from './auth-refresh-route';
import type { MatchedCanonicalRefreshSession } from './application-refresh-session';

export async function runAuthRefreshRouteSyntheticTests(): Promise<Record<string, boolean>> {
  // The rotation helper validates expiry against the real clock, so keep this fixture current.
  const now = new Date();
  const matched: MatchedCanonicalRefreshSession = {
    user: {
      id: 'synthetic-refresh-user',
      fullName: 'Refresh Route Fixture',
      email: 'canonical@example.invalid',
      phone: null,
      photoUrl: null,
      role: 'OWNER',
    },
    session: {
      id: 'synthetic-refresh-session',
      expiresAt: new Date(now.getTime() + 60_000),
      hashedToken: '$2b$10$' + 'a'.repeat(53),
    },
  };
  const validToken = 'synthetic-refresh-token-value-'.padEnd(96, 'x');
  let verifyCalls = 0;
  let lookupCalls = 0;
  let consumeCalls = 0;
  let preparedFor = '';
  let consumedHash = '';
  const app = new Hono();
  app.onError(apiErrorHandler);
  app.post('/auth/refresh', createAuthRefreshHandler(
    async (token) => {
      verifyCalls += 1;
      if (token !== validToken) throw new Error('invalid token');
      return { userId: matched.user.id };
    },
    async (identity, token, at) => {
      lookupCalls += 1;
      if (identity.userId !== matched.user.id || token !== validToken ||
          at.getTime() !== now.getTime()) return null;
      return matched;
    },
    async (userId, email) => {
      preparedFor = userId + ':' + email;
      return {
        accessToken: 'synthetic-new-access-token',
        refreshToken: 'synthetic-new-refresh-token',
        replacementHash: '$2b$10$' + 'b'.repeat(53),
        replacementExpiresAt: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000),
      };
    },
    async (_session, replacementHash, expiry, at) => {
      consumeCalls += 1;
      consumedHash = replacementHash;
      return expiry.getTime() > at.getTime();
    },
    () => now,
  ));

  const request = (body: unknown) => app.request('/auth/refresh', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const success = await request({ refreshToken: validToken });
  const successBody = await success.json() as Record<string, unknown>;
  const invalid = await request({ refreshToken: 'invalid-token'.padEnd(96, 'x') });
  const malformed = await request({ refreshToken: validToken, userId: 'attacker' });
  const short = await request({ refreshToken: 'short' });

  let losingRaceConsumeCalls = 0;
  const losingApp = new Hono();
  losingApp.onError(apiErrorHandler);
  losingApp.post('/auth/refresh', createAuthRefreshHandler(
    async () => ({ userId: matched.user.id }),
    async () => matched,
    async () => ({
      accessToken: 'must-not-be-released',
      refreshToken: 'must-not-be-released',
      replacementHash: '$2b$10$' + 'c'.repeat(53),
      replacementExpiresAt: new Date(Date.now() + 60_000),
    }),
    async () => {
      losingRaceConsumeCalls += 1;
      return false;
    },
    () => now,
  ));
  const loser = await losingApp.request('/auth/refresh', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ refreshToken: validToken }),
  });
  const loserBody = await loser.json() as Record<string, unknown>;

  let databaseErrorPropagated = false;
  const errorApp = new Hono();
  errorApp.onError(apiErrorHandler);
  errorApp.post('/auth/refresh', createAuthRefreshHandler(
    async () => ({ userId: matched.user.id }),
    async () => { throw new Error('synthetic D1 lookup unavailable'); },
    async () => { throw new Error('must not prepare'); },
    async () => false,
    () => now,
  ));
  const dbFailure = await errorApp.request('/auth/refresh', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ refreshToken: validToken }),
  });
  databaseErrorPropagated = dbFailure.status === 500;

  return {
    successfulRefreshReturnsTokenPair: success.status === 200 &&
      successBody.success === true &&
      successBody.accessToken === 'synthetic-new-access-token' &&
      successBody.refreshToken === 'synthetic-new-refresh-token',
    replacementPreparedForCanonicalDatabaseIdentity: preparedFor ===
      matched.user.id + ':' + matched.user.email,
    exactPreparedHashPassedToConsume: consumedHash === '$2b$10$' + 'b'.repeat(53),
    validRequestVerifiedAndLookedUpOnce: verifyCalls === 2 && lookupCalls === 1,
    losingCasReturnsUnauthorized: loser.status === 401 && (loserBody.error as Record<string, unknown> | undefined)?.code === 'unauthorized',
    losingCasReleasesNoCredentials: !('accessToken' in loserBody) && !('refreshToken' in loserBody),
    losingCasConsumesOnce: losingRaceConsumeCalls === 1,
    invalidJwtRejected: invalid.status === 401,
    unknownFieldRejected: malformed.status === 422,
    malformedShortTokenRejected: short.status === 422,
    databaseFailurePropagated: databaseErrorPropagated,
    consumeInvokedOnlyAfterValidLookup: consumeCalls === 1,
    syntheticOnly: true,
  };
}
