import { JwtService } from '@nestjs/jwt';
import { verifyRentItEaseAccessToken } from '../../../worker/src/auth/application-access-jwt';

describe('NestJS-to-Worker access JWT compatibility', () => {
  const accessSecret = 'compatibility-access-secret-with-at-least-32-bytes';
  const refreshSecret = 'different-refresh-secret-with-at-least-32-bytes';
  const jwt = new JwtService({ secret: accessSecret });

  it('accepts the access token shape issued by AuthService.generateTokens', async () => {
    const token = await jwt.signAsync(
      { sub: 'rentitease-user-123', email: 'person@example.com' },
      { secret: accessSecret, algorithm: 'HS256', expiresIn: '15m' },
    );

    const now = Math.floor(Date.now() / 1000);
    const identity = await verifyRentItEaseAccessToken(token, {
      secret: accessSecret,
      nowSeconds: now,
    });

    expect(identity).toMatchObject({
      userId: 'rentitease-user-123',
      email: 'person@example.com',
      expiresAt: expect.any(Number),
      issuedAt: expect.any(Number),
    });
    expect(identity.expiresAt - identity.issuedAt).toBe(15 * 60);
  });

  it('rejects a refresh token signed with the separate refresh secret', async () => {
    const token = await jwt.signAsync(
      { sub: 'rentitease-user-123', email: 'person@example.com' },
      { secret: refreshSecret, algorithm: 'HS256', expiresIn: '7d' },
    );

    await expect(
      verifyRentItEaseAccessToken(token, { secret: accessSecret }),
    ).rejects.toThrow();
  });

  it('rejects non-HS256 tokens even when their signature is valid', async () => {
    const token = await jwt.signAsync(
      { sub: 'rentitease-user-123', email: 'person@example.com' },
      { secret: accessSecret, algorithm: 'HS384', expiresIn: '15m' },
    );

    await expect(
      verifyRentItEaseAccessToken(token, { secret: accessSecret }),
    ).rejects.toThrow('Unsupported application access-token header');
  });

  it('rejects expired NestJS-issued access tokens', async () => {
    const token = await jwt.signAsync(
      { sub: 'rentitease-user-123', email: 'person@example.com' },
      { secret: accessSecret, algorithm: 'HS256', expiresIn: -1 },
    );

    await expect(
      verifyRentItEaseAccessToken(token, { secret: accessSecret }),
    ).rejects.toThrow('Application access-token claims are invalid or expired');
  });

  it('requires the shared access secret to meet the Worker minimum', async () => {
    const shortSecret = 'only-sixteen-bytes';
    const token = await new JwtService({ secret: shortSecret }).signAsync(
      { sub: 'rentitease-user-123', email: 'person@example.com' },
      { secret: shortSecret, algorithm: 'HS256', expiresIn: '15m' },
    );

    await expect(
      verifyRentItEaseAccessToken(token, { secret: shortSecret }),
    ).rejects.toThrow('Application access-token secret is missing or invalid');
  });
});
