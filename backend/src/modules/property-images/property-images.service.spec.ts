import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { UserRole } from '@prisma/client';

import { PropertyImagesService } from './property-images.service';
import { ImageFileValidator } from '../../common/validators/image-file.validator';

describe('PropertyImagesService video tours', () => {
  const property = {
    findUnique: jest.fn(),
    update: jest.fn(),
  };
  const prisma = { property } as any;
  const storage = {
    uploadImage: jest.fn(),
    uploadVideo: jest.fn(),
    deleteImage: jest.fn(),
    getPublicMediaDownloadUrl: jest.fn(),
  } as any;

  let service: PropertyImagesService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new PropertyImagesService(prisma, storage);
  });

  function videoFile(durationSeconds: number): Express.Multer.File {
    const buffer = Buffer.alloc(64);
    buffer.write('mvhd', 4, 'ascii');
    buffer.writeUInt8(0, 8);
    buffer.writeUInt32BE(1000, 20);
    buffer.writeUInt32BE(durationSeconds * 1000, 24);

    return {
      buffer,
      mimetype: 'video/mp4',
      originalname: 'tour.mp4',
      size: buffer.length,
    } as Express.Multer.File;
  }

  it('rejects uploads from users who do not own the property', async () => {
    property.findUnique.mockResolvedValue({
      id: 'property-1',
      ownerId: 'owner-1',
    });

    await expect(
      service.uploadVideo('property-1', videoFile(30), {
        id: 'other-user',
        role: 'USER',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(storage.uploadImage).not.toHaveBeenCalled();
  });

  it('rejects videos over the 100 MB upload limit', async () => {
    property.findUnique.mockResolvedValue({
      id: 'property-1',
      ownerId: 'owner-1',
    });

    await expect(
      service.uploadVideo(
        'property-1',
        { ...videoFile(30), size: 101 * 1024 * 1024 },
        { id: 'owner-1', role: 'OWNER' },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(storage.uploadImage).not.toHaveBeenCalled();
  });

  it('rejects videos longer than 60 seconds before storage upload', async () => {
    property.findUnique.mockResolvedValue({
      id: 'property-1',
      ownerId: 'owner-1',
    });
    jest
      .spyOn(service as any, 'readVideoDurationSeconds')
      .mockResolvedValue(60.01);

    await expect(
      service.uploadVideo('property-1', videoFile(61), {
        id: 'owner-1',
        role: 'OWNER',
      }),
    ).rejects.toThrow('must not exceed 60 seconds');

    expect(storage.uploadVideo).not.toHaveBeenCalled();
    expect(property.update).not.toHaveBeenCalled();
  });

  it('stores one video and removes the replaced storage object', async () => {
    property.findUnique.mockResolvedValue({
      id: 'property-1',
      ownerId: 'owner-1',
      videoUrl: 'https://media.example/old.mp4',
      videoPublicId: 'property-videos/old.mp4',
    });
    jest
      .spyOn(service as any, 'readVideoDurationSeconds')
      .mockResolvedValue(45);
    storage.uploadVideo.mockResolvedValue({
      imageUrl: 'https://media.example/new.mp4',
      publicId: 'property-videos/new.mp4',
    });
    property.update.mockResolvedValue({
      id: 'property-1',
      videoUrl: 'https://media.example/new.mp4',
    });
    storage.deleteImage.mockResolvedValue(true);

    await service.uploadVideo('property-1', videoFile(45), {
      id: 'owner-1',
      role: 'OWNER',
    });

    expect(storage.uploadVideo).toHaveBeenCalledWith(
      expect.any(Object),
      'property-videos',
    );
    expect(property.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          videoUrl: 'https://media.example/new.mp4',
          videoPublicId: 'property-videos/new.mp4',
        },
      }),
    );
    expect(storage.deleteImage).toHaveBeenCalledWith('property-videos/old.mp4');
  });
  it('clears the video reference and tolerates object cleanup failure', async () => {
    property.findUnique.mockResolvedValue({
      id: 'property-1',
      ownerId: 'owner-1',
      videoUrl: 'https://media.example/old.mp4',
      videoPublicId: 'property-videos/old.mp4',
    });
    property.update.mockResolvedValue({});
    storage.deleteImage.mockRejectedValue(
      new Error('temporary storage outage'),
    );

    await expect(
      service.deleteVideo('property-1', { id: 'owner-1', role: 'OWNER' }),
    ).resolves.toMatchObject({ success: true });

    expect(property.update).toHaveBeenCalledWith({
      where: { id: 'property-1' },
      data: { videoUrl: null, videoPublicId: null },
    });
    expect(storage.deleteImage).toHaveBeenCalledWith('property-videos/old.mp4');
    expect(property.update.mock.invocationCallOrder[0]).toBeLessThan(
      storage.deleteImage.mock.invocationCallOrder[0],
    );
  });

  it('blocks replacing a video with a legacy non-Firebase storage key', async () => {
    property.findUnique.mockResolvedValue({
      id: 'property-1',
      ownerId: 'owner-1',
      videoUrl: 'https://legacy.example/old.mp4',
      videoPublicId: 'r2:old.mp4',
    });

    await expect(
      service.uploadVideo('property-1', videoFile(30), {
        id: 'owner-1',
        role: 'OWNER',
      }),
    ).rejects.toThrow('legacy storage key');

    expect(storage.uploadVideo).not.toHaveBeenCalled();
    expect(property.update).not.toHaveBeenCalled();
  });

  it('clears the database reference before attempting video object cleanup', async () => {
    property.findUnique.mockResolvedValue({
      id: 'property-1',
      ownerId: 'owner-1',
      videoUrl: 'https://media.example/old.mp4',
      videoPublicId: 'property-videos/old.mp4',
    });
    property.update.mockResolvedValue({});
    storage.deleteImage.mockRejectedValue(new Error('storage unavailable'));
    await expect(
      service.deleteVideo('property-1', {
        id: 'owner-1',
        role: 'OWNER',
      }),
    ).resolves.toEqual({
      success: true,
      message: 'Property video deleted successfully.',
    });

    expect(property.update).toHaveBeenCalledWith({
      where: { id: 'property-1' },
      data: { videoUrl: null, videoPublicId: null },
    });
    expect(property.update.mock.invocationCallOrder[0]).toBeLessThan(
      storage.deleteImage.mock.invocationCallOrder[0],
    );
  });

  it('does not delete the storage object when clearing video metadata fails', async () => {
    property.findUnique.mockResolvedValue({
      id: 'property-1',
      ownerId: 'owner-1',
      videoUrl: 'https://media.example/old.mp4',
      videoPublicId: 'property-videos/old.mp4',
    });
    property.update.mockRejectedValue(new Error('database unavailable'));

    await expect(
      service.deleteVideo('property-1', {
        id: 'owner-1',
        role: 'OWNER',
      }),
    ).rejects.toThrow('database unavailable');

    expect(storage.deleteImage).not.toHaveBeenCalled();
  });
});

