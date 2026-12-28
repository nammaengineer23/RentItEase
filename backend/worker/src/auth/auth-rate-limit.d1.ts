export interface AuthRateLimitStatement {
  bind(...values: unknown[]): AuthRateLimitStatement;
  first<T>(): Promise<T | null>;
}
export interface AuthRateLimitD1 {
  prepare(sql: string): AuthRateLimitStatement;
}
export interface AuthRateLimitResult {
  allowed: boolean;
  count: number;
  retryAfterSeconds: number;
}
const WINDOW_MS = 60_000;
const DEFAULT_LIMIT = 10;

async function digestKey(route: string, clientIp: string): Promise<string> {
  const bytes = new TextEncoder().encode(`${route}\u0000${clientIp}`);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * Atomic D1 fixed-window limiter. Only a one-way digest of route + trusted IP
 * is persisted. Callers must supply CF-Connecting-IP, never X-Forwarded-For.
 */
export async function consumeAuthRateLimit(
  db: AuthRateLimitD1,
  route: string,
  clientIp: string,
  nowMs = Date.now(),
  limit = DEFAULT_LIMIT,
  windowMs = WINDOW_MS,
): Promise<AuthRateLimitResult> {
  if (!route.trim() || !clientIp.trim() || !Number.isSafeInteger(nowMs) || nowMs < 0 || !Number.isInteger(limit) || limit < 1 || !Number.isSafeInteger(windowMs) || windowMs < 1000 || windowMs > 86_400_000) {
    throw new Error('Invalid authentication rate-limit input');
  }
  const key = await digestKey(route, clientIp);
  const cutoff = nowMs - windowMs;
  const row = await db.prepare(
    `INSERT INTO "AuthRateLimit" ("key", "windowStartedAt", "requestCount", "updatedAt")
     VALUES (?, ?, 1, ?)
     ON CONFLICT("key") DO UPDATE SET
       "windowStartedAt" = CASE WHEN "AuthRateLimit"."windowStartedAt" <= ? THEN excluded."windowStartedAt" ELSE "AuthRateLimit"."windowStartedAt" END,
       "requestCount" = CASE WHEN "AuthRateLimit"."windowStartedAt" <= ? THEN 1 ELSE "AuthRateLimit"."requestCount" + 1 END,
       "updatedAt" = excluded."updatedAt"
     RETURNING "requestCount", "windowStartedAt"`,
  ).bind(key, nowMs, nowMs, cutoff, cutoff).first<{ requestCount: number; windowStartedAt: number }>();
  if (!row || !Number.isInteger(row.requestCount) || row.requestCount < 1) {
    throw new Error('Authentication rate-limit storage returned an invalid result');
  }
  const retryAfterSeconds = Math.max(1, Math.ceil((row.windowStartedAt + windowMs - nowMs) / 1000));
  return { allowed: row.requestCount <= limit, count: row.requestCount, retryAfterSeconds };
}

/** Enforces the fixed-window policy using only Cloudflare's trusted client-IP header. */
export function createAuthRateLimitMiddleware(
  resolveDb: (context: import('hono').Context) => AuthRateLimitD1,
  route: string,
  limit = DEFAULT_LIMIT,
  windowMs = WINDOW_MS,
): import('hono').MiddlewareHandler {
  return async (context, next) => {
    const clientIp = context.req.header('CF-Connecting-IP')?.trim();
    if (!clientIp) {
      return context.json({
        status: 'error',
        error: { code: 'service_unavailable', message: 'Authentication is temporarily unavailable.' },
      }, 503);
    }
    let result: AuthRateLimitResult;
    try {
      result = await consumeAuthRateLimit(resolveDb(context), route, clientIp, Date.now(), limit, windowMs);
    } catch {
      // Never bypass authentication throttling when D1 is unavailable.
      return context.json({
        status: 'error',
        error: { code: 'service_unavailable', message: 'Authentication is temporarily unavailable.' },
      }, 503);
    }
    if (!result.allowed) {
      return context.json({
        status: 'error',
        error: { code: 'rate_limited', message: 'Too many requests. Please try again later.' },
      }, 429, { 'Retry-After': String(result.retryAfterSeconds) });
    }
    await next();
  };
}
