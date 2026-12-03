import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { UserRole } from '@prisma/client';

import sharp from 'sharp';

async function validPropertyImageFile(): Promise<Express.Multer.File> {
  const buffer = await sharp({
    create: { width: 2, height: 2, channels: 3, background: '#ffffff' },
  }).png().toBuffer();
  return {
    buffer,
    mimetype: 'image/png',
    originalname: 'property.png',
    size: buffer.length,
  } as Express.Multer.File;
}

import { PropertyImagesService } from './property-images.service';

describe('PropertyImagesService photo upload concurrency and cleanup', () => {
  const prisma = {
    property: { findUnique: jest.fn() },
    propertyImage: { count: jest.fn(), updateMany: jest.fn(), create: jest.fn() },
    $transaction: jest.fn(),
  } as any;
  const storage = {
    uploadImage: jest.fn(),
    deleteImage: jest.fn(),
  } as any;
  let service: PropertyImagesService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new PropertyImagesService(prisma, storage);
    prisma.property.findUnique.mockResolvedValue({
      id: 'property-1',
      ownerId: 'owner-1',
    });
    storage.uploadImage.mockResolvedValue({
      publicId: 'properties/upload-1.jpg',
      imageUrl: 'https://media.example/upload-1.jpg',
    });
    storage.deleteImage.mockResolvedValue(true);
    prisma.$transaction.mockImplementation(async (
      callback: (tx: any) => Promise<unknown>,
      options: unknown,
    ) => {
      expect(options).toEqual({
        isolationLevel: 'Serializable',
      });
      return callback({
        propertyImage: {
          count: jest.fn()
            .mockResolvedValueOnce(1)
            .mockResolvedValueOnce(3),
          updateMany: jest.fn().mockResolvedValue({ count: 0 }),
          create: jest.fn().mockResolvedValue({
            id: 'image-1',
            propertyId: 'property-1',
            publicId: 'properties/upload-1.jpg',
          }),
        },
      });
    });
  });

  it('checks image limits inside a serializable transaction before creating metadata', async () => {
    const result = await service.uploadImages(
      'property-1',
      [await validPropertyImageFile()],
      false,
      'EXTERIOR' as any,
      { id: 'owner-1', role: 'OWNER' },
    );

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ success: true });
  });

  it('cleans up only this request uploaded objects when the serializable transaction rejects', async () => {
    prisma.$transaction.mockRejectedValueOnce(new Error('serialization conflict'));

    await expect(service.uploadImages(
      'property-1',
      [{ buffer: Buffer.from('image') } as Express.Multer.File],
      false,
      'EXTERIOR' as any,
      { id: 'owner-1', role: 'OWNER' },
    )).rejects.toThrow('serialization conflict');

    expect(storage.deleteImage).toHaveBeenCalledTimes(1);
    expect(storage.deleteImage).toHaveBeenCalledWith('properties/upload-1.jpg');
  });

  it('does not clean up a previously existing image when a transaction fails', async () => {
    storage.uploadImage.mockReset().mockResolvedValue({
      publicId: 'properties/new-upload.jpg',
      imageUrl: 'https://media.example/new-upload.jpg',
    });
    prisma.$transaction.mockRejectedValueOnce(new Error('database unavailable'));

    await expect(service.uploadImages(
      'property-1',
      [{ buffer: Buffer.from('image') } as Express.Multer.File],
      true,
      'EXTERIOR' as any,
      { id: 'owner-1', role: 'OWNER' },
    )).rejects.toThrow('database unavailable');

    expect(storage.deleteImage).toHaveBeenCalledTimes(1);
    expect(storage.deleteImage).toHaveBeenCalledWith('properties/new-upload.jpg');
    expect(storage.deleteImage).not.toHaveBeenCalledWith('properties/existing.jpg');
  });
});

