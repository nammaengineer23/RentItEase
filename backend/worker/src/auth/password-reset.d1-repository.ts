import type {
  ConsumePasswordResetInput,
  ConsumePasswordResetResult,
  PasswordResetRepository,
  PasswordResetRecipient,
  ReplacePasswordResetTokenInput,
} from './password-reset.repository';

interface D1Statement {
  bind(...values: unknown[]): D1Statement;
  first<T>(): Promise<T | null>;
}

interface D1WriteStatement extends D1Statement {
  run(): Promise<{ success: boolean; meta: { changes: number } }>;
}

interface D1Database {
  prepare(query: string): D1WriteStatement;
  batch(statements: D1Statement[]): Promise<Array<{ success: boolean; meta: { changes: number } }>>;
}

/**
 * D1 implementation for the canonical User / PasswordResetToken / RefreshToken
 * tables created by worker migration 0015. Raw reset tokens never cross this
 * boundary; callers provide only SHA-256 hex digests.
 */
export class D1PasswordResetRepository implements PasswordResetRepository {
  constructor(private readonly db: D1Database) {}

  async findRecipientByNormalizedEmail(
    normalizedEmail: string,
  ): Promise<PasswordResetRecipient | null> {
    const row = await this.db.prepare(
      'SELECT id, email, fullName, passwordHash FROM "User" WHERE email = ? LIMIT 1',
    ).bind(normalizedEmail).first<{
      id: string;
      email: string;
      fullName: string;
      passwordHash: string;
    }>();
    if (!row) return null;
    return {
      id: row.id,
      email: row.email,
      fullName: row.fullName,
      canResetPassword: typeof row.passwordHash === 'string' && row.passwordHash.length > 0,
    };
  }

  async replaceResetToken(input: ReplacePasswordResetTokenInput): Promise<void> {
    const statements = [
      this.db.prepare('DELETE FROM "PasswordResetToken" WHERE "userId" = ?')
        .bind(input.userId),
      this.db.prepare(
        'INSERT INTO "PasswordResetToken" ("id", "token", "userId", "expiresAt") VALUES (?, ?, ?, ?)',
      ).bind(crypto.randomUUID(), input.tokenHash, input.userId, input.expiresAt.toISOString()),
    ];
    // D1 batch is transactional: an insert failure rolls back the delete.
    await this.db.batch(statements);
  }

  async findValidResetToken(
    tokenHash: string,
    now: Date,
  ): Promise<{ id: string; userId: string; expiresAt: Date } | null> {
    const row = await this.db.prepare(
      'SELECT id, userId, expiresAt FROM "PasswordResetToken" WHERE token = ? AND expiresAt > ? LIMIT 1',
    ).bind(tokenHash, now.toISOString()).first<{
      id: string;
      userId: string;
      expiresAt: string;
    }>();
    return row
      ? { id: row.id, userId: row.userId, expiresAt: new Date(row.expiresAt) }
      : null;
  }

  async consumeResetAndRevokeSessions(
    input: ConsumePasswordResetInput,
  ): Promise<ConsumePasswordResetResult> {
    const now = input.now.toISOString();
    const results = await this.db.batch([
      this.db.prepare(
        'UPDATE "User" SET "passwordHash" = ?, "updatedAt" = CURRENT_TIMESTAMP WHERE "id" = (SELECT "userId" FROM "PasswordResetToken" WHERE "token" = ? AND "expiresAt" > ? LIMIT 1) AND EXISTS (SELECT 1 FROM "PasswordResetToken" WHERE "token" = ? AND "expiresAt" > ?)',
      ).bind(input.newPasswordHash, input.tokenHash, now, input.tokenHash, now),
      this.db.prepare(
        'DELETE FROM "PasswordResetToken" WHERE "token" = ? AND "expiresAt" > ? AND EXISTS (SELECT 1 FROM "User" WHERE "id" = "PasswordResetToken"."userId" AND "passwordHash" = ?)',
      ).bind(input.tokenHash, now, input.newPasswordHash),
      this.db.prepare(
        'DELETE FROM "RefreshToken" WHERE "userId" = (SELECT "userId" FROM "PasswordResetToken" WHERE "token" = ? LIMIT 1) OR ("userId" IN (SELECT "id" FROM "User" WHERE "passwordHash" = ?) AND NOT EXISTS (SELECT 1 FROM "PasswordResetToken" WHERE "token" = ?))',
      ).bind(input.tokenHash, input.newPasswordHash, input.tokenHash),
    ]);
    // The first two writes must both win. A stale/expired/replayed token does
    // not consume a token or revoke sessions. The batch rolls back on SQL error.
    if ((results[0]?.meta?.changes ?? 0) !== 1 || (results[1]?.meta?.changes ?? 0) !== 1) {
      return { status: 'invalid_or_expired' };
    }
    return { status: 'consumed' };
  }
}
