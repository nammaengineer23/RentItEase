import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { UserAwareThrottlerGuard } from './user-aware-throttler.guard';

describe('UserAwareThrottlerGuard', () => {
  let guard: UserAwareThrottlerGuard;
  let jwtService: { verifyAsync: jest.Mock };
  let configService: { getOrThrow: jest.Mock };

  const getTracker = (request: Record<string, any>) =>
    (guard as any).getTracker(request);

  beforeEach(() => {
    jwtService = {
      verifyAsync: jest.fn(),
    };

    configService = {
      getOrThrow: jest.fn().mockReturnValue('test-access-secret'),
    };

    const storage = {
      increment: jest.fn(),
    };

    guard = new UserAwareThrottlerGuard(
      [] as any,
      storage as any,
      {} as Reflector,
      jwtService as unknown as JwtService,
      configService as unknown as ConfigService,
    );
  });

  it('uses the verified JWT subject as the tracker', async () => {
    jwtService.verifyAsync.mockResolvedValue({ sub: 'user-123' });

    const tracker = await getTracker({
      ip: '192.0.2.1',
      headers: {
        authorization: 'Bearer valid-token',
      },
    });

    expect(tracker).toBe('user:user-123');
    expect(jwtService.verifyAsync).toHaveBeenCalledWith(
      'valid-token',
      { secret: 'test-access-secret' },
    );
  });

  it('uses the same tracker for the same user across different IPs', async () => {
    jwtService.verifyAsync.mockResolvedValue({ sub: 'user-123' });

    const first = await getTracker({
      ip: '192.0.2.1',
      headers: { authorization: 'Bearer token-one' },
    });

    const second = await getTracker({
      ip: '198.51.100.5',
      headers: { authorization: 'Bearer token-two' },
    });

    expect(first).toBe(second);
  });

  it('uses separate trackers for different authenticated users', async () => {
    jwtService.verifyAsync
      .mockResolvedValueOnce({ sub: 'user-123' })
      .mockResolvedValueOnce({ sub: 'user-456' });

    const first = await getTracker({
      ip: '192.0.2.1',
      headers: { authorization: 'Bearer token-one' },
    });

    const second = await getTracker({
      ip: '192.0.2.1',
      headers: { authorization: 'Bearer token-two' },
    });

    expect(first).toBe('user:user-123');
    expect(second).toBe('user:user-456');
  });

  it('uses IP fallback when no authorization header exists', async () => {
    const tracker = await getTracker({
      ip: '192.0.2.10',
      headers: {},
    });

    expect(tracker).toBe('ip:192.0.2.10');
    expect(jwtService.verifyAsync).not.toHaveBeenCalled();
  });

  it('uses IP fallback for an invalid or expired token', async () => {
    jwtService.verifyAsync.mockRejectedValue(new Error('invalid token'));

    const tracker = await getTracker({
      ip: '192.0.2.20',
      headers: {
        authorization: 'Bearer expired-token',
      },
    });

    expect(tracker).toBe('ip:192.0.2.20');
  });

  it('uses IP fallback for malformed authorization headers', async () => {
    const tracker = await getTracker({
      ip: '192.0.2.30',
      headers: {
        authorization: 'Basic invalid',
      },
    });

    expect(tracker).toBe('ip:192.0.2.30');
    expect(jwtService.verifyAsync).not.toHaveBeenCalled();
  });

  it('does not let X-Device-ID change an authenticated user tracker', async () => {
    jwtService.verifyAsync.mockResolvedValue({ sub: 'user-123' });

    const first = await getTracker({
      ip: '192.0.2.1',
      headers: {
        authorization: 'Bearer valid-token',
        'x-device-id': 'device-one',
      },
    });

    const second = await getTracker({
      ip: '192.0.2.1',
      headers: {
        authorization: 'Bearer valid-token',
        'x-device-id': 'device-two',
      },
    });

    expect(first).toBe('user:user-123');
    expect(second).toBe(first);
  });

  it('uses IP fallback if a verified token has no subject', async () => {
    jwtService.verifyAsync.mockResolvedValue({ email: 'person@example.com' });

    const tracker = await getTracker({
      ip: '192.0.2.40',
      headers: {
        authorization: 'Bearer token-without-sub',
      },
    });

    expect(tracker).toBe('ip:192.0.2.40');
  });
});
