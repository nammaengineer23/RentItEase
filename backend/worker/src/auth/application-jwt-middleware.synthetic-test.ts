import { Hono } from 'hono';
import { createApplicationJwtMiddleware } from './application-jwt-middleware';
import type { ApplicationJwtVariables } from './application-jwt-middleware';

interface TestBindings {
  JWT_ACCESS_SECRET?: string;
}

function encodePart(value: unknown): string {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll('=', '').replaceAll('+', '-').replaceAll('/', '_');
}

export async function signApplicationJwtTestToken(claims: Record<string, unknown>, secret: string): Promise<string> {
  const header = encodePart({ alg: 'HS256', typ: 'JWT' });
  const payload = encodePart(claims);
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode(header + '.' + payload),
  );
  let binary = '';
  for (const byte of new Uint8Array(signature)) binary += String.fromCharCode(byte);
  return header + '.' + payload + '.' +
    btoa(binary).replaceAll('=', '').replaceAll('+', '-').replaceAll('/', '_');
}

/** Exercises middleware decisions with synthetic JWTs and an in-memory canonical-user resolver. */
export async function runApplicationJwtMiddlewareSyntheticTests() {
  const secret = 'synthetic-worker-access-secret-at-least-32-bytes';
  const now = Math.floor(Date.now() / 1000);
  const testApp = new Hono<{
    Bindings: TestBindings;
    Variables: ApplicationJwtVariables;
  }>();

  testApp.use('/private', createApplicationJwtMiddleware<TestBindings>({
    resolveUser: async (userId) => {
      if (userId === 'synthetic-db-error') throw new Error('synthetic D1 unavailable');
      if (userId === 'synthetic-inactive') return null;
      return {
        id: userId,
        fullName: 'Synthetic User',
        email: 'canonical@example.invalid',
        role: 'USER',
      };
    },
  }));
  testApp.get('/private', (context) => {
    const user = context.get('applicationUser');
    return context.json({ id: user.id, email: user.email, role: user.role });
  });

  const claims = {
    sub: 'synthetic-active-user',
    email: 'token@example.invalid',
    role: 'ADMIN',
    iat: now - 10,
    exp: now + 890,
  };
  const validToken = await signApplicationJwtTestToken(claims, secret);
  const inactiveToken = await signApplicationJwtTestToken({ ...claims, sub: 'synthetic-inactive' }, secret);
  const databaseErrorToken = await signApplicationJwtTestToken({ ...claims, sub: 'synthetic-db-error' }, secret);

  const noBearer = await testApp.request('/private', {}, { JWT_ACCESS_SECRET: secret });
  const noSecret = await testApp.request('/private', {
    headers: { Authorization: 'Bearer ' + validToken },
  }, {});
  const invalidToken = await testApp.request('/private', {
    headers: { Authorization: 'Bearer invalid-token' },
  }, { JWT_ACCESS_SECRET: secret });
  const active = await testApp.request('/private', {
    headers: { Authorization: 'Bearer ' + validToken },
  }, { JWT_ACCESS_SECRET: secret });
  const activeBody = await active.json() as { id?: string; email?: string; role?: string };
  const inactive = await testApp.request('/private', {
    headers: { Authorization: 'Bearer ' + inactiveToken },
  }, { JWT_ACCESS_SECRET: secret });
  const databaseError = await testApp.request('/private', {
    headers: { Authorization: 'Bearer ' + databaseErrorToken },
  }, { JWT_ACCESS_SECRET: secret });

  return {
    missingBearerRejected: noBearer.status === 401,
    missingSecretFailsClosed: noSecret.status === 503,
    malformedTokenRejected: invalidToken.status === 401,
    activeCanonicalUserAccepted: active.status === 200 &&
      activeBody.id === 'synthetic-active-user',
    canonicalEmailUsed: activeBody.email === 'canonical@example.invalid',
    tokenRoleIgnored: activeBody.role === 'USER',
    inactiveCanonicalUserRejected: inactive.status === 401,
    databaseOutageFailsClosed: databaseError.status === 503,
    syntheticOnly: true,
  };
}
