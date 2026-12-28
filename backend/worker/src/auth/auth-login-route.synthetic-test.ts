import { Hono } from 'hono';
import { apiErrorHandler } from '../http/api-error';
import { createAuthLoginHandler, type PasswordLoginAccount } from './auth-login-route';

export async function runAuthLoginRouteSyntheticTests(): Promise<Record<string, boolean>> {
  const account: PasswordLoginAccount = {
    id: 'synthetic-login-user',
    fullName: 'Login Fixture',
    email: 'member@example.invalid',
    phone: '+919876543210',
    role: 'USER',
    passwordHash: 'synthetic-password-hash',
    isActive: true,
    photoUrl: null,
  };
  const lookups: string[] = [];
  let sessionCalls = 0;
  const app = new Hono();
  app.onError(apiErrorHandler);
  app.post('/auth/login', createAuthLoginHandler(
    async (identifier) => {
      lookups.push(identifier);
      if (identifier === account.email || identifier === account.phone) return account;
      if (identifier === 'disabled@example.invalid') return { ...account, isActive: false };
      return null;
    },
    async (user) => {
      sessionCalls += 1;
      return {
        accessToken: 'synthetic-access',
        refreshToken: 'synthetic-refresh',
        user: {
          id: user.id, fullName: user.fullName, email: user.email,
          phone: user.phone, role: user.role, photoUrl: user.photoUrl,
        },
      };
    },
    async (plain, hash) => plain === 'CorrectPassword123' && hash === account.passwordHash,
  ));
  const request = (body: unknown) => app.request('/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const success = await request({ login: ' MEMBER@EXAMPLE.INVALID ', password: 'CorrectPassword123' });
  const successBody = await success.json() as Record<string, unknown>;
  const returnedUser = successBody.user as Record<string, unknown>;
  const phone = await request({ login: account.phone, password: 'CorrectPassword123' });
  const wrongPassword = await request({ login: account.email, password: 'WrongPassword123' });
  const missing = await request({ login: 'unknown@example.invalid', password: 'CorrectPassword123' });
  const disabled = await request({ login: 'disabled@example.invalid', password: 'CorrectPassword123' });
  const unknownField = await request({ login: account.email, password: 'CorrectPassword123', role: 'ADMIN' });
  const invalidPasswordLength = await request({ login: account.email, password: '12345' });
  const malformed = await app.request('/auth/login', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: '{',
  });
  return {
    emailTrimmedAndLowercased: lookups[0] === account.email,
    validEmailLoginReturnsSession: success.status === 200 &&
      successBody.success === true && successBody.accessToken === 'synthetic-access' &&
      successBody.refreshToken === 'synthetic-refresh',
    responseContainsSafeCanonicalUser: returnedUser?.id === account.id &&
      returnedUser?.role === account.role && !('passwordHash' in returnedUser),
    phoneLoginSupported: phone.status === 200 && lookups.includes(account.phone),
    wrongPasswordRejected: wrongPassword.status === 401,
    unknownAccountRejected: missing.status === 401,
    inactiveAccountRejected: disabled.status === 401,
    unknownFieldsRejected: unknownField.status === 422,
    passwordMinimumMatchesNestDto: invalidPasswordLength.status === 422,
    malformedJsonRejected: malformed.status === 400,
    sessionCreatedOnlyForSuccessfulCredentials: sessionCalls === 2,
    syntheticOnly: true,
  };
}
