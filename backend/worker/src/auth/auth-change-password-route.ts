import type { Context } from 'hono';
import bcrypt from 'bcryptjs';
import { ApiError } from '../http/api-error';
import { parseValidatedJson, type JsonValidator } from '../http/json-validation';
import type { ApplicationJwtVariables } from './application-jwt-middleware';

export interface ChangePasswordInput {
  oldPassword: string;
  newPassword: string;
}

export interface PasswordAccount {
  id: string;
  passwordHash: string;
}

export type LoadPasswordAccount = (userId: string) => Promise<PasswordAccount | null>;
export type CommitPasswordChange = (
  userId: string,
  oldHash: string,
  newHash: string,
) => Promise<boolean>;

export const validateChangePassword: JsonValidator<ChangePasswordInput> = (value) => {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return { success: false, issues: [{ path: '', message: 'Expected an object' }] };
  }
  const input = value as Record<string, unknown>;
  const issues: Array<{ path: string; message: string }> = [];
  for (const key of Object.keys(input)) {
    if (key !== 'oldPassword' && key !== 'newPassword') {
      issues.push({ path: key, message: 'Unknown field' });
    }
  }
  for (const key of ['oldPassword', 'newPassword'] as const) {
    if (typeof input[key] !== 'string' || input[key].length === 0) {
      issues.push({ path: key, message: 'Must be a non-empty string' });
    }
  }
  if (typeof input.newPassword === 'string' && input.newPassword.length < 8) {
    issues.push({ path: 'newPassword', message: 'Must be at least 8 characters' });
  }
  if (typeof input.oldPassword === 'string' && input.oldPassword.length > 1024) {
    issues.push({ path: 'oldPassword', message: 'Must be at most 1024 characters' });
  }
  if (typeof input.newPassword === 'string' && input.newPassword.length > 1024) {
    issues.push({ path: 'newPassword', message: 'Must be at most 1024 characters' });
  }
  return issues.length
    ? { success: false, issues }
    : { success: true, data: {
        oldPassword: input.oldPassword as string,
        newPassword: input.newPassword as string,
      } };
};

export function createAuthChangePasswordHandler(
  loadAccount: LoadPasswordAccount,
  commitChange: CommitPasswordChange,
  comparePassword = (plain: string, hash: string) => bcrypt.compare(plain, hash),
  hashPassword = (plain: string) => bcrypt.hash(plain, 10),
) {
  return async (context: Context<{ Variables: ApplicationJwtVariables }>) => {
    const input = await parseValidatedJson(context.req.raw, validateChangePassword);
    const user = context.get('applicationUser');
    const account = await loadAccount(user.id);
    if (!account) throw new ApiError('unauthorized', 'User not found.');
    if (!account.passwordHash) {
      throw new ApiError('unauthorized', 'Password authentication is not available for this account.');
    }
    const matched = await comparePassword(input.oldPassword, account.passwordHash);
    if (!matched) throw new ApiError('unauthorized', 'Old password is incorrect.');
    const newHash = await hashPassword(input.newPassword);
    const changed = await commitChange(user.id, account.passwordHash, newHash);
    if (!changed) {
      throw new ApiError('conflict', 'Password changed concurrently. Please sign in again and retry.');
    }
    return context.json({ success: true, message: 'Password changed successfully.' });
  };
}