describe('PropertyImagesService image deletion consistency', () => {
  const property = { findUnique: jest.fn() };
  const propertyImage = {
    findFirst: jest.fn(),
    delete: jest.fn(),
    update: jest.fn(),
  };
  const tx = { propertyImage };
  const prisma = {
    property,
    propertyImage,
    $transaction: jest.fn(async (callback: (client: typeof tx) => unknown) =>
      callback(tx),
    ),
  } as any;
  const storage = { deleteImage: jest.fn() } as any;
  let service: PropertyImagesService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new PropertyImagesService(prisma, storage);
    property.findUnique.mockResolvedValue({
      id: 'property-1',
      ownerId: 'owner-1',
    });
    storage.deleteImage.mockResolvedValue(true);
  });

  it('deletes a primary image and promotes its replacement atomically before storage cleanup', async () => {
    propertyImage.findFirst
      .mockResolvedValueOnce({
        id: 'image-1',
        propertyId: 'property-1',
        publicId: 'properties/image-1.jpg',
        isPrimary: true,
      })
      .mockResolvedValueOnce({ id: 'image-2' });

    await expect(
      service.deleteImage('property-1', 'image-1', {
        id: 'owner-1',
        role: 'OWNER',
      }),
    ).resolves.toMatchObject({ success: true });

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(propertyImage.delete).toHaveBeenCalledWith({
      where: { id: 'image-1' },
    });
    expect(propertyImage.update).toHaveBeenCalledWith({
      where: { id: 'image-2' },
      data: { isPrimary: true },
    });
    expect(prisma.$transaction.mock.invocationCallOrder[0]).toBeLessThan(
      storage.deleteImage.mock.invocationCallOrder[0],
    );
  });

  it('keeps the storage object when the database transaction fails', async () => {
    propertyImage.findFirst.mockResolvedValue({
      id: 'image-1',
      propertyId: 'property-1',
      publicId: 'properties/image-1.jpg',
      isPrimary: false,
    });
    prisma.$transaction.mockRejectedValueOnce(
      new Error('database unavailable'),
    );

    await expect(
      service.deleteImage('property-1', 'image-1', {
        id: 'owner-1',
        role: 'OWNER',
      }),
    ).rejects.toThrow('database unavailable');

    expect(storage.deleteImage).not.toHaveBeenCalled();
  });

  it('does not fail the completed database deletion when object cleanup fails', async () => {
    propertyImage.findFirst.mockResolvedValue({
      id: 'image-1',
      propertyId: 'property-1',
      publicId: 'properties/image-1.jpg',
      isPrimary: false,
    });
    storage.deleteImage.mockRejectedValue(
      new Error('temporary storage outage'),
    );

    await expect(
      service.deleteImage('property-1', 'image-1', {
        id: 'owner-1',
        role: 'OWNER',
      }),
    ).resolves.toMatchObject({ success: true });

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(storage.deleteImage).toHaveBeenCalledWith('properties/image-1.jpg');
  });
});

