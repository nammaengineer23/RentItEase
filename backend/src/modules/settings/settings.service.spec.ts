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


describe('SettingsService account deletion media cleanup', () => {
  const makeTransaction = () => ({
    userDevice: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
    refreshToken: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
    otpCode: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
    passwordResetToken: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
    notification: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
    favorite: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
    appFeedback: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
    review: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
    userSettings: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
    message: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
    socialMarketingConsent: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
    user: { update: jest.fn().mockResolvedValue({}) },
  });

  const runDeletion = async (photoUrl: string | null) => {
    const tx = makeTransaction();
    const storage = {
      deleteImage: jest.fn().mockResolvedValue(true),
      deleteProfileImage: jest.fn().mockResolvedValue(true),
    };
    const prisma: any = {
      user: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'user-1',
          role: 'USER',
          email: 'user@example.com',
          photoUrl,
        }),
      },
      property: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      $transaction: jest.fn(async (callback: any) => callback(tx)),
    };
    const service = new SettingsService(prisma, storage as any);

    await expect(service.deleteAccount('user-1')).resolves.toMatchObject({
      message: 'Account deleted successfully. Personal account data was anonymized and active sessions were revoked.',
    });

    return { storage, tx, prisma };
  };

  it('deletes the stored profile image only after account anonymization succeeds', async () => {
    const { storage, tx } = await runDeletion(
      'profile-images/user-1/avatar.webp',
    );

    expect(tx.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'user-1' },
        data: expect.objectContaining({ photoUrl: null }),
      }),
    );
    expect(storage.deleteProfileImage).toHaveBeenCalledWith(
      'user-1',
      'profile-images/user-1/avatar.webp',
    );
  });

  it('does not pass an external Google photo URL to storage deletion', async () => {
    const { storage } = await runDeletion(
      'https://lh3.googleusercontent.com/profile-photo',
    );

    expect(storage.deleteProfileImage).not.toHaveBeenCalled();
  });

  it('does not delete a profile object belonging to another user', async () => {
    const { storage } = await runDeletion(
      'profile-images/another-user/avatar.webp',
    );

    expect(storage.deleteProfileImage).not.toHaveBeenCalled();
  });
});
