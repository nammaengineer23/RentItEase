import type { PasswordLoginAccount, PasswordLoginSession } from './auth-login-route';
import { D1AuthLoginRepository, type AuthLoginD1 } from './auth-login.d1-repository';

export interface PhoneOtpLoginRepository {
  findActivePhoneAccount(phone: string): Promise<PasswordLoginAccount | null>;
  createSession(account: PasswordLoginAccount): Promise<PasswordLoginSession>;
}

/** Mirrors NestJS phone lookup: normalized E.164, all digits, or last ten digits. */
export class D1PhoneOtpLoginRepository implements PhoneOtpLoginRepository {
  private readonly sessions: D1AuthLoginRepository;
  constructor(db: AuthLoginD1, accessSecret: string, refreshSecret: string, clock?: () => Date, createId?: () => string) {
    this.db = db;
    this.sessions = new D1AuthLoginRepository(db, accessSecret, refreshSecret, clock, createId);
  }
  private readonly db: AuthLoginD1;

  async findActivePhoneAccount(phone: string): Promise<PasswordLoginAccount | null> {
    const normalized = normalizePhone(phone);
    const digits = normalized.replace(/\D/g, '');
    const lastTen = digits.substring(Math.max(0, digits.length - 10));
    const row = await this.db.prepare(
      'SELECT "id","fullName","email","phone","role","passwordHash","isActive","photoUrl" FROM "User" WHERE "isActive" = 1 AND "phone" IN (?,?,?) LIMIT 1',
    ).bind(normalized, digits, lastTen).first<{
      id:string;fullName:string;email:string;phone:string|null;role:string;
      passwordHash:string;isActive:number|boolean;photoUrl:string|null;
    }>();
    if (!row) return null;
    return {...row,isActive:row.isActive===true||row.isActive===1};
  }

  createSession(account: PasswordLoginAccount): Promise<PasswordLoginSession> {
    return this.sessions.createSession(account);
  }
}

export function normalizePhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`;
  return phone.startsWith('+') ? phone : `+${digits}`;
}
