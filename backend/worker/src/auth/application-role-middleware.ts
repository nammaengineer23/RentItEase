import { createMiddleware } from 'hono/factory';
import type { MiddlewareHandler } from 'hono';
import type { ApplicationJwtVariables } from './application-jwt-middleware';

export type ApplicationRole = 'USER' | 'OWNER' | 'ADMIN';

/** Enforce roles loaded from the canonical D1 user, never from JWT claims. */
export function requireApplicationRoles(
  ...allowedRoles: readonly ApplicationRole[]
): MiddlewareHandler<{
  Variables: ApplicationJwtVariables;
}> {
  const allowed = new Set<ApplicationRole>(allowedRoles);
  return createMiddleware<{ Variables: ApplicationJwtVariables }>(
    async (context, next) => {
      const user = context.get('applicationUser');
      if (!user || !allowed.has(user.role)) {
        return context.json({
          status: 'forbidden',
          error: 'Insufficient permissions',
        }, 403);
      }
      await next();
    },
  );
}