describe('PropertyImagesService signed image retrieval', () => {
  const prisma = {
    property: { findUnique: jest.fn() },
    propertyImage: { findMany: jest.fn() },
  } as any;
  const storage = { getPublicMediaDownloadUrl: jest.fn() } as any;
  let service: PropertyImagesService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new PropertyImagesService(prisma, storage);
    prisma.property.findUnique.mockResolvedValue({
      id: 'property-1',
      ownerId: 'owner-1',
    });
  });

  it('returns fresh signed URLs for current GCS image keys without changing image metadata', async () => {
    prisma.propertyImage.findMany.mockResolvedValue([
      {
        id: 'image-1',
        propertyId: 'property-1',
        publicId: 'properties/photo.jpg',
        imageUrl: 'https://old-expired.example/photo.jpg',
        isPrimary: true,
      },
    ]);
    storage.getPublicMediaDownloadUrl.mockResolvedValue(
      'https://signed.example/photo.jpg',
    );

    const result = await service.getImages('property-1', {
      id: 'owner-1',
      role: UserRole.OWNER,
    });

    expect(result.images[0]).toMatchObject({
      id: 'image-1',
      publicId: 'properties/photo.jpg',
      imageUrl: 'https://signed.example/photo.jpg',
      isPrimary: true,
    });
    expect(storage.getPublicMediaDownloadUrl).toHaveBeenCalledWith(
      'properties/photo.jpg',
    );
  });

  it('rejects another user before querying images or generating signed URLs', async () => {
    await expect(
      service.getImages('property-1', { id: 'tenant-1', role: UserRole.USER }),
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(prisma.propertyImage.findMany).not.toHaveBeenCalled();
    expect(storage.getPublicMediaDownloadUrl).not.toHaveBeenCalled();
  });

  it('allows the property owner with USER role to retrieve property images', async () => {
    prisma.propertyImage.findMany.mockResolvedValue([]);

    await expect(
      service.getImages('property-1', { id: 'owner-1', role: UserRole.USER }),
    ).resolves.toMatchObject({ success: true, images: [] });

    expect(prisma.propertyImage.findMany).toHaveBeenCalled();
  });

  it('allows an admin to retrieve property images', async () => {
    prisma.propertyImage.findMany.mockResolvedValue([]);

    await expect(
      service.getImages('property-1', { id: 'admin-1', role: UserRole.ADMIN }),
    ).resolves.toMatchObject({ success: true, images: [] });

    expect(prisma.propertyImage.findMany).toHaveBeenCalled();
  });

  it('preserves legacy image URLs when no GCS object key is recorded', async () => {
    prisma.propertyImage.findMany.mockResolvedValue([
      {
        id: 'legacy-image',
        publicId: null,
        imageUrl: 'https://legacy.example/photo.jpg',
      },
    ]);

    const result = await service.getImages('property-1', {
      id: 'owner-1',
      role: UserRole.OWNER,
    });

    expect(result.images[0].imageUrl).toBe('https://legacy.example/photo.jpg');
    expect(storage.getPublicMediaDownloadUrl).not.toHaveBeenCalled();
  });
});

