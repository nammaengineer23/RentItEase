import { confirmYoutubePublication, type YoutubePublicationStore } from './youtube-publication-confirmation';
import { fetchYoutubeVideoStatus, type YoutubeStatusFetcher } from './youtube-status-client';
import type { YoutubePublishAsset } from './youtube-publish-orchestrator';

export interface YoutubeReconciliationStore extends YoutubePublicationStore {
  findGeneratedReel(input: { assetId: string; ownerId: string }): Promise<YoutubePublishAsset | null>;
  findReconciliation(input: { assetId: string; ownerId: string; attemptId: string }): Promise<{
    providerVideoId: string | null;
    status: 'UPLOADING' | 'RECONCILIATION_REQUIRED';
  } | null>;
  markReconciliationRequired(input: { assetId: string; attemptId: string }): Promise<void>;
}

/**
 * Reconciles only a provider video ID durably recorded against the exact
 * owner/asset/attempt. It never re-uploads. If no ID was returned by YouTube,
 * the ambiguous result is deliberately held for manual review.
 */
export async function reconcileYoutubePublishAttempt(input: {
  ownerId: string;
  assetId: string;
  attemptId: string;
}, dependencies: {
  store: YoutubeReconciliationStore;
  getFreshAccessToken(ownerId: string): Promise<string>;
  expectedPrivacy?: 'public' | 'unlisted';
  fetcher?: YoutubeStatusFetcher;
  now?: () => Date;
}): Promise<{ status: 'PUBLISHED' | 'WAITING_FOR_YOUTUBE' | 'MANUAL_REVIEW_REQUIRED'; publicationId?: string; url?: string }> {
  if (!input.ownerId || !input.assetId || !input.attemptId) {
    throw new Error('Owner, asset, and attempt identifiers are required.');
  }
  const [asset, attempt] = await Promise.all([
    dependencies.store.findGeneratedReel({ assetId: input.assetId, ownerId: input.ownerId }),
    dependencies.store.findReconciliation({
      assetId: input.assetId, ownerId: input.ownerId, attemptId: input.attemptId,
    }),
  ]);
  if (!asset || asset.ownerId !== input.ownerId || asset.id !== input.assetId ||
      asset.status !== 'AVAILABLE' || asset.youtubePublicationId) {
    throw new Error('Registered generated reel is unavailable for reconciliation.');
  }
  if (!attempt) throw new Error('No matching active reconciliation attempt exists.');
  if (!asset.marketingConsentActive) {
    await dependencies.store.markReconciliationRequired({ assetId: input.assetId, attemptId: input.attemptId });
    return { status: 'MANUAL_REVIEW_REQUIRED' };
  }
  if (!attempt.providerVideoId) {
    await dependencies.store.markReconciliationRequired({ assetId: input.assetId, attemptId: input.attemptId });
    return { status: 'MANUAL_REVIEW_REQUIRED' };
  }

  const accessToken = await dependencies.getFreshAccessToken(input.ownerId);
  const video = await fetchYoutubeVideoStatus({
    videoId: attempt.providerVideoId,
    accessToken,
    fetcher: dependencies.fetcher,
  });
  if (video.status.failureReason || video.status.rejectionReason) {
    await dependencies.store.markReconciliationRequired({ assetId: input.assetId, attemptId: input.attemptId });
    return { status: 'MANUAL_REVIEW_REQUIRED' };
  }
  if (video.status.uploadStatus !== 'processed' ||
      video.processingDetails?.processingStatus !== 'succeeded' ||
      video.status.privacyStatus !== (dependencies.expectedPrivacy ?? 'public')) {
    await dependencies.store.markReconciliationRequired({ assetId: input.assetId, attemptId: input.attemptId });
    return { status: 'WAITING_FOR_YOUTUBE' };
  }

  const publication = await confirmYoutubePublication({
    assetId: input.assetId,
    attemptId: input.attemptId,
    video,
    expectedPrivacy: dependencies.expectedPrivacy ?? 'public',
    publishedAt: (dependencies.now ?? (() => new Date()))(),
    store: dependencies.store,
  });
  return { status: 'PUBLISHED', ...publication };
}
