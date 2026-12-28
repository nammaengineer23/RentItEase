import { Hono } from 'hono';
import { apiErrorHandler } from '../http/api-error';
import type { ApplicationJwtVariables } from '../auth/application-jwt-middleware';
import {
  createGetUserSettingsHandler,
  createUpdateUserSettingsHandler,
  type UserSettingsRecord,
  type UserSettingsStore,
} from './user-settings-route';

const user = { id: 'user-a', fullName: 'Test User', email: 'test@example.invalid', phone: null, photoUrl: null, role: 'USER' as const };
const defaults = (userId: string): UserSettingsRecord => ({
  id: 'settings-' + userId, userId, pushNotifications: true, emailNotifications: true,
  smsNotifications: false, darkMode: false, language: 'en',
  createdAt: '2026-12-28T00:00:00.000Z', updatedAt: '2026-12-28T00:00:00.000Z',
});

export async function runUserSettingsSyntheticTests(): Promise<Record<string, boolean>> {
  const records = new Map<string, UserSettingsRecord>();
  const store: UserSettingsStore = {
    async getOrCreate(userId) {
      const current = records.get(userId);
      if (current) return current;
      const created = defaults(userId);
      records.set(userId, created);
      return created;
    },
    async update(userId, input) {
      const current = records.get(userId) ?? defaults(userId);
      const updated = { ...current, ...input, updatedAt: '2026-12-28T00:01:00.000Z' };
      records.set(userId, updated);
      return updated;
    },
  };
  const app = new Hono<{ Variables: ApplicationJwtVariables }>();
  app.onError(apiErrorHandler);
  app.use('*', async (context, next) => { context.set('applicationUser', user); await next(); });
  app.get('/settings', createGetUserSettingsHandler(store));
  app.patch('/settings', createUpdateUserSettingsHandler(store));

  const initial = await app.request('/settings');
  const initialBody = await initial.json() as UserSettingsRecord;
  const updated = await app.request('/settings', {
    method: 'PATCH', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ darkMode: true, smsNotifications: true, language: 'hi' }),
  });
  const updatedBody = await updated.json() as UserSettingsRecord;
  const invalidType = await app.request('/settings', {
    method: 'PATCH', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ darkMode: 'true' }),
  });
  const invalidLanguage = await app.request('/settings', {
    method: 'PATCH', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ language: 'this-language-is-too-long' }),
  });
  const unknown = await app.request('/settings', {
    method: 'PATCH', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ admin: true }),
  });
  const empty = await app.request('/settings', {
    method: 'PATCH', headers: { 'content-type': 'application/json' }, body: '{}',
  });
  const otherUser = await store.getOrCreate('user-b');

  return {
    legacyDefaultsArePreserved: initial.status === 200 && initialBody.pushNotifications === true &&
      initialBody.emailNotifications === true && initialBody.smsNotifications === false &&
      initialBody.darkMode === false && initialBody.language === 'en',
    partialUpdatePreservesUnspecifiedFields: updated.status === 200 && updatedBody.darkMode === true &&
      updatedBody.smsNotifications === true && updatedBody.language === 'hi' &&
      updatedBody.pushNotifications === true && updatedBody.emailNotifications === true,
    nonBooleanPreferencesRejected: invalidType.status === 422,
    languageLengthValidated: invalidLanguage.status === 422,
    unknownFieldsRejected: unknown.status === 422,
    emptyPatchIsCompatibleNoOp: empty.status === 200,
    settingsAreUserScoped: otherUser.userId === 'user-b' && otherUser.darkMode === false &&
      records.get('user-a')?.darkMode === true,
  };
}
