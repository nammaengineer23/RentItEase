import type { PasswordLoginAccount, PasswordLoginSession } from './auth-login-route';
import { createRentItEaseTokenPair } from './application-token-signing';
import { hashRefreshTokenForStorage } from './bcrypt-refresh-hash';

interface D1Statement {
  bind(...values: unknown[]): D1Statement;
  first<T>(): Promise<T | null>;
  run(): Promise<{ success: boolean; meta: { changes: number } }>;
}
export interface AuthLoginD1 {
  prepare(sql: string): D1Statement;
}

/** D1 adapter for the canonical User and RefreshToken tables only. */
export class D1AuthLoginRepository {
  constructor(
    private readonly db: AuthLoginD1,
    private readonly accessSecret: string,
    private readonly refreshSecret: string,
    private readonly clock: () => Date = () => new Date(),
    private readonly createId: () => string = () => crypto.randomUUID(),
  ) {}

  async findAccount(identifier: string): Promise<PasswordLoginAccount | null> {
    const row = await this.db.prepare(
      'SELECT "id", "fullName", "email", "phone", "role", "passwordHash", "isActive", "photoUrl" FROM "User" WHERE "email" = ? OR "phone" = ? LIMIT 1',
    ).bind(identifier, identifier).first<{
      id: string; fullName: string; email: string; phone: string | null;
      role: string; passwordHash: string; isActive: number | boolean; photoUrl: string | null;
    }>();
    if (!row) return null;
    return {
      ...row,
      isActive: row.isActive === true || row.isActive === 1,
    };
  }

  async createSession(account: PasswordLoginAccount): Promise<PasswordLoginSession> {
    const now = this.clock();
    if (!(now instanceof Date) || !Number.isFinite(now.getTime())) {
      throw new Error('Authentication session clock is invalid');
    }
    const tokens = await createRentItEaseTokenPair(
      account.id,
      account.email,
      this.accessSecret,
      this.refreshSecret,
      Math.floor(now.getTime() / 1000),
    );
    const hashedToken = await hashRefreshTokenForStorage(tokens.refreshToken);
    const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const result = await this.db.prepare(
      'INSERT INTO "RefreshToken" ("id", "expiresAt", "userId", "createdAt", "hashedToken") VALUES (?, ?, ?, ?, ?)',
    ).bind(
      this.createId(),
      expiresAt.toISOString(),
      account.id,
      now.toISOString(),
      hashedToken,
    ).run();
    if (!result.success || result.meta.changes !== 1) {
      throw new Error('Could not persist the authentication refresh session');
    }
    return {
      ...tokens,
      user: {
        id: account.id,
        fullName: account.fullName,
        email: account.email,
        phone: account.phone,
        role: account.role,
        photoUrl: account.photoUrl,
      },
    };
  }
}
