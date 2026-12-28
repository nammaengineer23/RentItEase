import { Hono } from 'hono';
import { apiErrorHandler } from '../http/api-error';
import type { PasswordResetRepository, PasswordResetRecipient, ReplacePasswordResetTokenInput } from './password-reset.repository';
import { createAuthForgotPasswordHandler } from './auth-forgot-password-route';
import { sha256Hex } from './auth-reset-password-route';

export async function runAuthForgotPasswordSyntheticTests(): Promise<Record<string, boolean>> {
  const recipient: PasswordResetRecipient = {
    id: 'synthetic-user',
    email: 'person@example.invalid',
    fullName: 'Synthetic Person',
    canResetPassword: true,
  };
  const writes: ReplacePasswordResetTokenInput[] = [];
  const deliveries: Array<{ email: string; fullName: string; link: string }> = [];
  let deliveryShouldFail = false;
  let writeCompletedBeforeDelivery = false;
  const repository: PasswordResetRepository = {
    async findRecipientByNormalizedEmail(email) {
      return email === recipient.email ? recipient : null;
    },
    async replaceResetToken(input) {
      writes.push(input);
    },
    async findValidResetToken() { return null; },
    async consumeResetAndRevokeSessions() { return { status: 'invalid_or_expired' }; },
  };
  const app = new Hono();
  app.onError(apiErrorHandler);
  app.post('/auth/forgot-password', createAuthForgotPasswordHandler(
    repository,
    {
      async sendPasswordResetEmail(email, fullName, link) {
        writeCompletedBeforeDelivery = writes.length > 0;
        deliveries.push({ email, fullName, link });
        if (deliveryShouldFail) throw new Error('synthetic mail provider failure');
      },
    },
    'https://rentitease.example/reset-password?source=app',
    () => new Date('2026-12-07T06:00:00.000Z'),
    () => 'a'.repeat(64),
  ));
  const request = (body: unknown) => app.request('/auth/forgot-password', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const valid = await request({ email: ' PERSON@EXAMPLE.INVALID ' });
  const expectedHash = await sha256Hex('a'.repeat(64));
  const normalizedEmail = writes.length === 1 && writes[0].userId === recipient.id;
  const hashOnlyPersisted = writes.length === 1 && writes[0].tokenHash === expectedHash;
  const oneHourExpiry = writes.length === 1 &&
    writes[0].expiresAt.toISOString() === '2026-12-07T07:00:00.000Z';
  const linkUsesRawTokenOnlyForDelivery = deliveries.length === 1 &&
    deliveries[0].link === 'https://rentitease.example/reset-password?source=app&token=' + 'a'.repeat(64);
  const unknown = await request({ email: 'missing@example.invalid' });
  const unknownDoesNotSend = unknown.status === 200 && deliveries.length === 1;
  deliveryShouldFail = true;
  const failedDelivery = await request({ email: recipient.email });
  const failedDeliveryStillGeneric = failedDelivery.status === 200 &&
    (await failedDelivery.json() as { success?: boolean }).success === true;
  const malformed = await app.request('/auth/forgot-password', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{',
  });
  const invalidEmail = await request({ email: 'not-an-email' });
  return {
    emailNormalizedBeforeLookup: normalizedEmail,
    onlyTokenDigestPersisted: hashOnlyPersisted,
    tokenExpiresAfterOneHour: oneHourExpiry,
    rawTokenSentOnlyToMailAdapter: linkUsesRawTokenOnlyForDelivery,
    tokenPersistedBeforeEmailDelivery: writeCompletedBeforeDelivery,
    unknownAccountGetsGenericResponse: unknownDoesNotSend,
    mailFailureDoesNotLeakAccountExistence: failedDeliveryStillGeneric,
    malformedJsonRejected: malformed.status === 400,
    invalidEmailRejected: invalidEmail.status === 422,
  };
}
