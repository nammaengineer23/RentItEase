import type { Context } from 'hono';
import bcrypt from 'bcryptjs';
import { ApiError } from '../http/api-error';
import { parseValidatedJson, type JsonValidator } from '../http/json-validation';

export interface ResetPasswordInput {
  token: string;
  password: string;
}

export interface ValidResetToken {
  id: string;
  userId: string;
  expiresAt: Date;
}

export type FindValidResetToken = (tokenHash: string, now: Date) => Promise<ValidResetToken | null>;
export type ConsumeResetToken = (input: {
  tokenHash: string;
  userId: string;
  newPasswordHash: string;
  now: Date;
}) => Promise<boolean>;

export const validateResetPassword: JsonValidator<ResetPasswordInput> = (value) => {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return { success: false, issues: [{ path: '', message: 'Expected an object' }] };
  }
  const input = value as Record<string, unknown>;
  const issues: Array<{ path: string; message: string }> = [];
  for (const key of Object.keys(input)) {
    if (key !== 'token' && key !== 'password') {
      issues.push({ path: key, message: 'Unknown field' });
    }
  }
  if (typeof input.token !== 'string' || input.token.length === 0) {
    issues.push({ path: 'token', message: 'Must be a non-empty string' });
  }
  if (typeof input.password !== 'string' || input.password.length < 8) {
    issues.push({ path: 'password', message: 'Must be at least 8 characters' });
  }
  return issues.length
    ? { success: false, issues }
    : { success: true, data: { token: input.token as string, password: input.password as string } };
}

export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function createAuthResetPasswordHandler(
  findValidToken: FindValidResetToken,
  consumeToken: ConsumeResetToken,
  hashPassword = (plain: string) => bcrypt.hash(plain, 10),
  clock: () => Date = () => new Date(),
) {
  return async (context: Context) => {
    const input = await parseValidatedJson(context.req.raw, validateResetPassword);
    const now = clock();
    const tokenHash = await sha256Hex(input.token);
    const token = await findValidToken(tokenHash, now);
    if (!token || token.expiresAt.getTime() <= now.getTime()) {
      throw new ApiError('unauthorized', 'Invalid or expired reset token.');
    }

    const newPasswordHash = await hashPassword(input.password);
    const consumed = await consumeToken({
      tokenHash,
      userId: token.userId,
      newPasswordHash,
      now,
    });
    if (!consumed) {
      throw new ApiError('unauthorized', 'Invalid or expired reset token.');
    }
    return context.json({ success: true, message: 'Password reset successfully.' });
  };
}
