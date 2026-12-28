import type { Context } from 'hono';
import { ApiError } from '../http/api-error';
import { parseValidatedJson, type JsonValidator } from '../http/json-validation';
import type { ApplicationJwtVariables } from '../auth/application-jwt-middleware';

export interface UserSettingsInput {
  pushNotifications?: boolean;
  emailNotifications?: boolean;
  smsNotifications?: boolean;
  darkMode?: boolean;
  language?: string;
}

export interface UserSettingsRecord {
  id: string;
  userId: string;
  pushNotifications: boolean;
  emailNotifications: boolean;
  smsNotifications: boolean;
  darkMode: boolean;
  language: string;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface UserSettingsStore {
  getOrCreate(userId: string): Promise<UserSettingsRecord>;
  update(userId: string, input: UserSettingsInput): Promise<UserSettingsRecord>;
}

const allowedFields = new Set([
  'pushNotifications', 'emailNotifications', 'smsNotifications', 'darkMode', 'language',
]);

export const validateUserSettingsUpdate: JsonValidator<UserSettingsInput> = (value) => {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return { success: false, issues: [{ path: '', message: 'Expected an object' }] };
  }
  const input = value as Record<string, unknown>;
  const issues: Array<{ path: string; message: string }> = [];
  const result: UserSettingsInput = {};

  for (const key of Object.keys(input)) {
    if (!allowedFields.has(key)) issues.push({ path: key, message: 'Unknown field' });
  }
  for (const key of ['pushNotifications', 'emailNotifications', 'smsNotifications', 'darkMode'] as const) {
    const field = input[key];
    if (field !== undefined) {
      if (typeof field !== 'boolean') issues.push({ path: key, message: 'Must be a boolean' });
      else result[key] = field;
    }
  }
  if (input.language !== undefined) {
    if (typeof input.language !== 'string' || input.language.length < 2 || input.language.length > 10) {
      issues.push({ path: 'language', message: 'Must be a string between 2 and 10 characters' });
    } else {
      result.language = input.language;
    }
  }
  if (Object.keys(input).length === 0) {
    issues.push({ path: '', message: 'At least one setting must be provided' });
  }
  return issues.length ? { success: false, issues } : { success: true, data: result };
};

type SettingsContext = Context<{ Variables: ApplicationJwtVariables }>;

function requireUser(context: SettingsContext): string {
  const user = context.get('applicationUser');
  if (!user?.id) throw new ApiError('unauthorized', 'Authentication required.');
  return user.id;
}

export function createGetUserSettingsHandler(store: UserSettingsStore) {
  return async (context: SettingsContext) => {
    const userId = requireUser(context);
    return context.json(await store.getOrCreate(userId));
  };
}

export function createUpdateUserSettingsHandler(store: UserSettingsStore) {
  return async (context: SettingsContext) => {
    const userId = requireUser(context);
    const input = await parseValidatedJson(context.req.raw, validateUserSettingsUpdate);
    return context.json(await store.update(userId, input));
  };
}