describe('PropertyImagesService video tours', () => {
  const property = {
    findUnique: jest.fn(),
    update: jest.fn(),
    updateMany: jest.fn(),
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
      service.uploadVideo(
        'property-1',
        videoFile(30),
        { id: 'other-user', role: 'USER' },
      ),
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

  it('stores one video and removes the replaced storage object', async () => {
    property.findUnique.mockResolvedValue({
      id: 'property-1',
      ownerId: 'owner-1',
      videoUrl: 'https://media.example/old.mp4',
      videoPublicId: 'property-videos/old.mp4',
    });
    jest.spyOn(service as any, 'readVideoDurationSeconds').mockResolvedValue(45);
    storage.uploadVideo.mockResolvedValue({
      imageUrl: 'https://media.example/new.mp4',
      publicId: 'property-videos/new.mp4',
    });
    property.updateMany.mockResolvedValue({ count: 1 });
    property.findUnique.mockResolvedValue({
      id: 'property-1',
      ownerId: 'owner-1',
      videoUrl: 'https://media.example/new.mp4',
      videoPublicId: 'property-videos/new.mp4',
      videoStorageProvider: 'FIREBASE',
    });
    storage.deleteImage.mockResolvedValue(true);

    await service.uploadVideo(
      'property-1',
      videoFile(45),
      { id: 'owner-1', role: 'OWNER' },
    );

    expect(storage.uploadVideo).toHaveBeenCalledWith(
      expect.any(Object),
      'property-videos',
    );
    expect(property.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'property-1',
        videoUrl: 'https://media.example/old.mp4',
        videoPublicId: 'property-videos/old.mp4',
        videoStorageProvider: 'FIREBASE',
      },
      data: {
        videoUrl: 'https://media.example/new.mp4',
        videoPublicId: 'property-videos/new.mp4',
        videoStorageProvider: 'FIREBASE',
      },
    });
    expect(storage.deleteImage).toHaveBeenCalledWith('property-videos/old.mp4');
  });
  it('does not replace or delete the previous video when another upload wins the compare-and-swap', async () => {
    property.findUnique.mockResolvedValue({
      id: 'property-1',
      ownerId: 'owner-1',
      videoUrl: 'https://media.example/old.mp4',
      videoPublicId: 'property-videos/old.mp4',
      videoStorageProvider: 'FIREBASE',
    });
    jest.spyOn(service as any, 'readVideoDurationSeconds').mockResolvedValue(30);
    storage.uploadVideo.mockResolvedValue({
      imageUrl: 'https://media.example/losing-upload.mp4',
      publicId: 'property-videos/losing-upload.mp4',
    });
    property.updateMany.mockResolvedValue({ count: 0 });

    await expect(service.uploadVideo(
      'property-1',
      videoFile(30),
      { id: 'owner-1', role: 'OWNER' },
    )).rejects.toThrow('changed during upload');

    expect(storage.deleteImage).toHaveBeenCalledWith('property-videos/losing-upload.mp4');
    expect(storage.deleteImage).not.toHaveBeenCalledWith('property-videos/old.mp4');
  });

  it('blocks replacing an R2 video until the R2 adapter is available', async () => {
    property.findUnique.mockResolvedValue({
      id: 'property-1',
      ownerId: 'owner-1',
      videoUrl: null,
      videoPublicId: 'property-videos/original.mp4',
      videoStorageProvider: 'R2',
    });

    await expect(service.uploadVideo(
      'property-1',
      videoFile(30),
      { id: 'owner-1', role: 'OWNER' },
    )).rejects.toThrow('stored in R2');

    expect(storage.uploadVideo).not.toHaveBeenCalled();
    expect(property.update).not.toHaveBeenCalled();
  });

  it('blocks deleting an R2 video rather than sending its key to Firebase', async () => {
    property.findUnique.mockResolvedValue({
      id: 'property-1',
      ownerId: 'owner-1',
      videoUrl: null,
      videoPublicId: 'property-videos/original.mp4',
      videoStorageProvider: 'R2',
    });

    await expect(service.deleteVideo(
      'property-1',
      { id: 'owner-1', role: 'OWNER' },
    )).rejects.toThrow('stored in R2');

    expect(property.update).not.toHaveBeenCalled();
    expect(storage.deleteImage).not.toHaveBeenCalled();
  });

  it('clears the video reference and tolerates object cleanup failure', async () => {
    property.findUnique.mockResolvedValue({
      id: 'property-1',
      ownerId: 'owner-1',
      videoUrl: 'https://media.example/old.mp4',
      videoPublicId: 'property-videos/old.mp4',
    });
    property.update.mockResolvedValue({});
    storage.deleteImage.mockRejectedValue(new Error('temporary storage outage'));

    await expect(service.deleteVideo(
      'property-1',
      { id: 'owner-1', role: 'OWNER' },
    )).resolves.toMatchObject({ success: true });

    expect(property.update).toHaveBeenCalledWith({
      where: { id: 'property-1' },
      data: { videoUrl: null, videoPublicId: null },
    });
    expect(storage.deleteImage).toHaveBeenCalledWith('property-videos/old.mp4');
    expect(property.update.mock.invocationCallOrder[0])
      .toBeLessThan(storage.deleteImage.mock.invocationCallOrder[0]);
  });

  it('blocks replacing a video with a legacy non-Firebase storage key', async () => {
    property.findUnique.mockResolvedValue({
      id: 'property-1',
      ownerId: 'owner-1',
      videoUrl: 'https://legacy.example/old.mp4',
      videoPublicId: 'r2:old.mp4',
    });

    await expect(service.uploadVideo(
      'property-1',
      videoFile(30),
      { id: 'owner-1', role: 'OWNER' },
    )).rejects.toThrow('legacy storage key');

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
    await expect(service.deleteVideo('property-1', {
      id: 'owner-1',
      role: 'OWNER',
    })).resolves.toEqual({
      success: true,
      message: 'Property video deleted successfully.',
    });

    expect(property.update).toHaveBeenCalledWith({
      where: { id: 'property-1' },
      data: { videoUrl: null, videoPublicId: null },
    });
    expect(property.update.mock.invocationCallOrder[0])
      .toBeLessThan(storage.deleteImage.mock.invocationCallOrder[0]);
  });

  it('does not delete the storage object when clearing video metadata fails', async () => {
    property.findUnique.mockResolvedValue({
      id: 'property-1',
      ownerId: 'owner-1',
      videoUrl: 'https://media.example/old.mp4',
      videoPublicId: 'property-videos/old.mp4',
    });
    property.update.mockRejectedValue(new Error('database unavailable'));

    await expect(service.deleteVideo('property-1', {
      id: 'owner-1',
      role: 'OWNER',
    })).rejects.toThrow('database unavailable');

    expect(storage.deleteImage).not.toHaveBeenCalled();
  });

});

