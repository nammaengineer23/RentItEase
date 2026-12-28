import { createMiddleware } from 'hono/factory';
import type { MiddlewareHandler } from 'hono';

export interface RequestIdVariables {
  requestId: string;
}

export interface RequestIdDependencies {
  createId?: () => string;
}

/**
 * Assigns a server-generated correlation ID to every request.
 * Incoming X-Request-ID is deliberately not trusted or reflected.
 */
export function createRequestIdMiddleware(
  dependencies: RequestIdDependencies = {},
): MiddlewareHandler<{ Variables: RequestIdVariables }> {
  const createId = dependencies.createId ?? (() => crypto.randomUUID());
  return createMiddleware<{ Variables: RequestIdVariables }>(async (context, next) => {
    const requestId = createId();
    context.set('requestId', requestId);
    await next();
    context.header('X-Request-ID', requestId);
  });
}
