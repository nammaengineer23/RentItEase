import { Hono } from 'hono';
import bcrypt from 'bcryptjs';
import { apiErrorHandler } from '../http/api-error';
import { createAuthResetPasswordHandler, sha256Hex } from './auth-reset-password-route';

export async function runAuthResetPasswordSyntheticTests(): Promise<Record<string, boolean>> {
  const rawToken = 'a'.repeat(64);
  const tokenHash = await sha256Hex(rawToken);
  const now = new Date('2026-12-07T06:00:00.000Z');
  const oldHash = await bcrypt.hash('OldPassword@123', 10);
  let passwordHash = oldHash;
  let tokenAvailable = true;
  let refreshSessions = 3;
  let consumeCalls = 0;
  const app = new Hono();
  app.onError(apiErrorHandler);
  app.post('/auth/reset-password', createAuthResetPasswordHandler(
    async (hash, at) => hash === tokenHash && tokenAvailable && at < new Date('2026-12-07T07:00:00.000Z')
      ? { id: 'reset-token-1', userId: 'synthetic-user', expiresAt: new Date('2026-12-07T07:00:00.000Z') }
      : null,
    async ({ tokenHash: hash, userId, newPasswordHash, now: at }) => {
      consumeCalls += 1;
      if (hash !== tokenHash || userId !== 'synthetic-user' || !tokenAvailable ||
        at >= new Date('2026-12-07T07:00:00.000Z')) return false;
      tokenAvailable = false;
      passwordHash = newPasswordHash;
      refreshSessions = 0;
      return true;
    },
    (plain) => bcrypt.hash(plain, 10),
    () => now,
  ));
  const request = (body: unknown) => app.request('/auth/reset-password', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const success = await request({ token: rawToken, password: 'NewPassword@456' });
  const newPasswordAccepted = await bcrypt.compare('NewPassword@456', passwordHash);
  const oldPasswordRejected = !(await bcrypt.compare('OldPassword@123', passwordHash));
  const replay = await request({ token: rawToken, password: 'AnotherPassword@789' });
  const shortPassword = await request({ token: rawToken, password: 'short' });
  const unknownField = await request({ token: rawToken, password: 'NewPassword@456', userId: 'other' });
  const malformed = await app.request('/auth/reset-password', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{',
  });

  const expiredApp = new Hono();
  expiredApp.onError(apiErrorHandler);
  expiredApp.post('/auth/reset-password', createAuthResetPasswordHandler(
    async () => ({ id: 'expired-token', userId: 'synthetic-user', expiresAt: new Date(now.getTime() - 1) }),
    async () => { throw new Error('expired token must never reach consume'); },
    (plain) => bcrypt.hash(plain, 10),
    () => now,
  ));
  const expired = await expiredApp.request('/auth/reset-password', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: rawToken, password: 'NewPassword@456' }),
  });

  let raceTokenAvailable = true;
  const raceApp = new Hono();
  raceApp.onError(apiErrorHandler);
  raceApp.post('/auth/reset-password', createAuthResetPasswordHandler(
    async (hash) => hash === tokenHash && raceTokenAvailable
      ? { id: 'race-token', userId: 'synthetic-user', expiresAt: new Date(now.getTime() + 60_000) }
      : null,
    async () => {
      if (!raceTokenAvailable) return false;
      raceTokenAvailable = false;
      return true;
    },
    (plain) => bcrypt.hash(plain, 10),
    () => now,
  ));
  const raceRequest = () => raceApp.request('/auth/reset-password', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: rawToken, password: 'NewPassword@456' }),
  });
  const raceResults = await Promise.all([raceRequest(), raceRequest()]);
  return {
    rawTokenIsHashedBeforeLookup: tokenHash !== rawToken && tokenHash.length === 64,
    validTokenResetsPassword: success.status === 200 && newPasswordAccepted && oldPasswordRejected,
    allRefreshSessionsRevoked: refreshSessions === 0,
    tokenCannotBeReplayed: replay.status === 401,
    shortPasswordRejected: shortPassword.status === 422,
    callerCannotChooseUser: unknownField.status === 422,
    malformedJsonRejected: malformed.status === 400,
    expiredTokenRejected: expired.status === 401,
    concurrentResetHasOneWinner: raceResults.filter((response) => response.status === 200).length === 1
      && raceResults.filter((response) => response.status === 401).length === 1,
    resetPersistenceCalledOnlyForValidInput: consumeCalls === 1,
  };
}
