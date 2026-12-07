import { consumeAuthRateLimit, type AuthRateLimitD1, type AuthRateLimitStatement } from './auth-rate-limit.d1';

interface IntegrationStatement extends AuthRateLimitStatement {
  run(): Promise<{ success: boolean; meta: { changes: number } }>;
}
interface IntegrationD1 extends AuthRateLimitD1 {
  prepare(sql: string): IntegrationStatement;
}

/** Exercises the actual SQLite/D1 UPSERT + RETURNING behavior after migrations. */
export async function runD1AuthRateLimitIntegrationTests(db: IntegrationD1): Promise<Record<string, boolean>> {
  const suffix = crypto.randomUUID();
  const route = `/auth/login-integration-${suffix}`;
  const ip = '198.51.100.10';
  const now = 1_800_000_000_000;
  const checks: Record<string, boolean> = {};
  try {
    const first = await consumeAuthRateLimit(db, route, ip, now);
    checks.realD1FirstRequestAllowed = first.allowed && first.count === 1;
    let tenth = first;
    for (let i = 1; i < 10; i++) tenth = await consumeAuthRateLimit(db, route, ip, now + i);
    checks.realD1TenthRequestAllowed = tenth.allowed && tenth.count === 10;
    const eleventh = await consumeAuthRateLimit(db, route, ip, now + 10);
    checks.realD1EleventhRequestBlocked = !eleventh.allowed && eleventh.count === 11;
    const isolated = await consumeAuthRateLimit(db, route, '198.51.100.11', now + 10);
    checks.realD1ClientIsolation = isolated.allowed && isolated.count === 1;
    const reset = await consumeAuthRateLimit(db, route, ip, now + 60_001);
    checks.realD1WindowReset = reset.allowed && reset.count === 1;
    const stored = await db.prepare('SELECT "key", "windowStartedAt", "requestCount" FROM "AuthRateLimit" WHERE "key" = ?')
      .bind(await (async () => {
        const bytes = new TextEncoder().encode(`${route}\u0000${ip}`);
        const digest = await crypto.subtle.digest('SHA-256', bytes);
        return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
      })()).first<{ key: string; windowStartedAt: number; requestCount: number }>();
    checks.realD1StoresDigestOnly = Boolean(stored?.key && !stored.key.includes(ip));
    checks.realD1PersistsCurrentWindow = stored?.windowStartedAt === now + 60_001 && stored.requestCount === 1;
    if (Object.values(checks).some((value) => value !== true)) {
      throw new Error('One or more real D1 auth rate-limit checks failed');
    }
    return checks;
  } finally {
    const bytes = new TextEncoder().encode(`${route}\u0000${ip}`);
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    const key = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
    await db.prepare('DELETE FROM "AuthRateLimit" WHERE "key" = ?').bind(key).run().catch(() => undefined);
    const isolatedBytes = new TextEncoder().encode(route + String.fromCharCode(0) + '198.51.100.11');
    const isolatedDigest = await crypto.subtle.digest('SHA-256', isolatedBytes);
    const isolatedKey = Array.from(new Uint8Array(isolatedDigest), (b) => b.toString(16).padStart(2, '0')).join('');
    await db.prepare('DELETE FROM "AuthRateLimit" WHERE "key" = ?').bind(isolatedKey).run().catch(() => undefined);
  }
}