describe('PropertyImagesService primary image concurrency', () => {
  const property = { findUnique: jest.fn() };
  const propertyImage = {
    findFirst: jest.fn(),
    updateMany: jest.fn(),
  };
  const tx = { propertyImage };
  const prisma = {
    property,
    propertyImage,
    $transaction: jest.fn(async (
      callback: (client: typeof tx) => unknown,
      options: unknown,
    ) => {
      expect(options).toEqual({ isolationLevel: 'Serializable' });
      return callback(tx);
    }),
  } as any;
  const storage = {} as any;
  let service: PropertyImagesService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new PropertyImagesService(prisma, storage);
    property.findUnique.mockResolvedValue({ id: 'property-1', ownerId: 'owner-1' });
    propertyImage.findFirst.mockResolvedValue({ id: 'image-1' });
    propertyImage.updateMany.mockResolvedValue({ count: 1 });
  });

  it('revalidates the selected image and changes primary flags in one serializable transaction', async () => {
    await expect(service.setPrimary(
      'property-1',
      'image-1',
      { id: 'owner-1', role: UserRole.OWNER },
    )).resolves.toMatchObject({ success: true });

    expect(propertyImage.findFirst).toHaveBeenCalledWith({
      where: { id: 'image-1', propertyId: 'property-1' },
      select: { id: true },
    });
    expect(propertyImage.updateMany).toHaveBeenNthCalledWith(1, {
      where: { propertyId: 'property-1', isPrimary: true },
      data: { isPrimary: false },
    });
    expect(propertyImage.updateMany).toHaveBeenNthCalledWith(2, {
      where: { id: 'image-1', propertyId: 'property-1' },
      data: { isPrimary: true },
    });
  });

  it('does not clear the current primary when the target disappeared before the transaction', async () => {
    propertyImage.findFirst.mockResolvedValue(null);

    await expect(service.setPrimary(
      'property-1',
      'image-1',
      { id: 'owner-1', role: 'OWNER' },
    )).rejects.toThrow('Image not found');

    expect(propertyImage.updateMany).not.toHaveBeenCalled();
  });

  it('surfaces serializable write conflicts as a refresh-and-retry conflict', async () => {
    prisma.$transaction.mockRejectedValueOnce({ code: 'P2034' });

    await expect(service.setPrimary(
      'property-1',
      'image-1',
      { id: 'owner-1', role: 'OWNER' },
    )).rejects.toThrow('Images changed during this request');

    expect(propertyImage.updateMany).not.toHaveBeenCalled();
  });
});

