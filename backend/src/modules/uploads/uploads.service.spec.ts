import { BadRequestException } from '@nestjs/common';
import { UploadsService } from './uploads.service';

describe('UploadsService image upload validation', () => {
  const storage = {
    uploadImage: jest.fn(),
  } as any;
  let service: UploadsService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new UploadsService(storage);
  });

  it('rejects image content that does not match its claimed MIME type', async () => {
    await expect(service.uploadImage({
      buffer: Buffer.from('not an image'),
      mimetype: 'image/png',
      size: 12,
      originalname: 'fake.png',
    } as Express.Multer.File)).rejects.toBeInstanceOf(BadRequestException);
    expect(storage.uploadImage).not.toHaveBeenCalled();
  });
});
