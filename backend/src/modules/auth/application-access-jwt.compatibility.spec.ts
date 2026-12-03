import { JwtService } from '@nestjs/jwt';

describe('NestJS access JWT contract consumed by the Worker verifier', () => {
  const accessSecret = 'compatibility-access-secret-with-at-least-32-bytes';
  const refreshSecret = 'different-refresh-secret-with-at-least-32-bytes';
  const jwt = new JwtService({ secret: accessSecret });

  it('issues an HS256 access token with the Worker-required subject and email claims', async () => {
    const token = await jwt.signAsync(
      { sub: 'rentitease-user-123', email: 'person@example.com' },
      { secret: accessSecret, algorithm: 'HS256', expiresIn: '15m' },
    );

    const claims = await jwt.verifyAsync<{
      sub: string;
      email: string;
      iat: number;
      exp: number;
    }>(token, {
      secret: accessSecret,
      algorithms: ['HS256'],
    });

    expect(claims).toMatchObject({
      sub: 'rentitease-user-123',
      email: 'person@example.com',
      iat: expect.any(Number),
      exp: expect.any(Number),
    });
    expect(claims.exp - claims.iat).toBe(15 * 60);
  });

  it('rejects a refresh token signed with the separate refresh secret', async () => {
    const refreshToken = await jwt.signAsync(
      { sub: 'rentitease-user-123', email: 'person@example.com' },
      { secret: refreshSecret, algorithm: 'HS256', expiresIn: '7d' },
    );

    await expect(jwt.verifyAsync(refreshToken, {
      secret: accessSecret,
      algorithms: ['HS256'],
    })).rejects.toThrow();
  });

  it('rejects non-HS256 tokens even when their signature is valid', async () => {
    const token = await jwt.signAsync(
      { sub: 'rentitease-user-123', email: 'person@example.com' },
      { secret: accessSecret, algorithm: 'HS384', expiresIn: '15m' },
    );

    await expect(jwt.verifyAsync(token, {
      secret: accessSecret,
      algorithms: ['HS256'],
    })).rejects.toThrow();
  });

  it('rejects expired access tokens', async () => {
    const token = await jwt.signAsync(
      { sub: 'rentitease-user-123', email: 'person@example.com' },
      { secret: accessSecret, algorithm: 'HS256', expiresIn: -1 },
    );

    await expect(jwt.verifyAsync(token, {
      secret: accessSecret,
      algorithms: ['HS256'],
    })).rejects.toThrow();
  });
});