describe('PropertyImagesService image upload ownership', () => {
  const property = { findUnique: jest.fn() };
  const propertyImage = {
    count: jest.fn(),
    updateMany: jest.fn(),
    create: jest.fn(),
  };
  const tx = { propertyImage };
  const prisma = {
    property,
    propertyImage,
    $transaction: jest.fn(async (callback: (client: typeof tx) => unknown) =>
      callback(tx),
    ),
  } as any;
  const storage = {
    uploadImage: jest.fn(),
    deleteImage: jest.fn(),
  } as any;

  let service: PropertyImagesService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new PropertyImagesService(prisma, storage);
    property.findUnique.mockResolvedValue({
      id: 'property-1',
      ownerId: 'owner-1',
    });
    propertyImage.count.mockResolvedValue(0);
    propertyImage.updateMany.mockResolvedValue({ count: 0 });
    propertyImage.create.mockResolvedValue({
      id: 'image-1',
      publicId: 'properties/photo.png',
    });
    storage.uploadImage.mockResolvedValue({
      publicId: 'properties/photo.png',
      imageUrl: 'https://media.example/photo.png',
    });
  });

  it('allows the property owner with USER role to upload images', async () => {
    const isValidSpy = jest
      .spyOn(ImageFileValidator.prototype, 'isValid')
      .mockReturnValue(true);
    const contentSpy = jest
      .spyOn(ImageFileValidator.prototype, 'hasValidContent')
      .mockResolvedValue(true);

    try {
      const file = {
        buffer: Buffer.from('test-image'),
        mimetype: 'image/png',
        originalname: 'photo.png',
        size: 10,
      } as Express.Multer.File;

      await expect(
        service.uploadImages('property-1', [file], true, 'EXTERIOR' as any, {
          id: 'owner-1',
          role: UserRole.USER,
        }),
      ).resolves.toMatchObject({
        success: true,
        images: [{ id: 'image-1' }],
      });

      expect(storage.uploadImage).toHaveBeenCalledWith(file, 'properties');
      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(propertyImage.create).toHaveBeenCalled();
    } finally {
      isValidSpy.mockRestore();
      contentSpy.mockRestore();
    }
  });

  it('rejects a USER who does not own the property before validating or uploading', async () => {
    await expect(
      service.uploadImages(
        'property-1',
        [
          {
            buffer: Buffer.from('test-image'),
            mimetype: 'image/png',
            originalname: 'photo.png',
            size: 10,
          } as Express.Multer.File,
        ],
        true,
        'EXTERIOR' as any,
        { id: 'tenant-1', role: UserRole.USER },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(storage.uploadImage).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
