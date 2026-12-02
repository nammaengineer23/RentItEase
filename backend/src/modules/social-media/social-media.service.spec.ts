import { BadRequestException } from '@nestjs/common';

import { SocialMediaService } from './social-media.service';

describe('SocialMediaService social publishing security', () => {
  const prisma: any = {
    socialMarketingConsent: { findUnique: jest.fn(), upsert: jest.fn(), update: jest.fn() },
    socialMediaPost: {
      create: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
      findMany: jest.fn(),
      upsert: jest.fn(),
    },
    socialMediaAuditEvent: { create: jest.fn() },
    socialMediaSetting: { findUnique: jest.fn(), upsert: jest.fn() },
    socialAnalyticsSnapshot: { findMany: jest.fn(), create: jest.fn() },
    property: { findFirst: jest.fn(), findUnique: jest.fn(), findMany: jest.fn(), count: jest.fn() },
    $transaction: jest.fn(),
  };

  const storage: any = {
    cleanupTempFile: jest.fn(),
    downloadVideo: jest.fn(),
    importRemoteVideo: jest.fn(),
    deleteStoredVideo: jest.fn(),
    getVideoDownloadUrl: jest.fn(async (ref: string) => 'https://signed.example/' + encodeURIComponent(ref)),
  };

  const publishing: any = { publish: jest.fn(), findRecentPublications: jest.fn() };
  const remotion: any = { generate: jest.fn() };
  const template: any = {
    buildPlatformCaption: jest.fn(() => 'safe caption'),
    buildTitle: jest.fn(() => 'safe title'),
  };

  const service = new SocialMediaService(
    prisma,
    remotion,
    publishing,
    storage,
    template,
  );

  beforeEach(() => jest.clearAllMocks());

  it('returns a fresh preview URL for a stored private reel in the admin property list', async () => {
    prisma.$transaction.mockResolvedValueOnce([[
      {
        id: 'property-1',
        socialMarketingConsent: {
          preparedVideoUrl: 'gcs://bucket/social-videos/property-1/reel.mp4',
        },
      },
    ], 1]);

    const result = await service.listProperties();

    expect(result.data[0].socialMarketingConsent.preparedVideoUrl)
      .toBe('https://signed.example/gcs%3A%2F%2Fbucket%2Fsocial-videos%2Fproperty-1%2Freel.mp4');
    expect(storage.getVideoDownloadUrl).toHaveBeenCalledWith(
      'gcs://bucket/social-videos/property-1/reel.mp4',
    );
  });

  it('gives Meta a fresh signed URL while keeping the stable GCS reference in the post record', async () => {
    const stableRef = 'gcs://bucket/social-videos/property-1/reel.mp4';
    prisma.socialMediaPost.updateMany
      .mockResolvedValueOnce({ count: 1 }) // claim
      .mockResolvedValueOnce({ count: 1 }) // persist stable video reference
      .mockResolvedValueOnce({ count: 1 }); // persist publication
    prisma.socialMediaPost.findUnique
      .mockResolvedValueOnce({
        id: 'post-1', propertyId: 'property-1', platform: 'INSTAGRAM',
        status: 'PENDING', attemptCount: 0, maxAttempts: 3,
      })
      .mockResolvedValueOnce({ id: 'post-1', videoUrl: stableRef, status: 'PUBLISHED' });
    prisma.socialMarketingConsent.findUnique.mockResolvedValue({
      approved: true,
      preparedVideoUrl: stableRef,
      preparedCaption: 'caption',
      preparedTitle: 'title',
    });
    storage.getVideoDownloadUrl.mockResolvedValue('https://signed.example/reel.mp4');
    publishing.publish.mockResolvedValue({ externalId: 'meta-123' });
    prisma.socialMediaAuditEvent.create.mockResolvedValue({});

    await (service as any).publishPost('post-1', 'admin-1');

    expect(publishing.publish).toHaveBeenCalledWith('INSTAGRAM', expect.objectContaining({
      videoUrl: 'https://signed.example/reel.mp4',
    }));
    expect(prisma.socialMediaPost.updateMany.mock.invocationCallOrder[1])
      .toBeLessThan(publishing.publish.mock.invocationCallOrder[0]);
    expect(prisma.socialMediaPost.updateMany).toHaveBeenNthCalledWith(2,
      expect.objectContaining({
        where: expect.objectContaining({ status: 'PUBLISHING' }),
        data: { videoUrl: stableRef },
      }),
    );
    expect(prisma.socialMediaPost.updateMany).toHaveBeenNthCalledWith(3,
      expect.objectContaining({
        data: expect.objectContaining({ videoUrl: stableRef, status: 'PUBLISHED' }),
      }),
    );
  });

  it('returns a signed preview URL from the owner consent endpoint', async () => {
    prisma.property.findFirst.mockResolvedValue({ id: 'property-1' });
    prisma.socialMarketingConsent.findUnique.mockResolvedValue({
      id: 'consent-1',
      approved: true,
      preparedVideoUrl: 'gcs://bucket/social-videos/property-1/reel.mp4',
    });
    storage.getVideoDownloadUrl.mockResolvedValue('https://signed.example/reel.mp4');

    const result = await service.getOwnerConsent('property-1', 'owner-1');

    expect(result.preparedVideoUrl).toBe('https://signed.example/reel.mp4');
  });

  it('blocks publishing when owner consent is absent', async () => {
    prisma.socialMarketingConsent.findUnique.mockResolvedValue(null);

    await expect(
      service.publish({
        propertyId: 'property-1',
        actorId: 'admin-1',
        platform: 'INSTAGRAM',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('blocks publishing when consent has been revoked', async () => {
    prisma.property.findFirst.mockResolvedValue({ id: 'property-1' });

    prisma.socialMarketingConsent.findUnique
      .mockResolvedValueOnce({
        id: 'consent-1',
        approved: true,
        preparedAt: new Date('2026-09-30T00:00:00.000Z'),
      })
      .mockResolvedValueOnce({
        id: 'consent-1',
        approved: false,
        preparedVideoUrl: 'https://storage.googleapis.com/bucket/social-videos/p.mp4',
      });

    prisma.property.findUnique.mockResolvedValue({
      id: 'property-1',
      title: 'Test property',
      description: 'Safe description',
      price: 10000,
      city: 'Bengaluru',
      locality: 'Whitefield',
      bedrooms: 2,
      bathrooms: 2,
      area: 1000,
      propertyType: 'APARTMENT',
      furnishing: 'FULLY_FURNISHED',
      parking: true,
      petFriendly: false,
      address: 'Test address',
      images: [],
    });
    prisma.socialMediaPost.upsert.mockResolvedValue({
      id: 'post-1',
      propertyId: 'property-1',
      platform: 'INSTAGRAM',
      status: 'PENDING',
    });
    prisma.socialMediaPost.updateMany.mockResolvedValue({ count: 1 });
    prisma.socialMediaAuditEvent.create.mockResolvedValue({});

    await service.saveOwnerConsent({
      propertyId: 'property-1',
      ownerId: 'owner-1',
      approved: false,
    });

    expect(prisma.socialMediaPost.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          propertyId: 'property-1',
          status: expect.objectContaining({ in: ['PENDING', 'READY', 'FAILED'] }),
          AND: [{
            OR: [
              { error: null },
              { NOT: { error: { startsWith: 'RECONCILIATION_REQUIRED:' } } },
            ],
          }],
        }),
      }),
    );
  });

  it('cancels pending, ready and failed publications when consent is revoked', async () => {
    prisma.property.findFirst.mockResolvedValue({ id: 'property-1' });
    prisma.socialMarketingConsent.upsert.mockResolvedValue({
      id: 'consent-1',
      approved: false,
      consentVersion: '1.0',
    });
    prisma.socialMediaPost.updateMany.mockResolvedValue({ count: 3 });
    prisma.socialMediaAuditEvent.create.mockResolvedValue({});

    await service.saveOwnerConsent({
      propertyId: 'property-1',
      ownerId: 'owner-1',
      approved: false,
    });

    expect(prisma.socialMediaPost.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          AND: [{
            OR: [
              { error: null },
              { NOT: { error: { startsWith: 'RECONCILIATION_REQUIRED:' } } },
            ],
          }],
        }),
        data: expect.objectContaining({
          status: 'CANCELLED',
          scheduledAt: null,
          nextRetryAt: null,
          processingToken: null,
          processingLeaseUntil: null,
        }),
      }),
    );
    expect(prisma.socialMediaAuditEvent.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          eventType: 'CONSENT_REVOKED_POSTS_CANCELLED',
        }),
      }),
    );
  });

  it('rejects unsafe social content and excessive hashtags', () => {
    expect(() =>
      (service as any).validatePlatformContent(
        'INSTAGRAM',
        'javascript:alert(1)',
        'safe',
      ),
    ).toThrow(BadRequestException);

    expect(() =>
      (service as any).validatePlatformContent(
        'INSTAGRAM',
        'Safe title',
        Array.from({ length: 31 }, (_, i) => `#tag${i}`).join(' '),
      ),
    ).toThrow(BadRequestException);
  });

  it('rejects content above the selected platform caption limit', () => {
    expect(() =>
      (service as any).validatePlatformContent(
        'INSTAGRAM',
        'Safe title',
        'x'.repeat(2201),
      ),
    ).toThrow(BadRequestException);
  });

  it('persists settings but never enables automatic publishing', async () => {
    prisma.socialMediaSetting.upsert.mockResolvedValue({});

    const result = await service.updateSettings({ mode: 'GENERATE_ONLY' });

    expect(result).toEqual(
      expect.objectContaining({
        persisted: true,
        automaticPublishing: false,
      }),
    );
    expect(prisma.socialMediaSetting.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          value: expect.objectContaining({ automaticPublishing: false }),
        }),
      }),
    );
  });

  it('requires future scheduling times', async () => {
    await expect(
      service.schedule({
        propertyId: 'property-1',
        actorId: 'admin-1',
        platform: 'INSTAGRAM',
        scheduledAt: new Date(Date.now() - 1000),
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('keeps provider credentials out of persisted audit details', async () => {
    prisma.socialMediaAuditEvent.create.mockResolvedValue({});
    await (service as any).audit('property-1', 'admin-1', 'TEST', 'post-1', {
      externalId: 'provider-id',
      platform: 'INSTAGRAM',
    });

    const details = prisma.socialMediaAuditEvent.create.mock.calls[0][0].data.details;
    expect(JSON.stringify(details)).not.toMatch(/access_token|refresh_token|Bearer/i);
  });

  it('blocks manual retries when provider reconciliation is required', async () => {
    prisma.socialMediaPost.findUnique.mockResolvedValue({
      id: 'post-ambiguous',
      status: 'FAILED',
      error: 'RECONCILIATION_REQUIRED: provider response was ambiguous',
      attemptCount: 1,
      maxAttempts: 3,
    });

    await expect(service.retry('post-ambiguous', 'admin-1'))
      .rejects.toThrow('provider reconciliation before it can be retried.');

    expect(prisma.socialMediaPost.updateMany).not.toHaveBeenCalled();
    expect(publishing.publish).not.toHaveBeenCalled();
  });

  it('moves expired PUBLISHING leases to reconciliation without automatically retrying them', async () => {
    prisma.socialMediaPost.findMany
      .mockResolvedValueOnce([{
        id: 'stale-post', propertyId: 'property-1', platform: 'INSTAGRAM',
      }])
      .mockResolvedValueOnce([]);
    prisma.socialMediaPost.updateMany.mockResolvedValue({ count: 1 });
    prisma.socialMediaAuditEvent.create.mockResolvedValue({});

    await service.processDuePosts();

    expect(prisma.socialMediaPost.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        id: 'stale-post',
        status: 'PUBLISHING',
        OR: [{ processingLeaseUntil: { lt: expect.any(Date) } }, { processingLeaseUntil: null }],
      }),
      data: expect.objectContaining({
        status: 'FAILED',
        error: expect.stringMatching(/^RECONCILIATION_REQUIRED:/),
        nextRetryAt: null,
        processingToken: null,
        processingLeaseUntil: null,
      }),
    }));
    expect(prisma.socialMediaAuditEvent.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        eventType: 'POST_RECONCILIATION_REQUIRED',
        postId: 'stale-post',
      }),
    }));
    const scheduledQuery = prisma.socialMediaPost.findMany.mock.calls[1][0].where;
    expect(scheduledQuery.AND[0].OR.some((candidate: any) => candidate.status === 'PUBLISHING')).toBe(false);
    expect(scheduledQuery.AND[1].OR).toEqual([
      { error: null },
      { NOT: { error: { startsWith: 'RECONCILIATION_REQUIRED:' } } },
    ]);
    expect(publishing.publish).not.toHaveBeenCalled();
  });

  it('moves legacy PUBLISHING records with no lease into reconciliation', async () => {
    prisma.socialMediaPost.findMany
      .mockResolvedValueOnce([{
        id: 'legacy-stale-post', propertyId: 'property-1', platform: 'FACEBOOK',
      }])
      .mockResolvedValueOnce([]);
    prisma.socialMediaPost.updateMany.mockResolvedValue({ count: 1 });
    prisma.socialMediaAuditEvent.create.mockResolvedValue({});

    await service.processDuePosts();

    expect(prisma.socialMediaPost.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        id: 'legacy-stale-post',
        status: 'PUBLISHING',
        OR: [{ processingLeaseUntil: { lt: expect.any(Date) } }, { processingLeaseUntil: null }],
      }),
      data: expect.objectContaining({
        status: 'FAILED',
        error: expect.stringMatching(/^RECONCILIATION_REQUIRED:/),
        nextRetryAt: null,
      }),
    }));
    expect(publishing.publish).not.toHaveBeenCalled();
  });

  it('does not overwrite a lease that was renewed or claimed by another worker', async () => {
    prisma.socialMediaPost.findMany
      .mockResolvedValueOnce([{
        id: 'stale-post', propertyId: 'property-1', platform: 'YOUTUBE',
      }])
      .mockResolvedValueOnce([]);
    prisma.socialMediaPost.updateMany.mockResolvedValue({ count: 0 });

    await service.processDuePosts();

    expect(prisma.socialMediaAuditEvent.create).not.toHaveBeenCalled();
    expect(publishing.publish).not.toHaveBeenCalled();
  });

  it('rejects reconciliation-required posts in the atomic publish claim', async () => {
    prisma.socialMediaPost.updateMany.mockResolvedValue({ count: 0 });
    prisma.socialMediaPost.findUnique.mockResolvedValue({
      id: 'post-ambiguous',
      status: 'FAILED',
      error: 'RECONCILIATION_REQUIRED: provider response was ambiguous',
    });

    await expect((service as any).publishPost('post-ambiguous', 'admin-1'))
      .rejects.toThrow('already being processed or is not eligible');

    const claimWhere = prisma.socialMediaPost.updateMany.mock.calls[0][0].where;
    expect(claimWhere.AND[1].OR).toEqual([
      { error: null },
      { NOT: { error: { startsWith: 'RECONCILIATION_REQUIRED:' } } },
    ]);
    expect(publishing.publish).not.toHaveBeenCalled();
  });

  it('marks provider acceptance followed by persistence failure as reconciliation-required', async () => {
    prisma.socialMediaPost.updateMany.mockReset();
    prisma.socialMediaPost.findUnique.mockReset();
    prisma.socialMarketingConsent.findUnique.mockReset();
    prisma.socialMediaAuditEvent.create.mockReset();
    storage.getVideoDownloadUrl.mockReset();
    storage.cleanupTempFile.mockReset();
    publishing.publish.mockReset();
    prisma.socialMediaPost.updateMany
      .mockResolvedValueOnce({ count: 1 }) // claim
      .mockResolvedValueOnce({ count: 1 }) // persist stable video reference before provider call
      .mockRejectedValueOnce(new Error('database write failed')) // persist provider ID
      .mockResolvedValueOnce({ count: 1 }); // mark reconciliation required
    prisma.socialMediaPost.findUnique.mockResolvedValueOnce({
      id: 'post-accepted', propertyId: 'property-1', platform: 'INSTAGRAM',
      status: 'PENDING', attemptCount: 0, maxAttempts: 3,
    });
    prisma.socialMarketingConsent.findUnique.mockResolvedValue({
      approved: true,
      preparedVideoUrl: 'gcs://bucket/social-videos/property-1/reel.mp4',
      preparedCaption: 'caption',
      preparedTitle: 'title',
    });
    storage.getVideoDownloadUrl.mockResolvedValue('https://signed.example/reel.mp4');
    publishing.publish.mockResolvedValue({ externalId: 'provider-post-456' });
    prisma.socialMediaAuditEvent.create.mockResolvedValue({});

    await expect((service as any).publishPost('post-accepted', 'admin-1'))
      .rejects.toThrow('INSTAGRAM publish failed.');

    expect(prisma.socialMediaPost.updateMany).toHaveBeenNthCalledWith(2,
      expect.objectContaining({
        data: { videoUrl: 'gcs://bucket/social-videos/property-1/reel.mp4' },
      }),
    );
    expect(publishing.publish).toHaveBeenCalled();
    const reconciliationUpdate = prisma.socialMediaPost.updateMany.mock.calls[3][0];
    expect(reconciliationUpdate.data.status).toBe('FAILED');
    expect(reconciliationUpdate.data.error).toMatch(/^RECONCILIATION_REQUIRED:/);
    expect(reconciliationUpdate.data.nextRetryAt).toBeNull();
    expect(prisma.socialMediaAuditEvent.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ eventType: 'POST_RECONCILIATION_REQUIRED' }),
      }),
    );
  });

  it('does not downgrade a persisted PUBLISHED post when its audit write fails', async () => {
    prisma.socialMediaPost.updateMany.mockReset();
    prisma.socialMediaPost.findUnique.mockReset();
    prisma.socialMarketingConsent.findUnique.mockReset();
    prisma.socialMediaAuditEvent.create.mockReset();
    storage.getVideoDownloadUrl.mockReset();
    storage.cleanupTempFile.mockReset();
    publishing.publish.mockReset();
    prisma.socialMediaPost.updateMany
      .mockResolvedValueOnce({ count: 1 }) // claim
      .mockResolvedValueOnce({ count: 1 }) // persist stable video reference
      .mockResolvedValueOnce({ count: 1 }); // persist publication
    prisma.socialMediaPost.findUnique
      .mockResolvedValueOnce({
        id: 'post-published', propertyId: 'property-1', platform: 'INSTAGRAM',
        status: 'PENDING', attemptCount: 0, maxAttempts: 3,
      })
      .mockResolvedValueOnce({
        id: 'post-published', propertyId: 'property-1', platform: 'INSTAGRAM',
        status: 'PUBLISHED', videoUrl: 'gcs://bucket/social-videos/property-1/reel.mp4',
      });
    prisma.socialMarketingConsent.findUnique.mockResolvedValue({
      approved: true,
      preparedVideoUrl: 'gcs://bucket/social-videos/property-1/reel.mp4',
      preparedCaption: 'caption',
      preparedTitle: 'title',
    });
    storage.getVideoDownloadUrl.mockResolvedValue('https://signed.example/reel.mp4');
    publishing.publish.mockResolvedValue({ externalId: 'provider-post-789' });
    prisma.socialMediaAuditEvent.create.mockRejectedValue(new Error('audit store unavailable'));

    await expect((service as any).publishPost('post-published', 'admin-1'))
      .rejects.toThrow('was published, but post-processing failed.');

    expect(prisma.socialMediaPost.updateMany).toHaveBeenCalledTimes(3);
    expect(prisma.socialMediaPost.updateMany.mock.calls[1][0].data.videoUrl)
      .toBe('gcs://bucket/social-videos/property-1/reel.mp4');
    expect(prisma.socialMediaPost.updateMany.mock.calls[2][0].data.status).toBe('PUBLISHED');
  });

  it('persists a replacement prepared reel before deleting the previously referenced video', async () => {
    const events: string[] = [];
    prisma.socialMarketingConsent.findUnique.mockResolvedValue({
      approved: true,
      preparedVideoUrl: 'old-video-ref',
    });
    remotion.generate.mockResolvedValue({
      videoUrl: 'https://render.example/new.mp4',
      caption: 'new caption',
      videoTitle: 'new title',
      durationSeconds: 30,
    });
    storage.importRemoteVideo.mockResolvedValue('new-video-ref');
    prisma.socialMarketingConsent.update.mockImplementation(async () => {
      events.push('persist');
      return {};
    });
    storage.deleteStoredVideo.mockImplementation(async (ref: string) => {
      events.push('delete:' + ref);
    });

    await service.generate({ propertyId: 'property-1' } as any);

    expect(events).toEqual(['persist', 'delete:old-video-ref']);
    expect(prisma.socialMarketingConsent.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { propertyId: 'property-1' },
      data: expect.objectContaining({ preparedVideoUrl: 'new-video-ref' }),
    }));
  });

  it('keeps the old prepared video and cleans up the new upload when replacement persistence fails', async () => {
    prisma.socialMarketingConsent.findUnique.mockResolvedValue({
      approved: true,
      preparedVideoUrl: 'old-video-ref',
    });
    remotion.generate.mockResolvedValue({
      videoUrl: 'https://render.example/new.mp4',
      caption: 'new caption',
      videoTitle: 'new title',
      durationSeconds: 30,
    });
    storage.importRemoteVideo.mockResolvedValue('new-video-ref');
    prisma.socialMarketingConsent.update.mockRejectedValue(new Error('database unavailable'));

    await expect(service.generate({ propertyId: 'property-1' } as any))
      .rejects.toThrow('database unavailable');

    expect(storage.deleteStoredVideo).toHaveBeenCalledTimes(1);
    expect(storage.deleteStoredVideo).toHaveBeenCalledWith('new-video-ref');
    expect(storage.deleteStoredVideo).not.toHaveBeenCalledWith('old-video-ref');
  });


  it('manually confirms an ambiguous post as published only with a provider ID and records an audit event', async () => {
    prisma.$transaction.mockImplementation(async (callback: (tx: any) => Promise<any>) => callback(prisma));
    prisma.socialMediaPost.findUnique
      .mockResolvedValueOnce({
        id: 'post-ambiguous', propertyId: 'property-1', platform: 'INSTAGRAM',
        status: 'FAILED', error: 'RECONCILIATION_REQUIRED: timeout',
      })
      .mockResolvedValueOnce({
        id: 'post-ambiguous', propertyId: 'property-1', platform: 'INSTAGRAM',
        status: 'PUBLISHED', externalId: 'ig-published-123',
      });
    prisma.socialMediaPost.updateMany.mockResolvedValue({ count: 1 });
    prisma.socialMediaAuditEvent.create.mockResolvedValue({});

    const result = await service.reconcilePost('post-ambiguous', 'admin-1', {
      outcome: 'PUBLISHED', externalId: 'ig-published-123', note: 'Verified in Instagram account',
    } as any);

    expect(prisma.socialMediaPost.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        id: 'post-ambiguous', status: 'FAILED',
        error: { startsWith: 'RECONCILIATION_REQUIRED:' },
      }),
      data: expect.objectContaining({
        status: 'PUBLISHED', externalId: 'ig-published-123', error: null,
      }),
    }));
    expect(prisma.socialMediaAuditEvent.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        eventType: 'POST_MANUALLY_CONFIRMED_PUBLISHED',
        actorId: 'admin-1',
        postId: 'post-ambiguous',
      }),
    }));
    expect(result.status).toBe('PUBLISHED');
  });

  it('keeps a manually confirmed non-published post failed and eligible only for explicit admin retry', async () => {
    prisma.$transaction.mockImplementation(async (callback: (tx: any) => Promise<any>) => callback(prisma));
    prisma.socialMediaPost.findUnique
      .mockResolvedValueOnce({
        id: 'post-ambiguous', propertyId: 'property-1', platform: 'FACEBOOK',
        status: 'FAILED', error: 'RECONCILIATION_REQUIRED: timeout',
      })
      .mockResolvedValueOnce({
        id: 'post-ambiguous', propertyId: 'property-1', platform: 'FACEBOOK',
        status: 'FAILED', error: 'MANUALLY_CONFIRMED_NOT_PUBLISHED: Checked page videos',
      });
    prisma.socialMediaPost.updateMany.mockResolvedValue({ count: 1 });
    prisma.socialMediaAuditEvent.create.mockResolvedValue({});

    const result = await service.reconcilePost('post-ambiguous', 'admin-1', {
      outcome: 'NOT_PUBLISHED', note: 'Checked Facebook page videos',
    } as any);

    expect(prisma.socialMediaPost.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        status: 'FAILED',
        error: 'MANUALLY_CONFIRMED_NOT_PUBLISHED: Checked Facebook page videos',
        nextRetryAt: null,
      }),
    }));
    expect(prisma.socialMediaAuditEvent.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ eventType: 'POST_MANUALLY_CONFIRMED_NOT_PUBLISHED' }),
    }));
    expect(result.status).toBe('FAILED');
  });

  it('refuses to reconcile an ambiguous post as published without a provider ID', async () => {
    await expect(service.reconcilePost('post-ambiguous', 'admin-1', {
      outcome: 'PUBLISHED', note: 'I checked the provider',
    } as any)).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.socialMediaPost.updateMany).not.toHaveBeenCalled();
  });

  it('does not overwrite a post that is no longer awaiting reconciliation', async () => {
    prisma.socialMediaPost.findUnique.mockResolvedValue({
      id: 'post-ambiguous', propertyId: 'property-1', platform: 'YOUTUBE',
      status: 'PUBLISHED', externalId: 'yt-existing',
    });

    await expect(service.reconcilePost('post-ambiguous', 'admin-1', {
      outcome: 'NOT_PUBLISHED', note: 'Provider lookup was performed',
    } as any)).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.socialMediaPost.updateMany).not.toHaveBeenCalled();
  });


  it('returns read-only provider candidates without resolving an ambiguous post', async () => {
    const attemptedAt = new Date('2026-12-02T10:00:00Z');
    prisma.socialMediaPost.findUnique.mockResolvedValueOnce({
      id: 'post-ambiguous',
      platform: 'INSTAGRAM',
      status: 'FAILED',
      error: 'RECONCILIATION_REQUIRED: provider outcome unknown',
      caption: 'A property caption',
      lastAttemptAt: attemptedAt,
      updatedAt: attemptedAt,
    });
    publishing.findRecentPublications.mockResolvedValueOnce([
      { externalId: 'ig-123', text: '  A   PROPERTY\nCAPTION  ', createdAt: '2026-12-02T10:01:00Z', url: 'https://instagram.example/ig-123' },
    ]);

    const result = await service.getReconciliationCandidates('post-ambiguous');

    expect(result.outcome).toBe('CANDIDATES_FOUND');
    expect(result.candidates[0].exactCaptionMatch).toBe(true);
    expect(result.warning).toContain('not proof of publication or non-publication');
    expect(prisma.socialMediaPost.updateMany).not.toHaveBeenCalled();
    expect(prisma.socialMediaAuditEvent.create).not.toHaveBeenCalled();
  });

  it('does not allow provider lookup for a post outside reconciliation state', async () => {
    prisma.socialMediaPost.findUnique.mockResolvedValueOnce({
      id: 'post-published', status: 'PUBLISHED',
    });
    await expect(service.getReconciliationCandidates('post-published'))
      .rejects.toBeInstanceOf(BadRequestException);
    expect(publishing.findRecentPublications).not.toHaveBeenCalled();
  });

});
