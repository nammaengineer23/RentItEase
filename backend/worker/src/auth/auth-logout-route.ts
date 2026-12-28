import type { Context } from 'hono';
import type { ApplicationJwtVariables } from './application-jwt-middleware';

export type RevokeApplicationSessions = (userId: string) => Promise<number>;

/** Revoke every refresh session for the canonical authenticated account. */
export function createAuthLogoutHandler(revokeSessions: RevokeApplicationSessions) {
  return async (context: Context<{
    Variables: ApplicationJwtVariables;
  }>) => {
    const user = context.get('applicationUser');
    await revokeSessions(user.id);
    return context.json({
      success: true,
      message: 'Logged out successfully.',
    });
  };
}