describe('PropertyImagesService image deletion consistency', () => {
  const property = { findUnique: jest.fn() };
  const propertyImage = {
    findFirst: jest.fn(),
    deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
    updateMany: jest.fn().mockResolvedValue({ count: 1 }),
  };
  const tx = { propertyImage };
  const prisma = {
    property,
    propertyImage,
    $transaction: jest.fn(async (
      callback: (client: typeof tx) => unknown,
      options: unknown,
    ) => {
      expect(options).toEqual({ isolationLevel: 'Serializable' });
      return callback(tx);
    }),
  } as any;
  const storage = { deleteImage: jest.fn() } as any;
  let service: PropertyImagesService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new PropertyImagesService(prisma, storage);
    property.findUnique.mockResolvedValue({ id: 'property-1', ownerId: 'owner-1' });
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

    await expect(service.deleteImage(
      'property-1',
      'image-1',
      { id: 'owner-1', role: 'OWNER' },
    )).resolves.toMatchObject({ success: true });

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(propertyImage.deleteMany).toHaveBeenCalledWith({
      where: { id: 'image-1', propertyId: 'property-1' },
    });
    expect(propertyImage.update).toHaveBeenCalledWith({
      where: { id: 'image-2' },
      data: { isPrimary: true },
    });
    expect(prisma.$transaction.mock.invocationCallOrder[0])
      .toBeLessThan(storage.deleteImage.mock.invocationCallOrder[0]);
  });

  it('refuses to delete an R2 image until provider-specific deletion is available', async () => {
    propertyImage.findFirst.mockResolvedValue({
      id: 'image-r2',
      propertyId: 'property-1',
      publicId: 'properties/image-r2.jpg',
      storageProvider: 'R2',
      isPrimary: false,
    });

    await expect(service.deleteImage(
      'property-1',
      'image-r2',
      { id: 'owner-1', role: 'OWNER' },
    )).rejects.toThrow('stored in R2');

    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(storage.deleteImage).not.toHaveBeenCalled();
  });

  it('keeps the storage object when the database transaction fails', async () => {
    propertyImage.findFirst.mockResolvedValue({
      id: 'image-1',
      propertyId: 'property-1',
      publicId: 'properties/image-1.jpg',
      isPrimary: false,
    });
    prisma.$transaction.mockRejectedValueOnce(new Error('database unavailable'));

    await expect(service.deleteImage(
      'property-1',
      'image-1',
      { id: 'owner-1', role: 'OWNER' },
    )).rejects.toThrow('database unavailable');

    expect(storage.deleteImage).not.toHaveBeenCalled();
  });

  it('does not delete a storage object when the target disappears inside the transaction', async () => {
    propertyImage.findFirst.mockResolvedValue(null);

    await expect(service.deleteImage(
      'property-1',
      'image-1',
      { id: 'owner-1', role: 'OWNER' },
    )).rejects.toThrow('Image not found');

    expect(propertyImage.deleteMany).not.toHaveBeenCalled();
    expect(storage.deleteImage).not.toHaveBeenCalled();
  });

  it('does not clean up an object after a serializable delete conflict', async () => {
    propertyImage.findFirst.mockResolvedValue({
      id: 'image-1',
      propertyId: 'property-1',
      publicId: 'properties/image-1.jpg',
      storageProvider: 'FIREBASE',
      isPrimary: false,
    });
    prisma.$transaction.mockRejectedValueOnce({ code: 'P2034' });

    await expect(service.deleteImage(
      'property-1',
      'image-1',
      { id: 'owner-1', role: 'OWNER' },
    )).rejects.toThrow('Images changed during this request');

    expect(storage.deleteImage).not.toHaveBeenCalled();
  });

  it('does not fail the completed database deletion when object cleanup fails', async () => {
    propertyImage.findFirst.mockResolvedValue({
      id: 'image-1',
      propertyId: 'property-1',
      publicId: 'properties/image-1.jpg',
      isPrimary: false,
    });
    storage.deleteImage.mockRejectedValue(new Error('temporary storage outage'));

    await expect(service.deleteImage(
      'property-1',
      'image-1',
      { id: 'owner-1', role: 'OWNER' },
    )).resolves.toMatchObject({ success: true });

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
    prisma.propertyImage.findMany.mockResolvedValue([{
      id: 'image-1',
      propertyId: 'property-1',
      publicId: 'properties/photo.jpg',
      imageUrl: 'https://old-expired.example/photo.jpg',
      isPrimary: true,
    }]);
    storage.getPublicMediaDownloadUrl.mockResolvedValue('https://signed.example/photo.jpg');

    const result = await service.getImages('property-1', { id: 'owner-1', role: UserRole.OWNER });

    expect(result.images[0]).toMatchObject({
      id: 'image-1',
      publicId: 'properties/photo.jpg',
      imageUrl: 'https://signed.example/photo.jpg',
      isPrimary: true,
    });
    expect(storage.getPublicMediaDownloadUrl).toHaveBeenCalledWith('properties/photo.jpg');
  });

  it('does not sign an R2 image key with the Firebase signer', async () => {
    prisma.propertyImage.findMany.mockResolvedValue([{
      id: 'image-r2',
      propertyId: 'property-1',
      publicId: 'properties/photo-r2.jpg',
      storageProvider: 'R2',
      imageUrl: null,
    }]);

    const result = await service.getImages('property-1', {
      id: 'owner-1',
      role: UserRole.OWNER,
    });

    expect(result.images[0].imageUrl).toBeNull();
    expect(storage.getPublicMediaDownloadUrl).not.toHaveBeenCalled();
  });

  it('rejects another user before querying images or generating signed URLs', async () => {
    await expect(
      service.getImages('property-1', { id: 'tenant-1', role: UserRole.USER }),
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(prisma.propertyImage.findMany).not.toHaveBeenCalled();
    expect(storage.getPublicMediaDownloadUrl).not.toHaveBeenCalled();
  });

  it('rejects a demoted owner from retrieving their former property images', async () => {
    await expect(
      service.getImages('property-1', { id: 'owner-1', role: UserRole.USER }),
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(prisma.propertyImage.findMany).not.toHaveBeenCalled();
    expect(storage.getPublicMediaDownloadUrl).not.toHaveBeenCalled();
  });

  it('allows an admin to retrieve property images', async () => {
    prisma.propertyImage.findMany.mockResolvedValue([]);

    await expect(
      service.getImages('property-1', { id: 'admin-1', role: UserRole.ADMIN }),
    ).resolves.toMatchObject({ success: true, images: [] });

    expect(prisma.propertyImage.findMany).toHaveBeenCalled();
  });

  it('preserves legacy image URLs when no GCS object key is recorded', async () => {
    prisma.propertyImage.findMany.mockResolvedValue([{
      id: 'legacy-image',
      publicId: null,
      imageUrl: 'https://legacy.example/photo.jpg',
    }]);

    const result = await service.getImages('property-1', { id: 'owner-1', role: UserRole.OWNER });

    expect(result.images[0].imageUrl).toBe('https://legacy.example/photo.jpg');
    expect(storage.getPublicMediaDownloadUrl).not.toHaveBeenCalled();
  });
});
