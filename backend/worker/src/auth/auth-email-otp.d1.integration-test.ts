import bcrypt from 'bcryptjs';
import { D1EmailOtpRepository, compareEmailOtp, type EmailOtpD1 } from './auth-email-otp.d1-repository';

interface Statement {
  bind(...values: unknown[]): Statement;
  first<T>(): Promise<T | null>;
  run(): Promise<{ success: boolean; meta: { changes: number } }>;
}
interface IntegrationD1 extends EmailOtpD1 {
  prepare(sql: string): Statement;
}

export async function runD1EmailOtpIntegrationTests(db: IntegrationD1): Promise<Record<string, boolean>> {
  const suffix = crypto.randomUUID();
  const userId = crypto.randomUUID();
  const email = `email-otp-${suffix}@example.invalid`;
  const now = new Date('2026-12-07T06:00:00.000Z');
  const code = '482619';
  const repository = new D1EmailOtpRepository(db, () => `otp-${suffix}`);
  const checks: Record<string, boolean> = {};
  try {
    const inserted = await db.prepare(
      'INSERT INTO "User" ("id", "fullName", "email", "role", "passwordHash", "isActive", "updatedAt", "photoUrl") VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    ).bind(userId, 'Email OTP Fixture', email, 'USER', await bcrypt.hash('FixturePassword123', 10), 1, now.toISOString(), null).run();
    if (!inserted.success || inserted.meta.changes !== 1) throw new Error('Could not create D1 OTP user fixture');

    checks.realD1ExistingEmailDetected = await repository.emailExists(email);
    checks.realD1UnknownEmailNotFound = !(await repository.emailExists(`missing-${suffix}@example.invalid`));

    const otpHash = await bcrypt.hash(code, 10);
    await repository.replaceSignupChallenge(email, otpHash, new Date(now.getTime() + 600_000), now);
    const challenge = await repository.findSignupChallenge(email);
    checks.realD1ChallengePersisted = challenge?.target === email && challenge.purpose === 'SIGNUP_EMAIL';
    checks.realD1BcryptHashVerifies = Boolean(challenge && await compareEmailOtp(code, challenge.otpHash));
    checks.realD1AttemptCountStartsAtZero = challenge?.attempts === 0;
    checks.realD1TenMinuteExpiry = challenge?.expiresAt.toISOString() === '2026-12-07T06:10:00.000Z';

    if (!challenge) throw new Error('D1 OTP challenge was not readable');
    checks.realD1FailedAttemptIncremented = await repository.incrementFailedAttempt(challenge, now);
    const afterFailure = await repository.findSignupChallenge(email);
    checks.realD1AttemptCountPersisted = afterFailure?.attempts === 1;
    checks.realD1ConsumeAfterFailure = Boolean(afterFailure && await repository.consumeChallenge(afterFailure, now));
    checks.realD1ChallengeConsumed = (await repository.findSignupChallenge(email)) === null;

    await repository.replaceSignupChallenge(email, otpHash, new Date(now.getTime() + 600_000), now);
    const expired = await repository.findSignupChallenge(email);
    if (!expired) throw new Error('Second D1 OTP challenge was not readable');
    checks.realD1ExpiredChallengeNotConsumed = !(await repository.consumeChallenge(
      expired,
      new Date(now.getTime() + 600_001),
    ));
    checks.realD1ExpiredChallengeRetainedForCleanup = (await repository.findSignupChallenge(email)) !== null;

    if (Object.values(checks).some((value) => value !== true)) {
      throw new Error('One or more real D1 email OTP checks failed');
    }
    return checks;
  } finally {
    await db.prepare('DELETE FROM "AuthOtpChallenge" WHERE "target" = ? AND "purpose" = ?').bind(email, 'SIGNUP_EMAIL').run().catch(() => undefined);
    await db.prepare('DELETE FROM "User" WHERE "id" = ?').bind(userId).run().catch(() => undefined);
  }
}
