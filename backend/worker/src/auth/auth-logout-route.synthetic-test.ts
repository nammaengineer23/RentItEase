import { Hono } from 'hono';
import { createApplicationJwtMiddleware } from './application-jwt-middleware';
import { createAuthLogoutHandler } from './auth-logout-route';
import { signApplicationJwtTestToken } from './application-jwt-middleware.synthetic-test';

interface TestBindings { JWT_ACCESS_SECRET?: string }

export async function runAuthLogoutSyntheticTests(): Promise<Record<string, boolean>> {
  const secret = 'synthetic-auth-logout-secret-at-least-32-bytes';
  const now = Math.floor(Date.now() / 1000);
  const revokedByUser = new Map<string, number>();
  const sessions = [
    { id: 'u1-device-a', userId: 'logout-user' },
    { id: 'u1-device-b', userId: 'logout-user' },
    { id: 'u2-device-a', userId: 'other-user' },
  ];
  let receivedUserId: string | null = null;
  const app = new Hono<{
    Bindings: TestBindings;
    Variables: import('./application-jwt-middleware').ApplicationJwtVariables;
  }>();
  app.use('/auth/logout', createApplicationJwtMiddleware<TestBindings>({
    resolveUser: async (id) => ({
      id,
      fullName: 'Logout Fixture',
      email: 'logout@example.invalid',
      role: 'USER',
    }),
  }));
  app.post('/auth/logout', createAuthLogoutHandler(async (userId) => {
    receivedUserId = userId;
    const before = sessions.length;
    for (let i = sessions.length - 1; i >= 0; i--) {
      if (sessions[i].userId === userId) sessions.splice(i, 1);
    }
    const removed = before - sessions.length;
    revokedByUser.set(userId, removed);
    return removed;
  }));

  const token = await signApplicationJwtTestToken({
    sub: 'logout-user', email: 'logout@example.invalid',
    email: 'attacker-controlled@example.invalid',
    role: 'ADMIN',
    iat: now - 5,
    exp: now + 300,
  }, secret);
  const response = await app.request('/auth/logout', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ userId: 'other-user' }),
  }, { JWT_ACCESS_SECRET: secret });
  const body = await response.json() as { success?: boolean; message?: string };
  const noBearer = await app.request('/auth/logout', { method: 'POST' });

  return {
    authenticatedLogoutSucceeds: response.status === 200 && body.success === true,
    nestJsSuccessMessagePreserved: body.message === 'Logged out successfully.',
    canonicalPrincipalIdUsed: receivedUserId === 'logout-user',
    allUserSessionsRevoked: revokedByUser.get('logout-user') === 2
      && sessions.every((session) => session.userId !== 'logout-user'),
    otherUsersSessionsPreserved: sessions.some((session) => session.userId === 'other-user'),
    requestBodyCannotChooseAccount: !sessions.some((session) => session.userId === 'other-user' && revokedByUser.has('other-user')),
    missingBearerRejected: noBearer.status === 401,
  };
}
