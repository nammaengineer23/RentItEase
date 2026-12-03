import { JwtService } from '@nestjs/jwt';

describe('NestJS refresh JWT contract', () => {
  const accessSecret = 'compatibility-access-secret-with-at-least-32-bytes';
  const refreshSecret = 'compatibility-refresh-secret-with-at-least-32-bytes';
  const jwt = new JwtService();

  it('issues and verifies a seven-day HS256 refresh token with the separate refresh secret', async () => {
    const token = await jwt.signAsync(
      { sub: 'rentitease-user-123', email: 'person@example.com' },
      { secret: refreshSecret, algorithm: 'HS256', expiresIn: '7d' },
    );

    const claims = await jwt.verifyAsync<{
      sub: string;
      email: string;
      iat: number;
      exp: number;
    }>(token, {
      secret: refreshSecret,
      algorithms: ['HS256'],
    });

    expect(claims).toMatchObject({
      sub: 'rentitease-user-123',
      email: 'person@example.com',
      iat: expect.any(Number),
      exp: expect.any(Number),
    });
    expect(claims.exp - claims.iat).toBe(7 * 24 * 60 * 60);
  });

  it('rejects an access token signed with the separate access secret', async () => {
    const accessToken = await jwt.signAsync(
      { sub: 'rentitease-user-123', email: 'person@example.com' },
      { secret: accessSecret, algorithm: 'HS256', expiresIn: '15m' },
    );

    await expect(jwt.verifyAsync(accessToken, {
      secret: refreshSecret,
      algorithms: ['HS256'],
    })).rejects.toThrow();
  });

  it('rejects correctly signed tokens using algorithms other than HS256', async () => {
    const token = await jwt.signAsync(
      { sub: 'rentitease-user-123', email: 'person@example.com' },
      { secret: refreshSecret, algorithm: 'HS384', expiresIn: '7d' },
    );

    await expect(jwt.verifyAsync(token, {
      secret: refreshSecret,
      algorithms: ['HS256'],
    })).rejects.toThrow();
  });

  it('rejects expired refresh tokens', async () => {
    const token = await jwt.signAsync(
      { sub: 'rentitease-user-123', email: 'person@example.com' },
      { secret: refreshSecret, algorithm: 'HS256', expiresIn: -1 },
    );

    await expect(jwt.verifyAsync(token, {
      secret: refreshSecret,
      algorithms: ['HS256'],
    })).rejects.toThrow();
  });
});
