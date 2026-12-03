import { createMiddleware } from 'hono/factory';
import type { MiddlewareHandler } from 'hono';
import type { CanonicalFirebaseUser } from './canonical-user';
import { resolveCanonicalFirebaseUser } from './canonical-user';
import type { FirebaseIdentity, FirebaseTokenVerifierOptions } from './firebase-id-token';
import { verifyFirebaseIdToken } from './firebase-id-token';
import { checkFirebaseAccountStatus, FirebaseAccountStatusUnavailableError } from './firebase-account-status';

export interface FirebaseAuthBindings {
  FIREBASE_PROJECT_ID?: string;
  FIREBASE_WEB_API_KEY?: string;
}

export interface FirebaseAuthVariables {
  canonicalUser: CanonicalFirebaseUser;
  firebaseIdentity: FirebaseIdentity;
}

export interface FirebaseAuthDependencies<Bindings extends FirebaseAuthBindings> {
  resolveUser: (
    firebaseUid: string,
    bindings: Bindings,
  ) => Promise<CanonicalFirebaseUser | null>;
  verifyToken?: (
    token: string,
    options: FirebaseTokenVerifierOptions,
  ) => Promise<FirebaseIdentity>;
  checkAccountStatus?: (
    token: string,
    identity: FirebaseIdentity,
    apiKey: string,
    bindings: Bindings,
  ) => Promise<boolean>;
  fetcher?: typeof fetch;
}

export function extractBearerToken(authorization: string | undefined): string | null {
  if (typeof authorization !== 'string') return null;
  const match = /^Bearer ([^\s]+)$/i.exec(authorization);
  return match?.[1] ?? null;
}

/**
 * Strict Firebase bearer authentication. Checks the Firebase account's current
 * disabled/revocation state before resolving the active canonical account.
 * Resource authorization remains the responsibility of each handler.
 */
export function createFirebaseAuthMiddleware<
  Bindings extends FirebaseAuthBindings,
>(
  dependencies: FirebaseAuthDependencies<Bindings>,
): MiddlewareHandler<{
  Bindings: Bindings;
  Variables: FirebaseAuthVariables;
}> {
  return createMiddleware<{
    Bindings: Bindings;
    Variables: FirebaseAuthVariables;
  }>(async (context, next) => {
    const token = extractBearerToken(context.req.header('Authorization'));
    if (!token) {
      return context.json({ status: 'unauthorized', error: 'Bearer token required' }, 401);
    }

    const projectId = context.env.FIREBASE_PROJECT_ID;
    const apiKey = context.env.FIREBASE_WEB_API_KEY;
    if (!projectId || !apiKey) {
      return context.json({ status: 'unavailable', error: 'Firebase authentication is not fully configured' }, 503);
    }

    let identity: FirebaseIdentity;
    try {
      identity = await (dependencies.verifyToken ?? verifyFirebaseIdToken)(token, {
        projectId,
        ...(dependencies.fetcher ? { fetcher: dependencies.fetcher } : {}),
      });
    } catch {
      return context.json({ status: 'unauthorized', error: 'Invalid Firebase ID token' }, 401);
    }

    let accountActive: boolean;
    try {
      accountActive = await (dependencies.checkAccountStatus ?? ((idToken, verifiedIdentity, key) =>
        checkFirebaseAccountStatus(idToken, verifiedIdentity.uid, verifiedIdentity.authTime, {
          apiKey: key,
          ...(dependencies.fetcher ? { fetcher: dependencies.fetcher } : {}),
        })))(token, identity, apiKey, context.env);
    } catch (error) {
      if (error instanceof FirebaseAccountStatusUnavailableError) {
        return context.json({ status: 'unavailable', error: 'Firebase account status could not be checked' }, 503);
      }
      return context.json({ status: 'unavailable', error: 'Firebase account status could not be checked' }, 503);
    }
    if (!accountActive) {
      return context.json({ status: 'unauthorized', error: 'Firebase account is disabled or token is revoked' }, 401);
    }

    let user: CanonicalFirebaseUser | null;
    try {
      user = await dependencies.resolveUser(identity.uid, context.env);
    } catch {
      return context.json({ status: 'unavailable', error: 'Account lookup unavailable' }, 503);
    }
    if (!user) {
      return context.json({ status: 'unauthorized', error: 'Canonical account is unavailable' }, 401);
    }

    context.set('canonicalUser', user);
    context.set('firebaseIdentity', identity);
    await next();
  });
}

/** Convenience resolver for Prisma-compatible canonical User stores. */
export const resolveFirebaseUserFromStore = resolveCanonicalFirebaseUser;
