import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, SocialPlatform, SocialPostStatus } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../database/prisma.service';
import { GenerateVideoDto } from './dto/generate-video.dto';
import { PublishPostDto } from './dto/publish-post.dto';
import { SocialSettingsDto } from './dto/social-settings.dto';
import { PublishingService } from './publishing/publishing.service';
import { SocialMediaStorageService } from './social-media.storage.service';
import { RemotionVideoService } from './video/remotion-video.service';
import { VideoTemplateService, PropertyVideoData } from './video/video-template.service';
import { SocialProviderAmbiguousError } from './publishing/social-provider.errors';
import { ReconcilePostDto, SocialReconciliationOutcome } from './dto/reconcile-post.dto';

@Injectable()
export class SocialMediaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly remotionVideo: RemotionVideoService,
    private readonly publishing: PublishingService,
    private readonly storage: SocialMediaStorageService,
    private readonly template: VideoTemplateService,
  ) {}

  async generate(dto: GenerateVideoDto) {
    const consent = await this.requireConsent(dto.propertyId);
    const generated = await this.remotionVideo.generate(dto.propertyId);
    // Keep the completed self-hosted Remotion render in our
    // Firebase storage before presenting it to the admin for review/publish.
    const videoRef = await this.storage.importRemoteVideo(
      generated.videoUrl,
      dto.propertyId,
    );
    await this.replacePreparedVideo(dto.propertyId, consent.preparedVideoUrl, videoRef, {
      preparedCaption: generated.caption,
      preparedTitle: generated.videoTitle,
    });
    return { ...generated, videoUrl: await this.storage.getVideoDownloadUrl(videoRef) };
  }

  async usePropertyVideo(propertyId: string, actorId: string, body: { title?: string; caption?: string }) {
    const consent = await this.requireConsent(propertyId);
    const property = await this.prisma.property.findUnique({
      where: { id: propertyId },
      select: { videoUrl: true },
    });
    if (!property) throw new NotFoundException('Property not found.');
    if (!property.videoUrl) throw new BadRequestException('This property does not have a video tour yet.');

    // Never publish the raw property tour from this action. Render it through
    // the same branded Remotion pipeline so the primary photo is the opening
    // cover and the property video receives the RentItEase text overlays.
    const generated = await this.remotionVideo.generate(propertyId);
    const videoRef = await this.storage.importRemoteVideo(
      generated.videoUrl,
      propertyId,
    );
    const title = body.title?.trim() || generated.videoTitle;
    const caption = body.caption?.trim() || generated.caption;
    this.validatePlatformContent(SocialPlatform.INSTAGRAM, title, caption);

    await this.replacePreparedVideo(propertyId, consent.preparedVideoUrl, videoRef, {
      preparedTitle: title,
      preparedCaption: caption,
    });
    await this.audit(propertyId, actorId, 'PROPERTY_VIDEO_REEL_GENERATED', undefined, {
      sourceVideoUrl: property.videoUrl,
      preparedVideoUrl: videoRef,
      renderId: generated.renderId,
    });
    return {
      ...generated,
      videoUrl: await this.storage.getVideoDownloadUrl(videoRef),
      videoTitle: title,
      caption,
      source: 'REMOTION_PROPERTY_VIDEO',
    };
  }

  async uploadPreparedReel(propertyId: string, actorId: string, file: Express.Multer.File | undefined, body: { title?: string; caption?: string }) {
    await this.requireConsent(propertyId);
    if (!file?.buffer?.length) throw new BadRequestException('Choose a reel video to upload.');
    if (file.size > 100 * 1024 * 1024) throw new BadRequestException('Reel must be 100 MB or smaller.');
    const property = await this.prisma.property.findUnique({ where: { id: propertyId }, select: { title: true } });
    if (!property) throw new NotFoundException('Property not found.');
    const videoRef = await this.storage.uploadBuffer(file.buffer, propertyId, file.mimetype || 'video/mp4');
    const title = body.title?.trim() || property.title || 'RentItEase property tour';
    const caption = body.caption?.trim() || '';
    this.validatePlatformContent(SocialPlatform.INSTAGRAM, title, caption);
    const latestConsent = await this.requireConsent(propertyId);
    await this.replacePreparedVideo(propertyId, latestConsent.preparedVideoUrl, videoRef, {
      preparedTitle: title,
      preparedCaption: caption,
    });
    await this.audit(propertyId, actorId, 'PREPARED_REEL_UPLOADED', undefined, { videoRef, bytes: file.size });
    return { videoUrl: await this.storage.getVideoDownloadUrl(videoRef), videoTitle: title, caption, source: 'UPLOADED_REEL' };
  }

  async publish(dto: PublishPostDto & { propertyId: string; actorId: string }) {
    // Publishing is always an explicit admin action. Automatic property
    // processing only prepares reviewable content and never selects a platform.
    const post = await this.createPost(dto);
    return this.publishPost(post.id, dto.actorId);
  }

  async saveOwnerConsent(dto: { propertyId: string; ownerId: string; approved: boolean; consentVersion?: string }) {
    const property = await this.prisma.property.findFirst({ where: { id: dto.propertyId, ownerId: dto.ownerId }, select: { id: true } });
    if (!property) throw new NotFoundException('Property not found or does not belong to the authenticated owner.');
    const consent = await this.prisma.socialMarketingConsent.upsert({
      where: { propertyId: dto.propertyId },
      create: { propertyId: dto.propertyId, ownerId: dto.ownerId, approved: dto.approved, consentVersion: dto.consentVersion || '1.0', consentedAt: dto.approved ? new Date() : null, revokedAt: dto.approved ? null : new Date() },
      update: { approved: dto.approved, consentVersion: dto.consentVersion || '1.0', consentedAt: dto.approved ? new Date() : undefined, revokedAt: dto.approved ? null : new Date() },
    });
    if (!dto.approved) {
      const cancelled = await this.prisma.socialMediaPost.updateMany({
        where: {
          propertyId: dto.propertyId,
          status: { in: [SocialPostStatus.PENDING, SocialPostStatus.READY, SocialPostStatus.FAILED] },
          AND: [{
            OR: [
              { error: null },
              { NOT: { error: { startsWith: 'RECONCILIATION_REQUIRED:' } } },
            ],
          }],
        },
        data: { status: SocialPostStatus.CANCELLED, scheduledAt: null, nextRetryAt: null, processingToken: null, processingLeaseUntil: null },
      });
      if (cancelled.count) await this.audit(dto.propertyId, dto.ownerId, 'CONSENT_REVOKED_POSTS_CANCELLED', undefined, { count: cancelled.count });
    } else {
      await this.audit(dto.propertyId, dto.ownerId, 'CONSENT_GRANTED', undefined, { consentVersion: consent.consentVersion });
    }
    return consent;
  }

  async getOwnerConsent(propertyId: string, ownerId: string) {
    const property = await this.prisma.property.findFirst({
      where: { id: propertyId, ownerId },
      select: { id: true },
    });
    if (!property)
      throw new NotFoundException(
        'Property not found or does not belong to the authenticated owner.',
      );

    const consent = await this.prisma.socialMarketingConsent.findUnique({
      where: { propertyId },
    });
    if (!consent?.preparedVideoUrl) return consent;
    return {
      ...consent,
      preparedVideoUrl: await this.storage.getVideoDownloadUrl(consent.preparedVideoUrl),
    };
  }

  async onPropertyApproved(propertyId: string) {
    const consent = await this.prisma.socialMarketingConsent.findUnique({
      where: { propertyId },
    });
    if (!consent?.approved) {
      return {
        skipped: true,
        reason: 'Owner social-marketing consent is required before content can be prepared.',
      };
    }

    const generated = await this.remotionVideo.generate(propertyId);
    const videoRef = await this.storage.importRemoteVideo(
      generated.videoUrl,
      propertyId,
    );
    await this.replacePreparedVideo(propertyId, consent.preparedVideoUrl, videoRef, {
      preparedCaption: generated.caption,
      preparedTitle: generated.videoTitle,
    });
    await this.audit(propertyId, 'system', 'REEL_AUTO_GENERATED', undefined, {
      videoRef,
      durationSeconds: generated.durationSeconds,
      source: 'REMOTION_PROPERTY_APPROVAL',
    });
    return {
      skipped: false,
      reviewRequired: true,
      propertyId,
      videoUrl: await this.storage.getVideoDownloadUrl(videoRef),
      caption: generated.caption,
      videoTitle: generated.videoTitle,
      durationSeconds: generated.durationSeconds,
      message: 'Reel prepared automatically. Admin review and platform selection are required before publishing.',
    };
  }

  async settings() {
    const saved = await this.prisma.socialMediaSetting.findUnique({
      where: { key: 'marketing' },
    });
    const savedValue = (saved?.value ?? {}) as Record<string, unknown>;
    return {
      mode:
        savedValue.mode ||
        process.env.SOCIAL_AUTOMATION_MODE ||
        'GENERATE_ONLY',
      instagramEnabled: Boolean(
        process.env.INSTAGRAM_ACCESS_TOKEN && process.env.INSTAGRAM_USER_ID,
      ),
      facebookEnabled: Boolean(
        process.env.FACEBOOK_PAGE_ACCESS_TOKEN && process.env.FACEBOOK_PAGE_ID,
      ),
      youtubeEnabled: Boolean(
        process.env.YOUTUBE_CLIENT_ID &&
        process.env.YOUTUBE_CLIENT_SECRET &&
        process.env.YOUTUBE_REFRESH_TOKEN,
      ),
      defaultTemplate: savedValue.defaultTemplate || 'PROPERTY_REEL_9_16',
      automaticPublishing: false,
    };
  }

  async listProperties(page = 1, limit = 20) {
    const safePage = Math.max(1, page);
    const safeLimit = Math.min(100, Math.max(1, limit));
    const [data, total] = await this.prisma.$transaction([
      this.prisma.property.findMany({
        where: { socialMarketingConsent: { approved: true } },
        select: {
          id: true, title: true, city: true, locality: true, createdAt: true, videoUrl: true,
          owner: { select: { id: true, fullName: true } },
          socialMarketingConsent: { select: { id: true, approved: true, consentVersion: true, consentedAt: true, preparedVideoUrl: true, preparedCaption: true, preparedTitle: true, preparedAt: true } },
          images: { where: { isPrimary: true }, select: { id: true, imageUrl: true }, take: 1 },
        },
        orderBy: { createdAt: 'desc' },
        skip: (safePage - 1) * safeLimit,
        take: safeLimit,
      }),
      this.prisma.property.count({ where: { socialMarketingConsent: { approved: true } } }),
    ]);
    const resolvedData = await Promise.all(data.map(async (property) => ({
      ...property,
      socialMarketingConsent: property.socialMarketingConsent
        ? {
            ...property.socialMarketingConsent,
            preparedVideoUrl: property.socialMarketingConsent.preparedVideoUrl
              ? await this.storage.getVideoDownloadUrl(property.socialMarketingConsent.preparedVideoUrl)
              : null,
          }
        : property.socialMarketingConsent,
    })));
    return { data: resolvedData, pagination: { page: safePage, limit: safeLimit, total, totalPages: Math.ceil(total / safeLimit) } };
  }

  async analytics() {
    const [totalPosts, published, failed, pending, instagram, facebook, youtube, engagement] = await Promise.all([
      this.prisma.socialMediaPost.count(),
      this.prisma.socialMediaPost.count({ where: { status: SocialPostStatus.PUBLISHED } }),
      this.prisma.socialMediaPost.count({ where: { status: SocialPostStatus.FAILED } }),
      this.prisma.socialMediaPost.count({ where: { status: SocialPostStatus.PENDING } }),
      this.prisma.socialMediaPost.count({ where: { platform: SocialPlatform.INSTAGRAM } }),
      this.prisma.socialMediaPost.count({ where: { platform: SocialPlatform.FACEBOOK } }),
      this.prisma.socialMediaPost.count({ where: { platform: SocialPlatform.YOUTUBE } }),
      this.prisma.socialAnalyticsSnapshot.aggregate({ _sum: { impressions: true, clicks: true, likes: true, shares: true, leads: true } }),
    ]);
    return { totalPosts, published, failed, pending, instagram, facebook, youtube, scheduled: pending, engagement: {
      impressions: engagement._sum.impressions ?? 0, clicks: engagement._sum.clicks ?? 0, likes: engagement._sum.likes ?? 0, shares: engagement._sum.shares ?? 0, leads: engagement._sum.leads ?? 0,
    } };
  }

  async recordAnalytics(
    postId: string,
    actorId: string,
    metrics: {
      impressions?: number;
      clicks?: number;
      likes?: number;
      shares?: number;
      leads?: number;
    },
  ) {
    const post = await this.prisma.socialMediaPost.findUnique({
      where: { id: postId },
    });
    if (!post) throw new NotFoundException('Social post not found.');
    const snapshot = await this.prisma.socialAnalyticsSnapshot.create({
      data: {
        postId,
        platform: post.platform,
        impressions: metrics.impressions ?? 0,
        clicks: metrics.clicks ?? 0,
        likes: metrics.likes ?? 0,
        shares: metrics.shares ?? 0,
        leads: metrics.leads ?? 0,
      },
    });
    await this.audit(
      post.propertyId,
      actorId,
      'ANALYTICS_RECORDED',
      postId,
      metrics,
    );
    return snapshot;
  }

  async updateSettings(dto: SocialSettingsDto) {
    const value = { ...dto, automaticPublishing: false };
    await this.prisma.socialMediaSetting.upsert({
      where: { key: 'marketing' },
      create: { key: 'marketing', value },
      update: { value },
    });
    return { ...value, persisted: true };
  }

  async schedule(
    dto: PublishPostDto & {
      propertyId: string;
      actorId: string;
      scheduledAt: Date;
    },
  ) {
    if (dto.scheduledAt <= new Date())
      throw new BadRequestException('Schedule time must be in the future.');
    const post = await this.createPost(dto);
    await this.prisma.socialMediaPost.update({
      where: { id: post.id },
      data: { scheduledAt: dto.scheduledAt },
    });
    await this.audit(dto.propertyId, dto.actorId, 'POST_SCHEDULED', post.id, {
      scheduledAt: dto.scheduledAt.toISOString(),
    });
    return { ...post, scheduledAt: dto.scheduledAt };
  }

  async processDuePosts() {
    const now = new Date();

    // An expired PUBLISHING lease means the worker may have died after the
    // provider accepted the post. Never reclaim it for another publish attempt:
    // move it to the same explicit reconciliation queue used for ambiguous
    // provider responses.
    const expiredPublishing = await this.prisma.socialMediaPost.findMany({
      where: {
        status: SocialPostStatus.PUBLISHING,
        OR: [{ processingLeaseUntil: { lt: now } }, { processingLeaseUntil: null }],
      },
      select: { id: true, propertyId: true, platform: true },
      take: 50,
      orderBy: { processingLeaseUntil: 'asc' },
    });
    for (const stale of expiredPublishing) {
      const transitioned = await this.prisma.socialMediaPost.updateMany({
        where: {
          id: stale.id,
          status: SocialPostStatus.PUBLISHING,
          OR: [{ processingLeaseUntil: { lt: now } }, { processingLeaseUntil: null }],
        },
        data: {
          status: SocialPostStatus.FAILED,
          error: 'RECONCILIATION_REQUIRED: processing lease expired; provider publication outcome is unknown.',
          nextRetryAt: null,
          processingToken: null,
          processingLeaseUntil: null,
        },
      });
      if (transitioned.count === 1) {
        await this.audit(
          stale.propertyId,
          'system',
          'POST_RECONCILIATION_REQUIRED',
          stale.id,
          { platform: stale.platform, reason: 'PROCESSING_LEASE_EXPIRED' },
        );
      }
    }

    const candidates = await this.prisma.socialMediaPost.findMany({
      where: {
        attemptCount: { lt: 3 },
        AND: [
          { OR: [
            { status: SocialPostStatus.PENDING, scheduledAt: { lte: now } },
            { status: SocialPostStatus.READY, scheduledAt: { lte: now } },
            { status: SocialPostStatus.FAILED, nextRetryAt: { lte: now } },
          ] },
          { OR: [
            { error: null },
            { NOT: { error: { startsWith: 'RECONCILIATION_REQUIRED:' } } },
          ] },
        ],
      },
      select: { id: true }, take: 20, orderBy: { scheduledAt: 'asc' },
    });
    const results = [];
    for (const post of candidates) {
      try { results.push(await this.publishPost(post.id, 'system')); } catch { results.push({ id: post.id, failed: true }); }
    }
    return results;
  }

  async reconcilePost(postId: string, actorId: string, dto: ReconcilePostDto) {
    const note = dto.note?.trim();
    if (!note || note.length < 8) throw new BadRequestException('A reconciliation note of at least 8 characters is required.');

    if (dto.outcome === SocialReconciliationOutcome.PUBLISHED && !dto.externalId?.trim()) {
      throw new BadRequestException('The provider publication ID is required when confirming a published post.');
    }
    if (dto.outcome === SocialReconciliationOutcome.NOT_PUBLISHED && dto.externalId) {
      throw new BadRequestException('Do not supply a provider publication ID when confirming that no publication exists.');
    }

    const current = await this.prisma.socialMediaPost.findUnique({ where: { id: postId } });
    if (!current) throw new NotFoundException('Social post not found.');
    if (current.status !== SocialPostStatus.FAILED || !current.error?.startsWith('RECONCILIATION_REQUIRED:')) {
      throw new BadRequestException('Only posts awaiting provider reconciliation can be resolved.');
    }

    const published = dto.outcome === SocialReconciliationOutcome.PUBLISHED;
    // Persist the resolution and its audit record together. A failed audit write
    // must not leave an operator decision committed without its audit trail.
    await this.prisma.$transaction(async (tx) => {
      const resolution = await tx.socialMediaPost.updateMany({
        where: {
          id: postId,
          status: SocialPostStatus.FAILED,
          error: { startsWith: 'RECONCILIATION_REQUIRED:' },
        },
        data: published
          ? {
              status: SocialPostStatus.PUBLISHED,
              externalId: dto.externalId!.trim(),
              publishedAt: new Date(),
              error: null,
              nextRetryAt: null,
              processingToken: null,
              processingLeaseUntil: null,
            }
          : {
              status: SocialPostStatus.FAILED,
              error: 'MANUALLY_CONFIRMED_NOT_PUBLISHED: ' + note,
              nextRetryAt: null,
              processingToken: null,
              processingLeaseUntil: null,
            },
      });
      if (resolution.count !== 1) {
        throw new BadRequestException('This post was changed by another operation; reload it before reconciling.');
      }

      await tx.socialMediaAuditEvent.create({
        data: {
          propertyId: current.propertyId,
          actorId,
          eventType: published ? 'POST_MANUALLY_CONFIRMED_PUBLISHED' : 'POST_MANUALLY_CONFIRMED_NOT_PUBLISHED',
          postId,
          details: {
            platform: current.platform,
            ...(published ? { externalId: dto.externalId!.trim() } : {}),
            note,
          } as Prisma.InputJsonValue,
        },
      });
    });
    const resolved = await this.prisma.socialMediaPost.findUnique({ where: { id: postId } });
    return published ? this.withResolvedPostVideoUrl(resolved) : resolved;
  }


  async getReconciliationCandidates(postId: string) {
    const post = await this.prisma.socialMediaPost.findUnique({ where: { id: postId } });
    if (!post) throw new NotFoundException('Social post not found.');
    if (post.status !== SocialPostStatus.FAILED || !post.error?.startsWith('RECONCILIATION_REQUIRED:')) {
      throw new BadRequestException('Only posts awaiting provider reconciliation can be inspected.');
    }
    const attemptedAt = post.lastAttemptAt || post.updatedAt;
    const after = new Date(attemptedAt.getTime() - 10 * 60 * 1000);
    const before = new Date();
    const candidates = await this.publishing.findRecentPublications(post.platform, { after, before });
    const normalize = (value: string) => value.replace(/\s+/g, ' ').trim().toLocaleLowerCase();
    const expectedCaption = normalize(post.caption || '');
    return {
      postId: post.id,
      platform: post.platform,
      lookupWindow: { after: after.toISOString(), before: before.toISOString() },
      outcome: candidates.length ? 'CANDIDATES_FOUND' : 'NO_MATCHING_MEDIA_RETURNED',
      warning: 'This read-only lookup is not proof of publication or non-publication. Provider indexing, permissions, pagination and caption edits can affect results. An administrator must inspect the provider record before resolving the post.',
      candidates: candidates.map((candidate) => ({
        ...candidate,
        exactCaptionMatch: Boolean(expectedCaption) && normalize(candidate.text).includes(expectedCaption),
      })),
    };
  }

  async retry(postId: string, actorId: string) {
    const post = await this.prisma.socialMediaPost.findUnique({
      where: { id: postId },
    });
    if (!post) throw new NotFoundException('Social post not found.');
    if (post.status !== SocialPostStatus.FAILED)
      throw new BadRequestException('Only failed posts can be retried.');
    if (post.error?.startsWith('RECONCILIATION_REQUIRED:'))
      throw new BadRequestException('This post requires provider reconciliation before it can be retried.');
    if (post.attemptCount >= post.maxAttempts)
      throw new BadRequestException('Maximum retry attempts reached.');
    return this.publishPost(postId, actorId);
  }

  private validatePlatformContent(platform: SocialPlatform, title: string, caption: string) {
    if (/<script\b|javascript:/i.test(title + '\n' + caption)) throw new BadRequestException('Social content contains disallowed script content.');
    const limits: Record<SocialPlatform, number> = {
      [SocialPlatform.INSTAGRAM]: 2200,
      [SocialPlatform.FACEBOOK]: 63206,
      [SocialPlatform.YOUTUBE]: 5000,
    };
    if (title.length > 100) throw new BadRequestException('Social title exceeds the 100 character platform limit.');
    if (caption.length > limits[platform]) throw new BadRequestException('Social caption exceeds the selected platform limit.');
    const hashtagCount = (caption.match(/#[A-Za-z0-9_]+/g) || []).length;
    if (hashtagCount > 30) throw new BadRequestException('Too many hashtags in social caption.');
  }

  private async replacePreparedVideo(
    propertyId: string,
    previousVideoRef: string | null | undefined,
    nextVideoRef: string,
    content: { preparedTitle?: string; preparedCaption?: string },
  ) {
    try {
      await this.prisma.socialMarketingConsent.update({
        where: { propertyId },
        data: {
          ...content,
          preparedVideoUrl: nextVideoRef,
          preparedAt: new Date(),
        },
      });
    } catch (error) {
      // The previous reference remains valid if the database update fails.
      // Delete only the new object that was never committed as the prepared reel.
      await this.storage.deleteStoredVideo(nextVideoRef);
      throw error;
    }

    // Delete the old object only after the database durably references the new one.
    if (previousVideoRef && previousVideoRef !== nextVideoRef) {
      await this.storage.deleteStoredVideo(previousVideoRef);
    }
  }

  private async requireConsent(propertyId: string) {
    const consent = await this.prisma.socialMarketingConsent.findUnique({ where: { propertyId } });
    if (!consent?.approved) throw new BadRequestException('Owner marketing consent is required before preparing content.');
    return consent;
  }

  private async createPost(
    dto: PublishPostDto & { propertyId: string; actorId: string },
  ) {
    const consent = await this.prisma.socialMarketingConsent.findUnique({
      where: { propertyId: dto.propertyId },
    });
    if (!consent?.approved)
      throw new BadRequestException(
        'Owner marketing consent is required before publishing.',
      );
    const property = await this.prisma.property.findUnique({
      where: { id: dto.propertyId },
      include: { images: { orderBy: { displayOrder: 'asc' } } },
    });
    if (!property) throw new NotFoundException('Property not found.');

    const templateData: PropertyVideoData = {
      title: property.title,
      description: property.description,
      price: property.price.toString(),
      city: property.city,
      locality: property.locality,
      bedrooms: property.bedrooms,
      bathrooms: property.bathrooms,
      area: property.area,
      propertyType: property.propertyType,
      furnishing: property.furnishing,
      parking: property.parking,
      petFriendly: property.petFriendly,
      address: property.address,
      imageUrls: property.images.map((image) => image.imageUrl).filter(Boolean),
    };
    const autoCaption = this.template.buildPlatformCaption(templateData, dto.platform);
    const autoTitle = this.template.buildTitle(templateData, dto.platform);
    this.validatePlatformContent(dto.platform as SocialPlatform, dto.title?.trim() || autoTitle, dto.caption?.trim() || autoCaption);
    const idempotencyKey = [dto.propertyId, dto.platform, consent.id, consent.preparedAt?.toISOString() || 'none'].join(':');
    const post = await this.prisma.socialMediaPost.upsert({
      where: { idempotencyKey },
      create: { propertyId: dto.propertyId, consentId: consent.id, platform: dto.platform as SocialPlatform, idempotencyKey, caption: dto.caption?.trim() || autoCaption },
      update: { caption: dto.caption?.trim() || autoCaption, consentId: consent.id },
    });
    // Keep the platform-specific generated title with the prepared content so
    // the publisher can use it immediately. Manual admin text still wins.
    await this.prisma.socialMarketingConsent.update({
      where: { propertyId: dto.propertyId },
      data: {
        preparedTitle: dto.title?.trim() || autoTitle,
        preparedCaption: dto.caption?.trim() || autoCaption,
      },
    });
    await this.audit(dto.propertyId, dto.actorId, 'POST_CREATED', post.id, {
      platform: dto.platform,
    });
    return post;
  }

  private async withResolvedPostVideoUrl(post: any) {
    if (!post?.videoUrl) return post;
    return {
      ...post,
      videoUrl: await this.storage.getVideoDownloadUrl(post.videoUrl),
    };
  }

  private async publishPost(postId: string, actorId: string) {
    const now = new Date();
    const processingToken = randomUUID();
    const claimed = await this.prisma.socialMediaPost.updateMany({
      where: {
        id: postId,
        attemptCount: { lt: 3 },
        AND: [
          { OR: [
            { status: { in: [SocialPostStatus.PENDING, SocialPostStatus.READY, SocialPostStatus.FAILED] }, processingLeaseUntil: null },
            { status: { in: [SocialPostStatus.PENDING, SocialPostStatus.READY, SocialPostStatus.FAILED] }, processingLeaseUntil: { lt: now } },
          ] },
          { OR: [
            { error: null },
            { NOT: { error: { startsWith: 'RECONCILIATION_REQUIRED:' } } },
          ] },
        ],
      },
      data: { status: SocialPostStatus.PUBLISHING, attemptCount: { increment: 1 }, lastAttemptAt: now, nextRetryAt: null, processingToken, processingLeaseUntil: new Date(Date.now() + 10 * 60_000) },
    });
    if (claimed.count !== 1) {
      const current = await this.prisma.socialMediaPost.findUnique({ where: { id: postId } });
      if (current?.status === SocialPostStatus.PUBLISHED) return this.withResolvedPostVideoUrl(current);
      throw new BadRequestException('Social post is already being processed or is not eligible for publishing.');
    }
    const post = await this.prisma.socialMediaPost.findUnique({ where: { id: postId } });
    if (!post) throw new NotFoundException('Social post not found.');
    let filePath: string | undefined;
    let providerAccepted = false;
    let publicationPersisted = false;
    try {
      const consent = await this.prisma.socialMarketingConsent.findUnique({ where: { propertyId: post.propertyId } });
      if (!consent?.approved) throw new BadRequestException('Owner marketing consent has been revoked or is missing.');
      if (!consent.preparedVideoUrl) throw new BadRequestException('No prepared reel is available. Generate and review the reel before publishing.');

      // Persist the exact stable video reference before contacting the provider.
      // Reconciliation must know which asset was submitted even if consent changes.
      const videoReferenceSaved = await this.prisma.socialMediaPost.updateMany({
        where: { id: postId, status: SocialPostStatus.PUBLISHING, processingToken },
        data: { videoUrl: consent.preparedVideoUrl },
      });
      if (videoReferenceSaved.count !== 1) {
        throw new BadRequestException('The publishing claim was lost before the provider request; no publication was attempted.');
      }

      let providerVideoUrl: string | undefined;
      if (post.platform === SocialPlatform.YOUTUBE) {
        filePath = await this.storage.downloadVideo(consent.preparedVideoUrl, post.propertyId);
      } else {
        // Meta fetches the video asynchronously from this temporary signed URL.
        providerVideoUrl = await this.storage.getVideoDownloadUrl(consent.preparedVideoUrl);
      }
      const published = await this.publishing.publish(post.platform as any, {
        videoUrl: providerVideoUrl,
        filePath,
        caption: post.caption || consent.preparedCaption || '',
        title: consent.preparedTitle || 'RentItEase property tour',
      });
      // From this point on, a provider-side publication may exist. Any failure
      // before its ID is durably stored must require reconciliation, never retry.
      providerAccepted = true;
      const saved = await this.prisma.socialMediaPost.updateMany({
        where: { id: postId, processingToken },
        data: {
          status: SocialPostStatus.PUBLISHED,
          videoUrl: consent.preparedVideoUrl,
          externalId: published.externalId,
          publishedAt: new Date(),
          error: null,
          nextRetryAt: null,
          processingToken: null,
          processingLeaseUntil: null,
        },
      });
      if (saved.count !== 1) throw new SocialProviderAmbiguousError('Provider published the post, but the database publication claim could not be confirmed.');
      publicationPersisted = true;
      const result = await this.prisma.socialMediaPost.findUnique({ where: { id: postId } });
      await this.audit(post.propertyId, actorId, 'POST_PUBLISHED', postId, {
        platform: post.platform,
        externalId: published.externalId,
      });
      return this.withResolvedPostVideoUrl(result);
    } catch (error) {
      // Once PUBLISHED is persisted, a later read/audit/cleanup error must not
      // downgrade the post to FAILED or make a second provider upload possible.
      if (publicationPersisted) throw new BadRequestException(post.platform + ' was published, but post-processing failed.');
      const raw = error instanceof Error ? error.message : 'Social provider failure.';
      const message = raw.replace(/https?:\/\/\S+/g, '[redacted-url]').slice(0, 500);
      const ambiguous = providerAccepted || error instanceof SocialProviderAmbiguousError;
      const retryAt = !ambiguous && post.attemptCount < post.maxAttempts
        ? new Date(Date.now() + Math.min(60 * 60_000, 2 ** post.attemptCount * 60_000))
        : null;
      await this.prisma.socialMediaPost.updateMany({
        where: { id: postId, processingToken },
        data: {
          status: SocialPostStatus.FAILED,
          error: ambiguous ? 'RECONCILIATION_REQUIRED: ' + message : message,
          nextRetryAt: retryAt,
          processingToken: null,
          processingLeaseUntil: null,
        },
      });
      await this.audit(post.propertyId, actorId, ambiguous ? 'POST_RECONCILIATION_REQUIRED' : 'POST_FAILED', postId, {
        attemptCount: post.attemptCount,
        retryAt: retryAt?.toISOString(),
        message,
        providerAccepted,
      });
      throw new BadRequestException(post.platform + ' publish failed.');
    } finally {
      await this.storage.cleanupTempFile(filePath);
    }
  }

  private audit(
    propertyId: string,
    actorId: string,
    eventType: string,
    postId?: string,
    details?: Record<string, unknown>,
  ) {
    const jsonDetails = details
      ? (JSON.parse(JSON.stringify(details)) as Prisma.InputJsonValue)
      : undefined;
    return this.prisma.socialMediaAuditEvent.create({
      data: { propertyId, actorId, postId, eventType, details: jsonDetails },
    });
  }
}
