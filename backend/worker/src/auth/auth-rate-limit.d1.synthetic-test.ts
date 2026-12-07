import { consumeAuthRateLimit, createAuthRateLimitMiddleware, type AuthRateLimitD1, type AuthRateLimitStatement } from './auth-rate-limit.d1';
import { Hono } from 'hono';

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`D1 auth rate-limit test failed: ${message}`);
}
class MemoryD1 implements AuthRateLimitD1 {
  readonly rows = new Map<string, { requestCount: number; windowStartedAt: number }>();
  fail = false;
  prepare(_sql: string): AuthRateLimitStatement {
    return {
      bind: (...values: unknown[]) => ({
        bind: () => { throw new Error('Unexpected bind'); },
        first: async <T>() => {
          if (this.fail) throw new Error('simulated D1 outage');
          const [key, now, _updated, cutoff] = values as [string, number, number, number, number];
          const old = this.rows.get(key);
          const row = !old || old.windowStartedAt <= cutoff
            ? { requestCount: 1, windowStartedAt: now }
            : { requestCount: old.requestCount + 1, windowStartedAt: old.windowStartedAt };
          this.rows.set(key, row);
          return row as T;
        },
      }),
      first: async <T>() => null as T | null,
    } as AuthRateLimitStatement;
  }
}
export async function runAuthRateLimitSyntheticTests(): Promise<Record<string, boolean>> {
  const db = new MemoryD1();
  const now = 1_800_000_000_000;
  const first = await consumeAuthRateLimit(db, '/auth/login', '203.0.113.10', now);
  assert(first.allowed && first.count === 1, 'first request allowed');
  let last = first;
  for (let i = 0; i < 9; i++) last = await consumeAuthRateLimit(db, '/auth/login', '203.0.113.10', now + i + 1);
  assert(last.allowed && last.count === 10, 'tenth request allowed');
  const blocked = await consumeAuthRateLimit(db, '/auth/login', '203.0.113.10', now + 20);
  assert(!blocked.allowed && blocked.count === 11, 'eleventh request blocked');
  const isolated = await consumeAuthRateLimit(db, '/auth/login', '203.0.113.11', now + 20);
  assert(isolated.allowed && isolated.count === 1, 'client IP isolation');
  const otherRoute = await consumeAuthRateLimit(db, '/auth/refresh', '203.0.113.10', now + 20);
  assert(otherRoute.allowed && otherRoute.count === 1, 'route isolation');
  const reset = await consumeAuthRateLimit(db, '/auth/login', '203.0.113.10', now + 60_001);
  assert(reset.allowed && reset.count === 1, 'expired window resets');
  assert(![...db.rows.keys()].some((key) => key.includes('203.0.113.10')), 'raw IP is not stored');
  db.fail = true;
  let failedClosed = false;
  try { await consumeAuthRateLimit(db, '/auth/login', '203.0.113.12', now); } catch { failedClosed = true; }
  assert(failedClosed, 'D1 failure propagates for fail-closed route behavior');

  db.fail = false;
  const app = new Hono();
  app.use('/login', createAuthRateLimitMiddleware(() => db, '/auth/login'));
  app.post('/login', (context) => context.json({ status: 'ok' }));
  const headers = { 'CF-Connecting-IP': '203.0.113.20' };
  let allowedCount = 0;
  for (let i = 0; i < 10; i++) {
    const response = await app.request('/login', { method: 'POST', headers });
    if (response.status === 200) allowedCount++;
  }
  const limitedResponse = await app.request('/login', { method: 'POST', headers });
  assert(allowedCount === 10 && limitedResponse.status === 429, 'middleware blocks the eleventh request');
  assert(Boolean(limitedResponse.headers.get('Retry-After')), 'middleware returns Retry-After');
  const missingIp = await app.request('/login', { method: 'POST' });
  assert(missingIp.status === 503, 'missing trusted Cloudflare IP fails closed');
  db.fail = true;
  const unavailable = await app.request('/login', {
    method: 'POST',
    headers: { 'CF-Connecting-IP': '203.0.113.21' },
  });
  assert(unavailable.status === 503, 'middleware fails closed on D1 outage');

  db.fail = false;
  const refreshApp = new Hono();
  refreshApp.use('/refresh', createAuthRateLimitMiddleware(() => db, '/auth/refresh', 20));
  refreshApp.post('/refresh', (context) => context.json({ status: 'ok' }));
  let refreshAllowed = 0;
  for (let i = 0; i < 20; i++) {
    const response = await refreshApp.request('/refresh', {
      method: 'POST',
      headers: { 'CF-Connecting-IP': '203.0.113.22' },
    });
    if (response.status === 200) refreshAllowed++;
  }
  const refreshBlocked = await refreshApp.request('/refresh', {
    method: 'POST',
    headers: { 'CF-Connecting-IP': '203.0.113.22' },
  });
  assert(refreshAllowed === 20 && refreshBlocked.status === 429, 'refresh route permits 20 then blocks');

  const otpApp = new Hono();
  // Register every route before the first request; Hono finalizes its matcher
  // when dispatch begins and rejects subsequent route registration.
  otpApp.use('/otp/request', createAuthRateLimitMiddleware(() => db, '/auth/register/email-otp/request', 3, 600_000));
  otpApp.post('/otp/request', (context) => context.json({ status: 'ok' }));
  otpApp.use('/otp/verify', createAuthRateLimitMiddleware(() => db, '/auth/register/email-otp/verify', 5, 600_000));
  otpApp.post('/otp/verify', (context) => context.json({ status: 'ok' }));
  let otpRequestAllowed = 0;
  for (let i = 0; i < 3; i++) {
    const response = await otpApp.request('/otp/request', {
      method: 'POST', headers: { 'CF-Connecting-IP': '203.0.113.23' },
    });
    if (response.status === 200) otpRequestAllowed++;
  }
  const otpRequestBlocked = await otpApp.request('/otp/request', {
    method: 'POST', headers: { 'CF-Connecting-IP': '203.0.113.23' },
  });
  assert(otpRequestAllowed === 3 && otpRequestBlocked.status === 429, 'email OTP request permits 3 per ten minutes');

  let otpVerifyAllowed = 0;
  for (let i = 0; i < 5; i++) {
    const response = await otpApp.request('/otp/verify', {
      method: 'POST', headers: { 'CF-Connecting-IP': '203.0.113.24' },
    });
    if (response.status === 200) otpVerifyAllowed++;
  }
  const otpVerifyBlocked = await otpApp.request('/otp/verify', {
    method: 'POST', headers: { 'CF-Connecting-IP': '203.0.113.24' },
  });
  assert(otpVerifyAllowed === 5 && otpVerifyBlocked.status === 429, 'email OTP verify permits 5 per ten minutes');

  const phoneLoginApp = new Hono();
  phoneLoginApp.use('/phone-login', createAuthRateLimitMiddleware(() => db, '/auth/login/phone-otp', 10));
  phoneLoginApp.post('/phone-login', (context) => context.json({ status: 'ok' }));
  let phoneLoginAllowed = 0;
  for (let i = 0; i < 10; i++) {
    const response = await phoneLoginApp.request('/phone-login', {
      method: 'POST', headers: { 'CF-Connecting-IP': '203.0.113.25' },
    });
    if (response.status === 200) phoneLoginAllowed++;
  }
  const phoneLoginBlocked = await phoneLoginApp.request('/phone-login', {
    method: 'POST', headers: { 'CF-Connecting-IP': '203.0.113.25' },
  });
  assert(phoneLoginAllowed === 10 && phoneLoginBlocked.status === 429, 'Firebase phone login permits 10 per minute');
  return {
    firstRequestAllowed: true,
    tenthRequestAllowed: true,
    eleventhRequestBlocked: true,
    perIpIsolation: true,
    perRouteIsolation: true,
    expiredWindowReset: true,
    rawIpNotPersisted: true,
    storageFailurePropagates: true,
    middlewareEnforcesEleventhRequest: true,
    middlewareReturnsRetryAfter: true,
    missingTrustedIpFailsClosed: true,
    middlewareD1OutageFailsClosed: true,
    refreshRouteTwentyPerMinute: true,
    emailOtpRequestThreePerTenMinutes: true,
    emailOtpVerifyFivePerTenMinutes: true,
    firebasePhoneLoginTenPerMinute: true,
  };
}
