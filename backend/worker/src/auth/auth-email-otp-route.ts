import type { Context } from 'hono';
import { ApiError } from '../http/api-error';
import { parseValidatedJson, type JsonValidator } from '../http/json-validation';
import { signRentItEaseJwt } from './application-token-signing';
import { compareEmailOtp, hashEmailOtp, type EmailOtpRepository } from './auth-email-otp.d1-repository';

interface RequestEmailOtpInput { email: string }
interface VerifyEmailOtpInput { email: string; otp: string }
export interface SignupOtpMailSender {
  sendAuthenticationOtp(email: string, otp: string): Promise<void>;
}

export const validateRequestEmailOtp: JsonValidator<RequestEmailOtpInput> = (value) => {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return { success: false, issues: [{ path: '', message: 'Expected an object' }] };
  }
  const input = value as Record<string, unknown>;
  const issues: Array<{ path: string; message: string }> = [];
  for (const key of Object.keys(input)) if (key !== 'email') issues.push({ path: key, message: 'Unknown field' });
  if (typeof input.email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim())) {
    issues.push({ path: 'email', message: 'Must be a valid email address' });
  }
  return issues.length ? { success: false, issues } :
    { success: true, data: { email: (input.email as string).trim().toLowerCase() } };
};

export const validateVerifyEmailOtp: JsonValidator<VerifyEmailOtpInput> = (value) => {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return { success: false, issues: [{ path: '', message: 'Expected an object' }] };
  }
  const input = value as Record<string, unknown>;
  const issues: Array<{ path: string; message: string }> = [];
  for (const key of Object.keys(input)) if (key !== 'email' && key !== 'otp') issues.push({ path: key, message: 'Unknown field' });
  if (typeof input.email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim())) {
    issues.push({ path: 'email', message: 'Must be a valid email address' });
  }
  if (typeof input.otp !== 'string' || !/^\d{6}$/.test(input.otp)) {
    issues.push({ path: 'otp', message: 'Must be a six-digit verification code' });
  }
  return issues.length ? { success: false, issues } :
    { success: true, data: { email: (input.email as string).trim().toLowerCase(), otp: input.otp as string } };
};

function generateOtp(): string {
  // Rejection sampling avoids modulo bias; never use Math.random for credentials.
  const ceiling = 250;
  const bytes = new Uint8Array(1);
  let value = 0;
  do {
    crypto.getRandomValues(bytes);
    value = bytes[0];
  } while (value >= ceiling);
  return String(100000 + (value * 900000 / ceiling | 0)).padStart(6, '0');
}

export function createRequestSignupEmailOtpHandler(
  repository: EmailOtpRepository,
  mailSender: SignupOtpMailSender,
  clock: () => Date = () => new Date(),
  createOtp: () => string = generateOtp,
) {
  return async (context: Context) => {
    const input = await parseValidatedJson(context.req.raw, validateRequestEmailOtp);
    if (await repository.emailExists(input.email)) {
      throw new ApiError('conflict', 'Email already exists.');
    }
    const otp = createOtp();
    if (!/^\d{6}$/.test(otp)) throw new Error('OTP generator returned an invalid code');
    const now = clock();
    await repository.replaceSignupChallenge(
      input.email,
      await hashEmailOtp(otp),
      new Date(now.getTime() + 10 * 60 * 1000),
      now,
    );
    await mailSender.sendAuthenticationOtp(input.email, otp);
    return context.json({ success: true, message: 'Verification code sent to your email.' });
  };
}

export function createVerifySignupEmailOtpHandler(
  repository: EmailOtpRepository,
  jwtSecret: string,
  clock: () => Date = () => new Date(),
  compare: (otp: string, hash: string) => Promise<boolean> = compareEmailOtp,
) {
  return async (context: Context) => {
    const input = await parseValidatedJson(context.req.raw, validateVerifyEmailOtp);
    const challenge = await repository.findSignupChallenge(input.email);
    const now = clock();
    if (!challenge || challenge.expiresAt <= now || challenge.attempts >= 5) {
      throw new ApiError('unauthorized', 'Invalid or expired verification code.');
    }
    const matches = await compare(input.otp, challenge.otpHash);
    if (!matches) {
      await repository.incrementFailedAttempt(challenge, now);
      throw new ApiError('unauthorized', 'Invalid or expired verification code.');
    }
    const consumed = await repository.consumeChallenge(challenge, now);
    if (!consumed) throw new ApiError('unauthorized', 'Invalid or expired verification code.');
    const issuedAt = Math.floor(now.getTime() / 1000);
    const verificationToken = await signRentItEaseJwt({
      sub: input.email,
      email: input.email,
      iat: issuedAt,
      exp: issuedAt + 10 * 60,
    }, jwtSecret);
    return context.json({ success: true, message: 'Email verified.', verificationToken });
  };
}
