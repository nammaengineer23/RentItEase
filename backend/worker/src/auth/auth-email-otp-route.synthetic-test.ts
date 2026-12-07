import { Hono } from 'hono';
import { apiErrorHandler } from '../http/api-error';
import { createRequestSignupEmailOtpHandler, createVerifySignupEmailOtpHandler } from './auth-email-otp-route';
import { hashEmailOtp, type EmailOtpRepository, type EmailOtpChallenge } from './auth-email-otp.d1-repository';

export async function runAuthEmailOtpSyntheticTests(): Promise<Record<string, boolean>> {
  const now = new Date('2026-12-07T06:00:00.000Z');
  const secret = 'synthetic-email-otp-jwt-secret-32-bytes';
  let exists = false;
  let challenge: EmailOtpChallenge | null = null;
  let failedAttempts = 0;
  let deliveries = 0;
  let deliveredCode = '';
  let consumed = 0;
  const repository: EmailOtpRepository = {
    async emailExists(email) { return exists && email === 'exists@example.invalid'; },
    async replaceSignupChallenge(target, otpHash, expiresAt, createdAt) {
      challenge = { id: 'otp-fixture', target, purpose: 'SIGNUP_EMAIL', otpHash, attempts: 0, expiresAt, createdAt };
    },
    async findSignupChallenge(target) { return challenge?.target === target ? challenge : null; },
    async incrementFailedAttempt(current, at) {
      if (!challenge || challenge.id !== current.id || challenge.attempts >= 5 || challenge.expiresAt <= at) return false;
      challenge = { ...challenge, attempts: challenge.attempts + 1 };
      failedAttempts++;
      return true;
    },
    async consumeChallenge(current, at) {
      if (!challenge || challenge.id !== current.id || challenge.attempts >= 5 || challenge.expiresAt <= at) return false;
      challenge = null;
      consumed++;
      return true;
    },
  };
  const app = new Hono();
  app.onError(apiErrorHandler);
  app.post('/request', createRequestSignupEmailOtpHandler(
    repository,
    { async sendAuthenticationOtp(_email, otp) { deliveries++; deliveredCode = otp; } },
    () => now,
    () => '123456',
  ));
  app.post('/verify', createVerifySignupEmailOtpHandler(repository, secret, () => now));
  const post = (path: string, body: unknown) => app.request(path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });

  const requested = await post('/request', { email: ' PERSON@EXAMPLE.INVALID ' });
  const storedHash = challenge?.otpHash ?? '';
  const requestNormalized = requested.status === 200 && challenge?.target === 'person@example.invalid';
  const bcryptStored = Boolean(storedHash && storedHash !== '123456' && await import('bcryptjs').then(m => m.default.compare('123456', storedHash)));
  const tenMinuteExpiry = challenge?.expiresAt.toISOString() === '2026-12-07T06:10:00.000Z';
  const emailDelivery = deliveries === 1 && deliveredCode === '123456';
  const duplicateBeforeSend = await post('/request', { email: 'exists@example.invalid' });
  exists = true;
  const duplicateStatus = await post('/request', { email: 'exists@example.invalid' });
  const duplicateRejected = duplicateStatus.status === 409 && deliveries === 1;
  exists = false;

  const wrong = await post('/verify', { email: 'person@example.invalid', otp: '000000' });
  const wrongAttemptCounted = wrong.status === 401 && failedAttempts === 1;
  const verified = await post('/verify', { email: ' PERSON@EXAMPLE.INVALID ', otp: '123456' });
  const verifiedBody = await verified.json() as { verificationToken?: string };
  const tokenParts = (verifiedBody.verificationToken ?? '').split('.');
  const payload = tokenParts.length === 3 ? JSON.parse(atob(tokenParts[1].replace(/-/g, '+').replace(/_/g, '/') + '==')) as Record<string, unknown> : {};
  const tokenClaimsMatchNest = verified.status === 200 && payload.type === 'SIGNUP_EMAIL' &&
    payload.email === 'person@example.invalid' && typeof payload.exp === 'number' &&
    payload.exp - (payload.iat as number) === 600;
  const consumedOnce = consumed === 1 && challenge === null;
  const replay = await post('/verify', { email: 'person@example.invalid', otp: '123456' });
  const replayRejected = replay.status === 401;

  const malformed = await app.request('/verify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{' });
  const invalidCode = await post('/verify', { email: 'person@example.invalid', otp: '12345' });
  const unknownField = await post('/request', { email: 'another@example.invalid', extra: true });

  return {
    requestEmailNormalized: requestNormalized,
    otpBcryptHashOnly: bcryptStored,
    otpExpiresInTenMinutes: tenMinuteExpiry,
    otpDeliveredThroughAdapter: emailDelivery,
    existingEmailRejectedBeforeDelivery: duplicateRejected,
    invalidOtpIncrementsAttempts: wrongAttemptCounted,
    successfulVerificationIssuesNestCompatibleToken: tokenClaimsMatchNest,
    successfulVerificationConsumesChallenge: consumedOnce,
    consumedOtpCannotBeReplayed: replayRejected,
    malformedJsonRejected: malformed.status === 400,
    invalidOtpShapeRejected: invalidCode.status === 422,
    unknownFieldsRejected: unknownField.status === 422,
    duplicateProbeNoop: duplicateBeforeSend.status === 200,
  };
}
