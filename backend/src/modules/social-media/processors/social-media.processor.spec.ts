import { SocialMediaProcessor } from './social-media.processor';
import { SocialPostStatus } from '@prisma/client';

describe('SocialMediaProcessor', () => {
  const consent = {
    id: 'consent-1',
    propertyId: 'property-1',
    approved: true,
    preparedVideoUrl: 'old-video-url',
  };
  const generated = {
    videoUrl: 'generated-video-url',
    durationSeconds: 30,
    caption: 'Property reel',
    videoTitle: 'Property title',
  };

  let prisma: any;
  let videoService: any;
  let storage: any;
  let processor: SocialMediaProcessor;

  beforeEach(() => {
    prisma = {
      socialMarketingConsent: {
        findUnique: jest.fn().mockResolvedValue(consent),
        update: jest.fn().mockResolvedValue({ ...consent, preparedVideoUrl: 'new-video-url' }),
      },
      socialMediaPost: {
        upsert: jest.fn().mockResolvedValue({
          id: 'post-1',
          status: SocialPostStatus.PUBLISHED,
        }),
      },
    };
    videoService = { generate: jest.fn().mockResolvedValue(generated) };
    storage = {
      importRemoteVideo: jest.fn().mockResolvedValue('new-video-url'),
      deleteStoredVideo: jest.fn().mockResolvedValue(undefined),
    };
    processor = new SocialMediaProcessor(prisma, videoService, storage);
  });

  it('persists a replacement video before deleting the previous object', async () => {
    await processor.processApprovedProperty('property-1', ['FACEBOOK' as any]);

    expect(prisma.socialMarketingConsent.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { propertyId: 'property-1' },
        data: expect.objectContaining({ preparedVideoUrl: 'new-video-url' }),
      }),
    );
    expect(prisma.socialMarketingConsent.update.mock.invocationCallOrder[0])
      .toBeLessThan(storage.deleteStoredVideo.mock.invocationCallOrder[0]);
    expect(storage.deleteStoredVideo).toHaveBeenCalledWith('old-video-url');
  });

  it('retains the previous video when persisting the replacement fails', async () => {
    prisma.socialMarketingConsent.update.mockRejectedValueOnce(new Error('database unavailable'));

    await expect(
      processor.processApprovedProperty('property-1', ['FACEBOOK' as any]),
    ).rejects.toThrow('database unavailable');

    expect(storage.deleteStoredVideo).not.toHaveBeenCalled();
    expect(prisma.socialMediaPost.upsert).not.toHaveBeenCalled();
  });

  it('does not reset or rewrite an existing publication record during preparation', async () => {
    await processor.processApprovedProperty('property-1', ['FACEBOOK' as any]);

    expect(prisma.socialMediaPost.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: {},
        create: expect.objectContaining({ status: SocialPostStatus.READY }),
      }),
    );
  });
});
