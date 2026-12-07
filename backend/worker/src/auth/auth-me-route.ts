import type { Context } from 'hono';
import type { ApplicationJwtVariables } from './application-jwt-middleware';

/** Returns only the canonical, non-secret profile fields resolved by JWT middleware. */
export function authMeHandler(context: Context<{
  Variables: ApplicationJwtVariables;
}>) {
  const user = context.get('applicationUser');
  return context.json({
    user: {
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      role: user.role,
    },
  });
}
