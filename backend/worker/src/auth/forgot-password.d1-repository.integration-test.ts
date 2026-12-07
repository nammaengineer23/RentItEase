import { Hono } from 'hono';
import { apiErrorHandler } from '../http/api-error';
import { createAuthForgotPasswordHandler } from './auth-forgot-password-route';
import { sha256Hex } from './auth-reset-password-route';
import { D1PasswordResetRepository } from './password-reset.d1-repository';

interface TestStatement {
  bind(...values: unknown[]): TestStatement;
  first<T>(): Promise<T | null>;
  run(): Promise<{ success: boolean; meta: { changes: number } }>;
}
interface TestD1Database {
  prepare(query: string): TestStatement;
}

export async function runD1ForgotPasswordRepositoryIntegrationTests(
  db: TestD1Database,
): Promise<Record<string, boolean>> {
  const suffix = crypto.randomUUID().replace(/-/g, '');
  const userId = `forgot-user-${suffix}`;
  const passwordlessUserId = `forgot-passwordless-${suffix}`;
  const email = `forgot-${suffix}@example.invalid`;
  const passwordlessEmail = `passwordless-${suffix}@example.invalid`;
  const rawToken = `raw-secret-${suffix}`;
  const now = new Date('2026-12-07T06:00:00.000Z');
  const repository = new D1PasswordResetRepository(db as never);
  const results: Record<string, boolean> = {};
  try {
    await db.prepare(
      'INSERT INTO "User" ("id","fullName","email","passwordHash","updatedAt") VALUES (?,?,?,?,?)',
    ).bind(userId, 'Forgot Password Fixture', email, 'bcrypt-fixture-hash', now.toISOString()).run();
    await db.prepare(
      'INSERT INTO "User" ("id","fullName","email","passwordHash","updatedAt") VALUES (?,?,?,?,?)',
    ).bind(passwordlessUserId, 'Passwordless Fixture', passwordlessEmail, '', now.toISOString()).run();

    const deliveries: Array<{ email: string; name: string; link: string }> = [];
    const app = new Hono();
    app.onError(apiErrorHandler);
    app.post('/forgot', createAuthForgotPasswordHandler(
      repository,
      { async sendPasswordResetEmail(to, name, link) { deliveries.push({ email: to, name, link }); } },
      'https://rentitease.example/reset-password',
      () => now,
      () => rawToken,
    ));
    const request = (address: string) => app.request('/forgot', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: address }),
    });

    const valid = await request(`  ${email.toUpperCase()}  `);
    const digest = await sha256Hex(rawToken);
    const stored = await db.prepare(
      'SELECT token, userId, expiresAt FROM "PasswordResetToken" WHERE userId = ? LIMIT 1',
    ).bind(userId).first<{ token: string; userId: string; expiresAt: string }>();
    results.normalizedEmailFindsCanonicalRecipient = valid.status === 200 &&
      deliveries.length === 1 && deliveries[0].email === email &&
      deliveries[0].name === 'Forgot Password Fixture';
    results.onlyDigestStoredInD1 = stored?.token === digest && stored.token !== rawToken;
    results.rawTokenAppearsOnlyInMailLink = deliveries.length === 1 &&
      deliveries[0].link === `https://rentitease.example/reset-password?token=${rawToken}`;
    results.oneHourExpiryStored = stored?.expiresAt === new Date(now.getTime() + 3600000).toISOString();

    const unknown = await request(`unknown-${suffix}@example.invalid`);
    results.unknownAccountGetsGenericResponse = unknown.status === 200 &&
      (await unknown.json() as { success?: boolean }).success === true &&
      deliveries.length === 1;

    const passwordless = await request(passwordlessEmail);
    const passwordlessToken = await db.prepare(
      'SELECT COUNT(*) AS count FROM "PasswordResetToken" WHERE userId = ?',
    ).bind(passwordlessUserId).first<{ count: number }>();
    results.passwordlessAccountGetsGenericResponseWithoutToken = passwordless.status === 200 &&
      (await passwordless.json() as { success?: boolean }).success === true &&
      passwordlessToken?.count === 0 && deliveries.length === 1;
    return results;
  } finally {
    await db.prepare('DELETE FROM "PasswordResetToken" WHERE userId IN (?,?)')
      .bind(userId, passwordlessUserId).run().catch(() => undefined);
    await db.prepare('DELETE FROM "User" WHERE id IN (?,?)')
      .bind(userId, passwordlessUserId).run().catch(() => undefined);
  }
}
