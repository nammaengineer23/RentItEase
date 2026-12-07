import type { Context } from 'hono';
import { ApiError } from '../http/api-error';
import { parseValidatedJson, type JsonValidator } from '../http/json-validation';
import type { PasswordResetRepository } from './password-reset.repository';
import { sha256Hex } from './auth-reset-password-route';

export interface ForgotPasswordInput {
  email: string;
}

export interface PasswordResetMailSender {
  sendPasswordResetEmail(
    email: string,
    fullName: string,
    resetLink: string,
  ): Promise<void>;
}

export const validateForgotPassword: JsonValidator<ForgotPasswordInput> = (value) => {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return { success: false, issues: [{ path: '', message: 'Expected an object' }] };
  }
  const input = value as Record<string, unknown>;
  const issues: Array<{ path: string; message: string }> = [];
  for (const key of Object.keys(input)) {
    if (key !== 'email') issues.push({ path: key, message: 'Unknown field' });
  }
  if (typeof input.email !== 'string' ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim())) {
    issues.push({ path: 'email', message: 'Must be a valid email address' });
  }
  return issues.length
    ? { success: false, issues }
    : { success: true, data: { email: (input.email as string).trim().toLowerCase() } };
};

function createRawResetToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function createAuthForgotPasswordHandler(
  repository: PasswordResetRepository,
  mailSender: PasswordResetMailSender,
  resetBaseUrl: string,
  clock: () => Date = () => new Date(),
  createToken: () => string = createRawResetToken,
) {
  if (!/^https:\/\//i.test(resetBaseUrl)) {
    throw new Error('PASSWORD_RESET_URL must be an HTTPS URL');
  }
  return async (context: Context) => {
    const input = await parseValidatedJson(context.req.raw, validateForgotPassword);
    const genericResponse = {
      success: true,
      message: 'If the email exists, a password reset link has been sent.',
    };
    const recipient = await repository.findRecipientByNormalizedEmail(input.email);
    if (!recipient || !recipient.canResetPassword) {
      return context.json(genericResponse);
    }

    const rawToken = createToken();
    const tokenHash = await sha256Hex(rawToken);
    const expiresAt = new Date(clock().getTime() + 60 * 60 * 1000);
    await repository.replaceResetToken({
      userId: recipient.id,
      tokenHash,
      expiresAt,
    });

    const separator = resetBaseUrl.includes('?') ? '&' : '?';
    const resetLink = `${resetBaseUrl}${separator}token=${encodeURIComponent(rawToken)}`;
    // Keep the public response indistinguishable if delivery fails; the persisted
    // token remains valid, matching the audited retry/recovery contract.
    try {
      await mailSender.sendPasswordResetEmail(recipient.email, recipient.fullName, resetLink);
    } catch {
      // Delivery is deliberately isolated behind the adapter. Do not leak whether
      // an account exists through the public response.
    }
    return context.json(genericResponse);
  };
}
