import bcrypt from 'bcryptjs';

export interface EmailOtpChallenge {
  id: string;
  target: string;
  purpose: string;
  otpHash: string;
  attempts: number;
  expiresAt: Date;
  createdAt: Date;
}

interface Statement {
  bind(...values: unknown[]): Statement;
  first<T>(): Promise<T | null>;
  run(): Promise<{ success: boolean; meta: { changes: number } }>;
}
export interface EmailOtpD1 {
  prepare(sql: string): Statement;
  batch(statements: Statement[]): Promise<Array<{ success: boolean; meta: { changes: number } }>>;
}

export interface EmailOtpRepository {
  emailExists(email: string): Promise<boolean>;
  replaceSignupChallenge(target: string, otpHash: string, expiresAt: Date, now: Date): Promise<void>;
  findSignupChallenge(target: string): Promise<EmailOtpChallenge | null>;
  incrementFailedAttempt(challenge: EmailOtpChallenge, now: Date): Promise<boolean>;
  consumeChallenge(challenge: EmailOtpChallenge, now: Date): Promise<boolean>;
}

/** D1 persistence adapter for the existing AuthOtpChallenge table. */
export class D1EmailOtpRepository implements EmailOtpRepository {
  constructor(
    private readonly db: EmailOtpD1,
    private readonly createId: () => string = () => crypto.randomUUID(),
  ) {}

  async emailExists(email: string): Promise<boolean> {
    const row = await this.db.prepare(
      'SELECT "id" FROM "User" WHERE "email" = ? LIMIT 1',
    ).bind(email).first<{ id: string }>();
    return row !== null;
  }

  async replaceSignupChallenge(target: string, otpHash: string, expiresAt: Date, now: Date): Promise<void> {
    const statements = [
      this.db.prepare('DELETE FROM "AuthOtpChallenge" WHERE "target" = ? AND "purpose" = ?')
        .bind(target, 'SIGNUP_EMAIL'),
      this.db.prepare(
        'INSERT INTO "AuthOtpChallenge" ("id", "target", "purpose", "otpHash", "attempts", "expiresAt", "createdAt") VALUES (?, ?, ?, ?, 0, ?, ?)',
      ).bind(this.createId(), target, 'SIGNUP_EMAIL', otpHash, expiresAt.toISOString(), now.toISOString()),
    ];
    const results = await this.db.batch(statements);
    if (results.length !== 2 || results.some((result) => !result.success)) {
      throw new Error('Could not persist email verification challenge');
    }
  }

  async findSignupChallenge(target: string): Promise<EmailOtpChallenge | null> {
    const row = await this.db.prepare(
      'SELECT "id", "target", "purpose", "otpHash", "attempts", "expiresAt", "createdAt" FROM "AuthOtpChallenge" WHERE "target" = ? AND "purpose" = ? ORDER BY "createdAt" DESC LIMIT 1',
    ).bind(target, 'SIGNUP_EMAIL').first<{
      id: string; target: string; purpose: string; otpHash: string;
      attempts: number; expiresAt: string; createdAt: string;
    }>();
    if (!row) return null;
    return {
      ...row,
      attempts: Number(row.attempts),
      expiresAt: new Date(row.expiresAt),
      createdAt: new Date(row.createdAt),
    };
  }

  async incrementFailedAttempt(challenge: EmailOtpChallenge, now: Date): Promise<boolean> {
    const result = await this.db.prepare(
      'UPDATE "AuthOtpChallenge" SET "attempts" = "attempts" + 1 WHERE "id" = ? AND "otpHash" = ? AND "attempts" < 5 AND "expiresAt" > ?',
    ).bind(challenge.id, challenge.otpHash, now.toISOString()).run();
    return result.success && result.meta.changes === 1;
  }

  async consumeChallenge(challenge: EmailOtpChallenge, now: Date): Promise<boolean> {
    const result = await this.db.prepare(
      'DELETE FROM "AuthOtpChallenge" WHERE "id" = ? AND "otpHash" = ? AND "attempts" < 5 AND "expiresAt" > ?',
    ).bind(challenge.id, challenge.otpHash, now.toISOString()).run();
    return result.success && result.meta.changes === 1;
  }
}

/** Uses bcrypt cost 10, matching NestJS OtpService. */
export async function hashEmailOtp(otp: string): Promise<string> {
  return bcrypt.hash(otp, 10);
}
export async function compareEmailOtp(otp: string, hash: string): Promise<boolean> {
  return bcrypt.compare(otp, hash);
}
