import { NotFoundException, UnauthorizedException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { SettingsService } from './settings.service';

describe('SettingsService password security', () => {
  let service: SettingsService;
  let prisma: any;
  let tx: any;

  beforeEach(() => {
    tx = {
      user: {
        update: jest.fn().mockResolvedValue({}),
      },
      refreshToken: {
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };

    prisma = {
      user: {
        findUnique: jest.fn(),
      },
      $transaction: jest.fn(async (callback: any) => callback(tx)),
    };

    service = new SettingsService(prisma, {} as any);
  });

  it('changes the password and revokes all refresh sessions atomically', async () => {
    const oldHash = await bcrypt.hash('OldPassword123!', 4);
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      passwordHash: oldHash,
    });

    await expect(
      service.changePassword('user-1', {
        currentPassword: 'OldPassword123!',
        newPassword: 'NewPassword123!',
      } as any),
    ).resolves.toEqual({
      message: 'Password changed successfully',
    });

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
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

  it('rejects a missing user', async () => {
    prisma.user.findUnique.mockResolvedValue(null);

    await expect(
      service.changePassword('missing-user', {
        currentPassword: 'OldPassword123!',
        newPassword: 'NewPassword123!',
      } as any),
    ).rejects.toBeInstanceOf(NotFoundException);

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects Google-only accounts without a password hash', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      passwordHash: '',
    });

    await expect(
      service.changePassword('user-1', {
        currentPassword: 'anything',
        newPassword: 'NewPassword123!',
      } as any),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects an incorrect current password', async () => {
    const oldHash = await bcrypt.hash('OldPassword123!', 4);
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      passwordHash: oldHash,
    });

    await expect(
      service.changePassword('user-1', {
        currentPassword: 'WrongPassword123!',
        newPassword: 'NewPassword123!',
      } as any),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('propagates transaction failures without reporting success', async () => {
    const oldHash = await bcrypt.hash('OldPassword123!', 4);
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      passwordHash: oldHash,
    });
    prisma.$transaction.mockRejectedValue(
      new Error('Simulated transaction failure'),
    );

    await expect(
      service.changePassword('user-1', {
        currentPassword: 'OldPassword123!',
        newPassword: 'NewPassword123!',
      } as any),
    ).rejects.toThrow('Simulated transaction failure');
  });
});
