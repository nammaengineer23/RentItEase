import type { Context } from 'hono';
import bcrypt from 'bcryptjs';
import { ApiError } from '../http/api-error';
import { parseValidatedJson, type JsonValidator } from '../http/json-validation';

export interface PasswordLoginInput {
  login: string;
  password: string;
}
export interface PasswordLoginAccount {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  role: string;
  passwordHash: string;
  isActive: boolean;
  photoUrl: string | null;
}
export interface PasswordLoginSession {
  accessToken: string;
  refreshToken: string;
  user: Omit<PasswordLoginAccount, 'passwordHash' | 'isActive'>;
}

export const validatePasswordLogin: JsonValidator<PasswordLoginInput> = (value) => {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return { success: false, issues: [{ path: '', message: 'Expected an object' }] };
  }
  const input = value as Record<string, unknown>;
  const issues: Array<{ path: string; message: string }> = [];
  for (const key of Object.keys(input)) {
    if (key !== 'login' && key !== 'password') issues.push({ path: key, message: 'Unknown field' });
  }
  if (typeof input.login !== 'string' || !input.login.trim() || input.login.trim().length > 254) {
    issues.push({ path: 'login', message: 'Must be a non-empty identifier of at most 254 characters' });
  }
  if (typeof input.password !== 'string' || input.password.length < 6 || input.password.length > 128) {
    issues.push({ path: 'password', message: 'Must be between 6 and 128 characters' });
  }
  return issues.length
    ? { success: false, issues }
    : { success: true, data: { login: (input.login as string).trim(), password: input.password as string } };
};

/** NestJS login parity: email is case-normalized, phone remains an exact identifier. */
export function createAuthLoginHandler(
  findAccount: (identifier: string) => Promise<PasswordLoginAccount | null>,
  createSession: (account: PasswordLoginAccount) => Promise<PasswordLoginSession>,
  comparePassword: (plain: string, hash: string) => Promise<boolean> = (plain, hash) => bcrypt.compare(plain, hash),
) {
  return async (context: Context) => {
    const input = await parseValidatedJson(context.req.raw, validatePasswordLogin);
    const identifier = input.login.includes('@') ? input.login.toLowerCase() : input.login;
    const account = await findAccount(identifier);
    if (!account) throw new ApiError('unauthorized', 'Invalid email or password.');
    if (!account.isActive) throw new ApiError('unauthorized', 'Your account has been deactivated.');
    if (!account.passwordHash || !(await comparePassword(input.password, account.passwordHash))) {
      throw new ApiError('unauthorized', 'Invalid email or password.');
    }
    const session = await createSession(account);
    return context.json({
      success: true,
      message: 'Login successful.',
      user: {
        id: session.user.id,
        fullName: session.user.fullName,
        email: session.user.email,
        phone: session.user.phone,
        role: session.user.role,
      },
      accessToken: session.accessToken,
      refreshToken: session.refreshToken,
    });
  };
}
