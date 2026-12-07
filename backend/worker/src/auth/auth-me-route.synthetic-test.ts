import { apiErrorHandler } from '../http/api-error';
import { Hono } from 'hono';
import { createApplicationJwtMiddleware } from './application-jwt-middleware';
import { authMeHandler } from './auth-me-route';
import { signApplicationJwtTestToken } from './application-jwt-middleware.synthetic-test';

interface TestBindings { JWT_ACCESS_SECRET?: string }

export async function runAuthMeSyntheticTests(): Promise<Record<string, boolean>> {
  const secret = 'synthetic-auth-me-secret-at-least-32-bytes';
  const now = Math.floor(Date.now() / 1000);
  const app = new Hono<{ Bindings: TestBindings; Variables: import('./application-jwt-middleware').ApplicationJwtVariables }>();
  app.onError(apiErrorHandler);
  app.use('/auth/me', createApplicationJwtMiddleware<TestBindings>({
    resolveUser: async (id) => {
      if (id === 'synthetic-db-failure') throw new Error('synthetic database failure');
      if (id === 'synthetic-deleted') return null;
      return {
        id,
        fullName: 'Canonical Test User',
        email: 'canonical@example.invalid',
        phone: '+919876543210',
        photoUrl: 'profile-images/synthetic-user/avatar.webp',
        role: 'OWNER',
      };
    },
  }));
  app.get('/auth/me', authMeHandler);

  const token = await signApplicationJwtTestToken({
    sub: 'synthetic-user',
    email: 'untrusted-token-email@example.invalid',
    role: 'ADMIN',
    iat: now - 5,
    exp: now + 300,
  }, secret);
  const deletedToken = await signApplicationJwtTestToken({
    sub: 'synthetic-deleted', email: 'deleted@example.invalid', iat: now - 5, exp: now + 300,
  }, secret);
  const failureToken = await signApplicationJwtTestToken({
    sub: 'synthetic-db-failure', email: 'failure@example.invalid', iat: now - 5, exp: now + 300,
  }, secret);

  const success = await app.request('/auth/me', {
    headers: { Authorization: `Bearer ${token}` },
  }, { JWT_ACCESS_SECRET: secret });
  const body = await success.json() as {
    id?: string; fullName?: string; email?: string; phone?: string | null;
    photoUrl?: string | null; role?: string; passwordHash?: string;
  };
  const deleted = await app.request('/auth/me', {
    headers: { Authorization: `Bearer ${deletedToken}` },
  }, { JWT_ACCESS_SECRET: secret });
  const failure = await app.request('/auth/me', {
    headers: { Authorization: `Bearer ${failureToken}` },
  }, { JWT_ACCESS_SECRET: secret });
  const missing = await app.request('/auth/me');

  return {
    authenticatedUserCanReadProfile: success.status === 200 && body.id === 'synthetic-user',
    profileUsesCanonicalDatabaseValues: body.email === 'canonical@example.invalid'
      && body.role === 'OWNER',
    tokenClaimsCannotOverrideCanonicalRole: body.role !== 'ADMIN',
    responseOmitsPasswordHash: body.passwordHash === undefined,
    profileIncludesCanonicalPhone: body.phone === '+919876543210',
    privateFirebaseObjectKeyIsNotExposed: body.photoUrl === null,
    deletedOrMissingAccountRejected: deleted.status === 401,
    databaseFailureFailsClosed: failure.status === 503,
    missingBearerRejected: missing.status === 401,
  };
}
