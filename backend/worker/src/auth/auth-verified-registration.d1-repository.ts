import bcrypt from 'bcryptjs';
import { D1AuthLoginRepository, type AuthLoginD1 } from './auth-login.d1-repository';
import type { PasswordLoginAccount, PasswordLoginSession } from './auth-login-route';

export interface VerifiedRegistrationInput {
  fullName: string;
  email: string;
  phone: string | null;
  password: string;
}
export interface VerifiedRegistrationRepository {
  emailExists(email: string): Promise<boolean>;
  phoneExists(phone: string): Promise<boolean>;
  createAccount(input: VerifiedRegistrationInput): Promise<PasswordLoginSession>;
}

/** Creates the canonical User and refresh session in D1; bcrypt cost matches NestJS. */
export class D1VerifiedRegistrationRepository implements VerifiedRegistrationRepository {
  private readonly sessions: D1AuthLoginRepository;
  constructor(
    private readonly db: AuthLoginD1,
    accessSecret: string,
    refreshSecret: string,
    private readonly clock: () => Date = () => new Date(),
    private readonly createId: () => string = () => crypto.randomUUID(),
  ) {
    this.sessions = new D1AuthLoginRepository(db, accessSecret, refreshSecret, clock, createId);
  }

  async emailExists(email: string): Promise<boolean> {
    return (await this.db.prepare('SELECT "id" FROM "User" WHERE "email" = ? LIMIT 1').bind(email).first<{id:string}>()) !== null;
  }
  async phoneExists(phone: string): Promise<boolean> {
    return (await this.db.prepare('SELECT "id" FROM "User" WHERE "phone" = ? LIMIT 1').bind(phone).first<{id:string}>()) !== null;
  }

  async createAccount(input: VerifiedRegistrationInput): Promise<PasswordLoginSession> {
    const now = this.clock();
    if (!(now instanceof Date) || !Number.isFinite(now.getTime())) throw new Error('Registration clock is invalid');
    const passwordHash = await bcrypt.hash(input.password, 10);
    const account: PasswordLoginAccount = {
      id: this.createId(),
      fullName: input.fullName,
      email: input.email,
      phone: input.phone,
      role: 'USER',
      passwordHash,
      isActive: true,
      photoUrl: null,
    };
    const result = await this.db.prepare(
      'INSERT INTO "User" ("id", "fullName", "email", "phone", "role", "passwordHash", "isActive", "updatedAt", "photoUrl") VALUES (?, ?, ?, ?, ?, ?, 1, ?, NULL)',
    ).bind(account.id, account.fullName, account.email, account.phone, account.role, account.passwordHash, now.toISOString()).run();
    if (!result.success || result.meta.changes !== 1) throw new Error('Could not create the registration account');
    try {
      return await this.sessions.createSession(account);
    } catch (error) {
      await this.db.prepare('DELETE FROM "User" WHERE "id" = ?').bind(account.id).run().catch(() => undefined);
      throw error;
    }
  }
}
