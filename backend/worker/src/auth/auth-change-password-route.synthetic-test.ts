import { apiErrorHandler } from '../http/api-error';
import { Hono } from 'hono';
import bcrypt from 'bcryptjs';
import { createApplicationJwtMiddleware } from './application-jwt-middleware';
import { createAuthChangePasswordHandler } from './auth-change-password-route';
import { signApplicationJwtTestToken } from './application-jwt-middleware.synthetic-test';

interface TestBindings { JWT_ACCESS_SECRET?: string }

export async function runAuthChangePasswordSyntheticTests(): Promise<Record<string, boolean>> {
  const secret = 'synthetic-change-password-secret-at-least-32-bytes';
  const now = Math.floor(Date.now() / 1000);
  const oldHash = await bcrypt.hash('OldPassword@123', 10);
  const account = { id: 'synthetic-user', passwordHash: oldHash };
  const sessions = new Map([['synthetic-user', 2]]);
  let commitCalls = 0;
  const app = new Hono<{ Bindings: TestBindings; Variables: import('./application-jwt-middleware').ApplicationJwtVariables }>();
  app.onError(apiErrorHandler);
  app.use('/auth/change-password', createApplicationJwtMiddleware<TestBindings>({
    resolveUser: async (id) => id === account.id
      ? { id, fullName: 'Test', email: 'test@example.invalid', phone: null, photoUrl: null, role: 'USER' }
      : null,
  }));
  app.post('/auth/change-password', createAuthChangePasswordHandler(
    async (id) => id === account.id ? { ...account } : null,
    async (id, expectedHash, newHash) => {
      commitCalls += 1;
      if (id !== account.id || account.passwordHash !== expectedHash) return false;
      account.passwordHash = newHash;
      sessions.delete(id);
      return true;
    },
  ));

  const token = await signApplicationJwtTestToken({
    sub: account.id, email: 'change-password@example.invalid', role: 'ADMIN', iat: now - 5, exp: now + 300,
  }, secret);
  const request = (body: unknown) => app.request('/auth/change-password', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }, { JWT_ACCESS_SECRET: secret });

  const success = await request({ oldPassword: 'OldPassword@123', newPassword: 'NewPassword@456' });
  const newPasswordWorks = await bcrypt.compare('NewPassword@456', account.passwordHash);
  const sessionsRevoked = !sessions.has(account.id);
  const oldPasswordFails = !(await bcrypt.compare('OldPassword@123', account.passwordHash));
  const wrongOld = await request({ oldPassword: 'wrong', newPassword: 'AnotherPassword@789' });
  const tooShort = await request({ oldPassword: 'OldPassword@123', newPassword: 'short' });
  const unknownField = await request({ oldPassword: 'x', newPassword: 'AnotherPassword@789', userId: 'other' });
  const missingBearer = await app.request('/auth/change-password', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ oldPassword: 'x', newPassword: 'AnotherPassword@789' }),
  });
  const commitCountAfterSuccessAndFailures = commitCalls;

  const staleApp = new Hono<{ Bindings: TestBindings; Variables: import('./application-jwt-middleware').ApplicationJwtVariables }>();
  staleApp.onError(apiErrorHandler);
  staleApp.use('/stale', createApplicationJwtMiddleware<TestBindings>({
    resolveUser: async (id) => ({ id, fullName: 'Test', email: 'test@example.invalid', phone: null, photoUrl: null, role: 'USER' }),
  }));
  staleApp.post('/stale', createAuthChangePasswordHandler(
    async (id) => ({ id, passwordHash: oldHash }),
    async () => false,
  ));
  const staleToken = await signApplicationJwtTestToken({
    sub: account.id, email: 'change-password@example.invalid', iat: now - 5, exp: now + 300,
  }, secret);
  const staleWrite = await staleApp.request('/stale', {
    method: 'POST',
    headers: { Authorization: `Bearer ${staleToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ oldPassword: 'OldPassword@123', newPassword: 'AnotherPassword@789' }),
  }, { JWT_ACCESS_SECRET: secret });
  const passwordless = await createPasswordlessProbe(secret, now);
  return {
    authenticatedPasswordChangeSucceeds: success.status === 200,
    bcryptCostTenHashAccepted: /^\$2[aby]\$10\$/.test(account.passwordHash),
    newPasswordStoredAndOldPasswordRejected: newPasswordWorks && oldPasswordFails,
    allRefreshSessionsRevoked: sessionsRevoked,
    incorrectOldPasswordRejected: wrongOld.status === 401,
    shortNewPasswordRejected: tooShort.status === 422,
    callerCannotChooseAccount: unknownField.status === 422,
    missingBearerRejected: missingBearer.status === 401,
    invalidAttemptsDoNotCommit: commitCountAfterSuccessAndFailures === 1,
    passwordlessAccountRejected: passwordless.status === 401,
    concurrentPasswordChangeReturnsConflict: staleWrite.status === 409,
  };
}

async function createPasswordlessProbe(secret: string, now: number): Promise<Response> {
  const app = new Hono<{ Bindings: TestBindings; Variables: import('./application-jwt-middleware').ApplicationJwtVariables }>();
  app.onError(apiErrorHandler);
  app.use('/probe', createApplicationJwtMiddleware<TestBindings>({
    resolveUser: async (id) => ({ id, fullName: 'Federated', email: 'federated@example.invalid', phone: null, photoUrl: null, role: 'USER' }),
  }));
  app.post('/probe', createAuthChangePasswordHandler(
    async (id) => ({ id, passwordHash: '' }),
    async () => true,
  ));
  const token = await signApplicationJwtTestToken({
    sub: 'passwordless-user', email: 'passwordless@example.invalid', iat: now - 5, exp: now + 300,
  }, secret);
  return app.request('/probe', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ oldPassword: 'x', newPassword: 'NewPassword@456' }),
  }, { JWT_ACCESS_SECRET: secret });
}
