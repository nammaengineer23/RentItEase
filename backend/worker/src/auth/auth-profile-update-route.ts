import type { Context } from 'hono';
import { ApiError } from '../http/api-error';
import { parseValidatedJson, type JsonValidator } from '../http/json-validation';
import type { ApplicationJwtVariables } from './application-jwt-middleware';
import { resolvePublicProfilePhotoUrl } from './auth-me-route';

export interface UpdateProfileInput {
  fullName?: string;
  phone?: string;
}

export interface UpdatedProfile {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  photoUrl: string | null;
  role: 'USER' | 'OWNER' | 'ADMIN';
}

export type UpdateProfile = (
  userId: string,
  input: UpdateProfileInput,
) => Promise<UpdatedProfile>;

export const validateProfileUpdate: JsonValidator<UpdateProfileInput> = (value) => {
  const issues: Array<{ path: string; message: string }> = [];
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return { success: false, issues: [{ path: '', message: 'Expected an object' }] };
  }

  const input = value as Record<string, unknown>;
  for (const key of Object.keys(input)) {
    if (key !== 'fullName' && key !== 'phone') {
      issues.push({ path: key, message: 'Unknown field' });
    }
  }

  const result: UpdateProfileInput = {};
  if (input.fullName !== undefined && input.fullName !== null) {
    if (typeof input.fullName !== 'string' || input.fullName.trim().length === 0) {
      issues.push({ path: 'fullName', message: 'Must be a non-empty string' });
    } else if (input.fullName.length > 120) {
      issues.push({ path: 'fullName', message: 'Must be at most 120 characters' });
    } else {
      result.fullName = input.fullName;
    }
  }

  if (input.phone !== undefined && input.phone !== null) {
    if (typeof input.phone !== 'string' ||
      !/^\\+91[6-9]\\d{9}$/.test(input.phone)) {
      issues.push({ path: 'phone', message: 'Must be a valid Indian mobile number in +91 E.164 format' });
    } else {
      result.phone = input.phone;
    }
  }

  return issues.length ? { success: false, issues } : { success: true, data: result };
};

export function createAuthProfileUpdateHandler(updateProfile: UpdateProfile) {
  return async (context: Context<{ Variables: ApplicationJwtVariables }>) => {
    const input = await parseValidatedJson(context.req.raw, validateProfileUpdate);
    const user = context.get('applicationUser');
    try {
      const updated = await updateProfile(user.id, input);
      return context.json({
        id: updated.id,
        fullName: updated.fullName,
        email: updated.email,
        phone: updated.phone,
        photoUrl: resolvePublicProfilePhotoUrl(updated.photoUrl),
        role: updated.role,
      });
    } catch (error) {
      if (error instanceof ApiError) throw error;
      const code = (error as { code?: unknown } | null)?.code;
      if (code === 'P2002') {
        throw new ApiError('conflict', 'This mobile number is already registered. Please sign in or use a different number.');
      }
      if (code === 'P2025') throw new ApiError('not_found', 'User not found.');
      throw error;
    }
  };
}
