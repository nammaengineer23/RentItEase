import * as crypto from 'crypto';
import { UnauthorizedException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { AuthService } from './auth.service';

const configService = {
  getOrThrow: (key: string) => {
    if (key === 'JWT_ACCESS_SECRET') return 'test-access-secret';
    if (key === 'JWT_REFRESH_SECRET') return 'test-refresh-secret';
    throw new Error(`Missing test config: ${key}`);
  },
  get: (_key: string, defaultValue?: unknown) => defaultValue,
} as any;

describe('AuthService password and refresh-token security', () => {
  let service: AuthService;
  let tx: any;
  let prisma: any;
  let jwtService: any;

  beforeEach(() => {
    tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'user-1' }]),
      user: {
        findUnique: jest.fn(),
        update: jest.fn().mockResolvedValue({}),
      },
      refreshToken: {
        findMany: jest.fn().mockResolvedValue([]),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
        create: jest.fn().mockResolvedValue({ id: 'new-refresh' }),
      },
      passwordResetToken: {
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };

    prisma = {
      user: {
        findUnique: jest.fn(),
      },
      passwordResetToken: {
        findUnique: jest.fn(),
      },
      $transaction: jest.fn(async (callback: any) => callback(tx)),
    };

    jwtService = {
      verifyAsync: jest.fn(),
      signAsync: jest.fn(),
    };

    service = new AuthService(
      prisma,
      jwtService,
      {} as any,
      {} as any,
      {} as any,

      configService,
    );
  });

  it('consumes a reset token by its SHA-256 digest, changes the password and revokes sessions atomically', async () => {
    const rawToken = 'valid-reset-token';
    const tokenHash = crypto
      .createHash('sha256')
      .update(rawToken)
      .digest('hex');
    const resetToken = {
      id: 'reset-1',
      userId: 'user-1',
      expiresAt: new Date(Date.now() + 60_000),
    };

    prisma.passwordResetToken.findUnique.mockResolvedValue(resetToken);

    await expect(
      service.resetPassword({
        token: rawToken,
        password: 'NewPassword123!',
      } as any),
    ).resolves.toEqual({
      success: true,
      message: 'Password reset successfully.',
    });

    expect(prisma.passwordResetToken.findUnique).toHaveBeenCalledWith({
      where: { token: tokenHash },
      select: { id: true, userId: true, expiresAt: true },
    });
    expect(tokenHash).not.toBe(rawToken);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(tx.passwordResetToken.deleteMany).toHaveBeenCalledWith({
      where: {
        id: 'reset-1',
        token: tokenHash,
        expiresAt: { gt: expect.any(Date) },
      },
    });
    expect(tx.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'user-1' },
        data: { passwordHash: expect.any(String) },
      }),
    );
    expect(tx.refreshToken.deleteMany).toHaveBeenCalledWith({
      where: { userId: 'user-1' },
    });
  });

  it('does not update the password if the reset token was already consumed', async () => {
    prisma.passwordResetToken.findUnique.mockResolvedValue({
      id: 'reset-1',
      userId: 'user-1',
      expiresAt: new Date(Date.now() + 60_000),
    });
    tx.passwordResetToken.deleteMany.mockResolvedValue({ count: 0 });

    await expect(
      service.resetPassword({
        token: 'replayed-token',
        password: 'NewPassword123!',
      } as any),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    expect(tx.user.update).not.toHaveBeenCalled();
    expect(tx.refreshToken.deleteMany).not.toHaveBeenCalled();
  });

  it('rejects an expired reset token before starting a transaction', async () => {
    prisma.passwordResetToken.findUnique.mockResolvedValue({
      id: 'reset-1',
      userId: 'user-1',
      expiresAt: new Date(Date.now() - 60_000),
    });

    await expect(
      service.resetPassword({
        token: 'expired-token',
        password: 'NewPassword123!',
      } as any),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('changes a password and revokes all refresh tokens in one transaction', async () => {
    const oldHash = await bcrypt.hash('OldPassword123!', 4);
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      passwordHash: oldHash,
    });

    await expect(
      service.changePassword('user-1', {
        oldPassword: 'OldPassword123!',
        newPassword: 'NewPassword123!',
      } as any),
    ).resolves.toMatchObject({ success: true });

    expect(tx.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'user-1' },
        data: { passwordHash: expect.any(String) },
      }),
    );
    expect(tx.refreshToken.deleteMany).toHaveBeenCalledWith({
      where: { userId: 'user-1' },
    });
  });

  it('rejects password changes for Google-only accounts', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      passwordHash: '',
    });

    await expect(
      service.changePassword('user-1', {
        oldPassword: 'anything',
        newPassword: 'NewPassword123!',
      } as any),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects an incorrect current password without changing anything', async () => {
    const oldHash = await bcrypt.hash('OldPassword123!', 4);
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      passwordHash: oldHash,
    });

    await expect(
      service.changePassword('user-1', {
        oldPassword: 'WrongPassword123!',
        newPassword: 'NewPassword123!',
      } as any),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rotates a refresh token using the current database email', async () => {
    const storedHash = await bcrypt.hash('valid-refresh-token', 4);

    jwtService.verifyAsync.mockResolvedValue({
      sub: 'user-1',
      email: 'old@example.com',
    });
    jwtService.signAsync
      .mockResolvedValueOnce('new-access-token')
      .mockResolvedValueOnce('new-refresh-token');

    tx.user.findUnique.mockResolvedValue({
      id: 'user-1',
      email: 'current@example.com',
      isActive: true,
      deletedAt: null,
    });
    tx.refreshToken.findMany.mockResolvedValue([
      {
        id: 'refresh-1',
        userId: 'user-1',
        hashedToken: storedHash,
        expiresAt: new Date(Date.now() + 60_000),
      },
    ]);

    const result = await service.refreshToken('valid-refresh-token');

    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
    expect(tx.user.findUnique).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      select: {
        id: true,
        email: true,
        isActive: true,
        deletedAt: true,
      },
    });
    expect(tx.refreshToken.deleteMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: 'refresh-1',
          userId: 'user-1',
        }),
      }),
    );
    expect(jwtService.signAsync).toHaveBeenNthCalledWith(
      1,
      { sub: 'user-1', email: 'current@example.com' },
      expect.any(Object),
    );
    expect(tx.refreshToken.create).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({
      success: true,
      accessToken: 'new-access-token',
      refreshToken: 'new-refresh-token',
    });
  });

  it.each([
    ['inactive', { isActive: false, deletedAt: null }],
    ['soft-deleted', { isActive: true, deletedAt: new Date() }],
  ])('rejects refresh for a %s account', async (_label, status) => {
    jwtService.verifyAsync.mockResolvedValue({ sub: 'user-1' });
    tx.user.findUnique.mockResolvedValue({
      id: 'user-1',
      email: 'person@example.com',
      ...status,
    });

    await expect(
      service.refreshToken('valid-refresh-token'),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    expect(tx.refreshToken.findMany).not.toHaveBeenCalled();
    expect(tx.refreshToken.create).not.toHaveBeenCalled();
  });

  it('rejects refresh if the token cannot be consumed exactly once', async () => {
    const storedHash = await bcrypt.hash('valid-refresh-token', 4);

    jwtService.verifyAsync.mockResolvedValue({ sub: 'user-1' });
    tx.user.findUnique.mockResolvedValue({
      id: 'user-1',
      email: 'person@example.com',
      isActive: true,
      deletedAt: null,
    });
    tx.refreshToken.findMany.mockResolvedValue([
      {
        id: 'refresh-1',
        userId: 'user-1',
        hashedToken: storedHash,
        expiresAt: new Date(Date.now() + 60_000),
      },
    ]);
    tx.refreshToken.deleteMany.mockResolvedValue({ count: 0 });

    await expect(
      service.refreshToken('valid-refresh-token'),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    expect(tx.refreshToken.create).not.toHaveBeenCalled();
  });
});
