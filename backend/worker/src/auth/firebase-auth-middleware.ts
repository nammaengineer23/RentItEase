import { createMiddleware } from 'hono/factory';
import type { MiddlewareHandler } from 'hono';
import type { CanonicalFirebaseUser } from './canonical-user';
import { resolveCanonicalFirebaseUser } from './canonical-user';
import type { FirebaseIdentity, FirebaseTokenVerifierOptions } from './firebase-id-token';
import { verifyFirebaseIdToken } from './firebase-id-token';

export interface FirebaseAuthBindings {
  FIREBASE_PROJECT_ID?: string;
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
  fetcher?: typeof fetch;
}

export function extractBearerToken(authorization: string | undefined): string | null {
  if (typeof authorization !== 'string') return null;
  const match = /^Bearer ([^\s]+)$/i.exec(authorization);
  return match?.[1] ?? null;
}

/**
 * Strict Firebase bearer authentication. This establishes an active canonical
 * account in request context; resource authorization must still be performed
 * by each handler before reading or signing private property media.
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
    if (!projectId) {
      return context.json({ status: 'unavailable', error: 'Firebase authentication is not configured' }, 503);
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
