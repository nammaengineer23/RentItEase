import { apiErrorHandler } from '../http/api-error';
import { Hono } from 'hono';
import { createApplicationJwtMiddleware } from './application-jwt-middleware';
import { createAuthProfileUpdateHandler, validateProfileUpdate } from './auth-profile-update-route';
import { signApplicationJwtTestToken } from './application-jwt-middleware.synthetic-test';

interface TestBindings { JWT_ACCESS_SECRET?: string }

export async function runAuthProfileUpdateSyntheticTests(): Promise<Record<string, boolean>> {
  const secret = 'synthetic-profile-update-secret-at-least-32-bytes';
  const now = Math.floor(Date.now() / 1000);
  const app = new Hono<{ Bindings: TestBindings; Variables: import('./application-jwt-middleware').ApplicationJwtVariables }>();
  app.onError(apiErrorHandler);
  const stored = new Map([['synthetic-user', {
    id: 'synthetic-user', fullName: 'Before Name', email: 'canonical@example.invalid',
    phone: null as string | null, photoUrl: 'profile-images/synthetic-user/avatar.webp',
    role: 'OWNER' as const,
  }]]);
  app.use('/auth/me', createApplicationJwtMiddleware<TestBindings>({
    resolveUser: async (id) => stored.get(id) ?? null,
  }));
  app.patch('/auth/me', createAuthProfileUpdateHandler(async (id, input) => {
    const current = stored.get(id);
    if (!current) throw Object.assign(new Error('missing'), { code: 'P2025' });
    if (input.phone && [...stored.values()].some((u) => u.id !== id && u.phone === input.phone)) {
      throw Object.assign(new Error('duplicate'), { code: 'P2002' });
    }
    const next = {
      ...current,
      ...(input.fullName !== undefined && { fullName: input.fullName.trim() }),
      ...(input.phone !== undefined && { phone: input.phone }),
    };
    stored.set(id, next);
    return next;
  }));

  const token = await signApplicationJwtTestToken({
    sub: 'synthetic-user', email: 'token-claim@example.invalid', role: 'ADMIN', iat: now - 5, exp: now + 300,
  }, secret);
  const request = (body: unknown) => app.request('/auth/me', {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }, { JWT_ACCESS_SECRET: secret });

  const updated = await request({ fullName: '  Updated Name  ', phone: '+919876543210' });
  const updatedBody = await updated.json() as Record<string, unknown>;
  const invalidPhone = await request({ phone: '9876543210' });
  const invalidName = await request({ fullName: '   ' });
  const unknownField = await request({ role: 'ADMIN' });
  const duplicateApp = new Hono<{ Bindings: TestBindings; Variables: import('./application-jwt-middleware').ApplicationJwtVariables }>();
  duplicateApp.onError(apiErrorHandler);
  duplicateApp.use('/duplicate', createApplicationJwtMiddleware<TestBindings>({
    resolveUser: async (id) => stored.get(id) ?? null,
  }));
  duplicateApp.patch('/duplicate', createAuthProfileUpdateHandler(async () => {
    throw Object.assign(new Error('duplicate'), { code: 'P2002' });
  }));
  const duplicate = await duplicateApp.request('/duplicate', {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone: '+919876543210' }),
  }, { JWT_ACCESS_SECRET: secret });

  const malformed = await app.request('/auth/me', {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: '{',
  }, { JWT_ACCESS_SECRET: secret });

  return {
    authenticatedProfileUpdateSucceeds: updated.status === 200,
    fullNameTrimmedAndPhoneUpdated: updatedBody.fullName === 'Updated Name'
      && updatedBody.phone === '+919876543210',
    canonicalEmailAndRolePreserved: updatedBody.email === 'canonical@example.invalid'
      && updatedBody.role === 'OWNER',
    privatePhotoKeyNotExposed: updatedBody.photoUrl === null,
    invalidIndianPhoneRejected: invalidPhone.status === 422,
    blankFullNameRejected: invalidName.status === 422,
    callerCannotSetRole: unknownField.status === 422,
    malformedJsonRejected: malformed.status === 400,
    validatorRejectsUnknownFields: !validateProfileUpdate({ role: 'ADMIN' }).success,
    duplicatePhoneMapsToConflict: duplicate.status === 409,
  };
}
