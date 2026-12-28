import bcrypt from 'bcryptjs';
import { Hono } from 'hono';
import { apiErrorHandler } from '../http/api-error';
import { createAuthLoginHandler } from './auth-login-route';
import { createAuthRateLimitMiddleware } from './auth-rate-limit.d1';
import { compareStoredRefreshToken } from './bcrypt-refresh-hash';
import { D1AuthLoginRepository, type AuthLoginD1 } from './auth-login.d1-repository';

interface LoginIntegrationStatement {
  bind(...values: unknown[]): LoginIntegrationStatement;
  first<T>(): Promise<T | null>;
  run(): Promise<{ success: boolean; meta: { changes: number } }>;
}
interface LoginIntegrationD1 extends AuthLoginD1 {
  prepare(sql: string): LoginIntegrationStatement;
}

/** Runs against migrated local D1 and cleans up its unique user fixture via FK cascade. */
export async function runD1AuthLoginRepositoryIntegrationTests(
  db: LoginIntegrationD1,
): Promise<Record<string, boolean>> {
  const suffix = crypto.randomUUID();
  const userId = crypto.randomUUID();
  const email = `worker-login-${suffix}@example.invalid`;
  const phone = '+919876543210';
  const password = 'LocalD1FixturePassword123';
  const passwordHash = await bcrypt.hash(password, 10);
  const now = new Date('2026-12-07T00:00:00.000Z');
  const secret = 'local-worker-prototype-secret-32-bytes-minimum';
  const checks: Record<string, boolean> = {};
  let sessionSequence = 0;
  try {
    const inserted = await db.prepare(
      'INSERT INTO "User" ("id", "fullName", "email", "phone", "role", "passwordHash", "isActive", "updatedAt", "photoUrl") VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    ).bind(userId, 'Local D1 Login Fixture', email, phone, 'USER', passwordHash, 1, now.toISOString(), null).run();
    if (!inserted.success || inserted.meta.changes !== 1) {
      throw new Error('Could not create local D1 login fixture');
    }

    const repository = new D1AuthLoginRepository(
      db,
      secret,
      secret,
      () => now,
      () => `refresh-session-${suffix}-${++sessionSequence}`,
    );
    const byEmail = await repository.findAccount(email);
    const byPhone = await repository.findAccount(phone);
    checks.realD1EmailLookup = byEmail?.id === userId && byEmail.email === email;
    checks.realD1PhoneLookup = byPhone?.id === userId && byPhone.phone === phone;
    checks.realD1PasswordHashPreservedForVerifier = byEmail?.passwordHash === passwordHash;
    checks.realD1ActiveFlagNormalized = byEmail?.isActive === true;

    if (!byEmail) throw new Error('Local D1 login fixture was not found by email');
    const session = await repository.createSession(byEmail);
    checks.realD1AccessAndRefreshTokensIssued = session.accessToken.split('.').length === 3 &&
      session.refreshToken.split('.').length === 3;
    checks.realD1SafeUserProjection = session.user.id === userId &&
      !('passwordHash' in session.user) && !('isActive' in session.user);
    const stored = await db.prepare(
      'SELECT "id", "userId", "hashedToken", "expiresAt", "createdAt" FROM "RefreshToken" WHERE "id" = ?',
    ).bind(`refresh-session-${suffix}-1`).first<{
      id: string; userId: string; hashedToken: string; expiresAt: string; createdAt: string;
    }>();
    checks.realD1RefreshSessionPersisted = stored?.userId === userId &&
      stored.id === `refresh-session-${suffix}-1`;
    checks.realD1RefreshTokenBcryptHashOnly = Boolean(
      stored?.hashedToken && stored.hashedToken !== session.refreshToken &&
      await compareStoredRefreshToken(session.refreshToken, stored.hashedToken),
    );
    checks.realD1SevenDaySessionExpiry = stored?.expiresAt ===
      new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString();
    checks.realD1SessionCreatedAt = stored?.createdAt === now.toISOString();

    const app = new Hono();
    app.onError(apiErrorHandler);
    app.use('/auth/login', createAuthRateLimitMiddleware(
      () => db as never,
      `/auth/login-integration-${suffix}`,
    ));
    app.post('/auth/login', createAuthLoginHandler(
      (identifier) => repository.findAccount(identifier),
      (account) => repository.createSession(account),
    ));
    const loginRequest = (login: string, suppliedPassword: string) => app.request('/auth/login', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'CF-Connecting-IP': '198.51.100.30',
      },
      body: JSON.stringify({ login, password: suppliedPassword }),
    });
    const emailLogin = await loginRequest(email.toUpperCase(), password);
    const emailBody = await emailLogin.json() as Record<string, unknown>;
    const safeUser = emailBody.user as Record<string, unknown>;
    checks.realD1HttpEmailLogin = emailLogin.status === 200 && emailBody.success === true &&
      typeof emailBody.accessToken === 'string' && typeof emailBody.refreshToken === 'string';
    checks.realD1HttpNestUserProjection = safeUser?.id === userId &&
      safeUser?.role === 'USER' && !('passwordHash' in safeUser) &&
      !('isActive' in safeUser) && !('photoUrl' in safeUser);
    const phoneLogin = await loginRequest(phone, password);
    checks.realD1HttpPhoneLogin = phoneLogin.status === 200;
    const invalidPassword = await loginRequest(email, 'WrongPassword123');
    checks.realD1HttpWrongPasswordRejected = invalidPassword.status === 401;
    const sessionCount = await db.prepare(
      'SELECT COUNT(*) AS count FROM "RefreshToken" WHERE "userId" = ?',
    ).bind(userId).first<{ count: number }>();
    checks.realD1HttpOnlySuccessfulLoginsCreateSessions = sessionCount?.count === 3;

    if (Object.values(checks).some((value) => value !== true)) {
      throw new Error(`One or more real D1 password-login repository checks failed: ${Object.entries(checks).filter(([, value]) => value !== true).map(([key]) => key).join(', ') || 'fixture or query setup failed'}; emailHttp=${emailLogin.status} ${JSON.stringify(emailBody)}; phoneHttp=${phoneLogin.status}; sessionCount=${sessionCount?.count ?? 'missing'}`);
    }
    return checks;
  } finally {
    await db.prepare('DELETE FROM "User" WHERE "id" = ?').bind(userId).run().catch(() => undefined);
  }
}
