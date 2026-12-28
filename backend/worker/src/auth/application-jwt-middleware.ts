import { createMiddleware } from 'hono/factory';
import type { MiddlewareHandler } from 'hono';
import type { CanonicalApplicationUser } from './canonical-application-user';
import { verifyRentItEaseAccessToken } from './application-access-jwt';
import type { RentItEaseAccessIdentity } from './application-access-jwt';

export interface ApplicationJwtBindings {
  JWT_ACCESS_SECRET?: string;
}

export interface ApplicationJwtVariables {
  applicationUser: CanonicalApplicationUser;
  applicationIdentity: RentItEaseAccessIdentity;
}

export interface ApplicationJwtDependencies<Bindings extends ApplicationJwtBindings> {
  resolveUser: (userId: string, bindings: Bindings) => Promise<CanonicalApplicationUser | null>;
  verifyToken?: (token: string, secret: string) => Promise<RentItEaseAccessIdentity>;
}

export function createApplicationJwtMiddleware<Bindings extends ApplicationJwtBindings>(
  dependencies: ApplicationJwtDependencies<Bindings>,
): MiddlewareHandler<{ Bindings: Bindings; Variables: ApplicationJwtVariables }> {
  return createMiddleware<{ Bindings: Bindings; Variables: ApplicationJwtVariables }>(
    async (context, next) => {
      const authorization = context.req.header('Authorization');
      const match = typeof authorization === 'string'
        ? /^Bearer ([^\s]+)$/i.exec(authorization)
        : null;
      if (!match) {
        return context.json({ status: 'unauthorized', error: 'Bearer token required' }, 401);
      }

      const secret = context.env.JWT_ACCESS_SECRET;
      if (!secret) {
        return context.json({ status: 'unavailable', error: 'Application authentication is not configured' }, 503);
      }

      let identity: RentItEaseAccessIdentity;
      try {
        identity = await (dependencies.verifyToken ?? ((value, key) =>
          verifyRentItEaseAccessToken(value, { secret: key })))(match[1], secret);
      } catch {
        return context.json({ status: 'unauthorized', error: 'Invalid or expired application access token' }, 401);
      }

      let user: CanonicalApplicationUser | null;
      try {
        user = await dependencies.resolveUser(identity.userId, context.env);
      } catch {
        return context.json({ status: 'unavailable', error: 'Account lookup unavailable' }, 503);
      }
      if (!user) {
        return context.json({ status: 'unauthorized', error: 'Canonical account is unavailable' }, 401);
      }

      context.set('applicationUser', user);
      context.set('applicationIdentity', identity);
      await next();
    },
  );
}
