import type { Context } from 'hono';
import type { ApplicationJwtVariables } from './application-jwt-middleware';

/**
 * Preserve external HTTPS avatar URLs. Private storage object keys are never
 * serialized: profile-images/ remains on the legacy Firebase storage path
 * until a separately verified profile-photo R2 migration is implemented.
 */
export function resolvePublicProfilePhotoUrl(photoUrl: string | null): string | null {
  if (!photoUrl || photoUrl.startsWith('profile-images/')) return null;
  try {
    const parsed = new URL(photoUrl);
    return parsed.protocol === 'https:' && !parsed.username && !parsed.password
      ? parsed.toString()
      : null;
  } catch {
    return null;
  }
}

export function authMeHandler(context: Context<{
  Variables: ApplicationJwtVariables;
}>) {
  const user = context.get('applicationUser');
  return context.json({
    id: user.id,
    fullName: user.fullName,
    email: user.email,
    phone: user.phone,
    photoUrl: resolvePublicProfilePhotoUrl(user.photoUrl),
    role: user.role,
  });
}
