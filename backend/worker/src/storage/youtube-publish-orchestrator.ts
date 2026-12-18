import { confirmYoutubePublication, type YoutubePublicationStore, type YoutubeVideoStatus } from './youtube-publication-confirmation';
import { uploadYoutubeVideo } from './youtube-video-upload-client';
import { fetchYoutubeVideoStatus } from './youtube-status-client';

export type YoutubePublishAsset = {
  id: string;
  ownerId: string;
  objectKey: string;
  contentType: string;
  byteSize: number;
  title: string;
  description: string;
  status: 'AVAILABLE' | 'PUBLISHED' | 'DELETED' | 'PROCESSING';
  youtubePublicationId: string | null;
  marketingConsentActive: boolean;
};

export interface YoutubePublishStore extends YoutubePublicationStore {
  /** Must return only a registered generated-reel asset for this owner. */
  findGeneratedReel(input: { assetId: string; ownerId: string }): Promise<YoutubePublishAsset | null>;
  /** Atomic idempotency claim; duplicate/in-flight attempt IDs must return false. */
  claimAttempt(input: { assetId: string; ownerId: string; attemptId: string }): Promise<boolean>;
  /** Durable transition before any request can transmit video bytes. */
  markUploadStarted(input: { assetId: string; attemptId: string }): Promise<boolean>;
  /** Saves a provider ID immediately after YouTube confirms upload creation. */
  recordProviderVideoId(input: { assetId: string; attemptId: string; videoId: string }): Promise<boolean>;
  /** Loads only an upload whose durable state requires reconciliation. */
  findReconciliation(input: { assetId: string; ownerId: string; attemptId: string }): Promise<{
    providerVideoId: string | null;
    status: 'UPLOADING' | 'RECONCILIATION_REQUIRED';
  } | null>;
  /** Retains the unique claim after any post-start error for operator reconciliation. */
  markReconciliationRequired(input: { assetId: string; attemptId: string }): Promise<void>;
  /** Releases only a claim known not to have uploaded a video. */
  releasePreUploadAttempt(input: { assetId: string; attemptId: string }): Promise<void>;
}

export interface YoutubePublishR2 {
  get(objectKey: string): Promise<{ body: ReadableStream<Uint8Array> } | null>;
}

export interface YoutubePublishCredentials {
  /** Reuses the existing recovery-aware refresh path; token remains server-side. */
  getFreshAccessToken(ownerId: string): Promise<string>;
}

export interface YoutubePublishDependencies {
  store: YoutubePublishStore;
  r2: YoutubePublishR2;
  credentials: YoutubePublishCredentials;
  expectedPrivacy?: 'public' | 'unlisted';
  fetcher?: typeof fetch;
  now?: () => Date;
  wait?: (milliseconds: number) => Promise<void>;
  maxStatusChecks?: number;
}

/**
 * Server-only manual publication pipeline. It accepts an asset ID, never an
 * arbitrary object key. Consent and ownership are revalidated immediately
 * before upload. No original-media deletion is performed here.
 */
export async function publishRegisteredYoutubeReel(input: {
  ownerId: string;
  assetId: string;
  attemptId: string;
  manualApproval: true;
}, dependencies: YoutubePublishDependencies): Promise<{
  publicationId: string;
  url: string;
  publishedAt: Date;
}> {
  if (!input.ownerId || !input.assetId || !input.attemptId ||
      input.ownerId.length > 128 || input.assetId.length > 128 ||
      input.attemptId.length > 128 || input.manualApproval !== true) {
    throw new Error('A valid owner, registered asset, attempt, and manual approval are required.');
  }
  const claimed = await dependencies.store.claimAttempt({
    assetId: input.assetId,
    ownerId: input.ownerId,
    attemptId: input.attemptId,
  });
  if (!claimed) throw new Error('This YouTube publication attempt is already claimed.');

  let uploadStarted = false;
  try {
    const asset = await dependencies.store.findGeneratedReel({
      assetId: input.assetId,
      ownerId: input.ownerId,
    });
    if (!asset || asset.ownerId !== input.ownerId || asset.id !== input.assetId ||
        asset.status !== 'AVAILABLE' || asset.youtubePublicationId) {
      throw new Error('Registered generated reel is unavailable for publication.');
    }
    if (!asset.marketingConsentActive) {
      throw new Error('Active owner marketing consent is required.');
    }
    if (!Number.isSafeInteger(asset.byteSize) || asset.byteSize <= 0 ||
        !asset.objectKey || asset.objectKey.length > 1024 ||
        !/^video\/[A-Za-z0-9.+-]+$/.test(asset.contentType)) {
      throw new Error('Registered generated-reel metadata is invalid.');
    }

    const object = await dependencies.r2.get(asset.objectKey);
    if (!object?.body) throw new Error('Generated reel is missing from private R2 storage.');
    const accessToken = await dependencies.credentials.getFreshAccessToken(input.ownerId);
    const markedUploading = await dependencies.store.markUploadStarted({
      assetId: input.assetId,
      attemptId: input.attemptId,
    });
    if (!markedUploading) throw new Error('The publication attempt could not enter the uploading state.');
    uploadStarted = true;
    const uploaded = await uploadYoutubeVideo({
      accessToken,
      media: object.body,
      contentType: asset.contentType,
      byteSize: asset.byteSize,
      title: asset.title,
      description: asset.description,
      privacyStatus: dependencies.expectedPrivacy ?? 'public',
      fetcher: dependencies.fetcher,
    });

    const recordedProviderId = await dependencies.store.recordProviderVideoId({
      assetId: input.assetId,
      attemptId: input.attemptId,
      videoId: uploaded.videoId,
    });
    if (!recordedProviderId) throw new Error('YouTube upload ID could not be durably recorded; manual reconciliation is required.');

    const maxChecks = dependencies.maxStatusChecks ?? 12;
    if (!Number.isInteger(maxChecks) || maxChecks < 1 || maxChecks > 30) {
      throw new Error('YouTube status-check limit is invalid.');
    }
    const wait = dependencies.wait ?? ((milliseconds: number) =>
      new Promise<void>((resolve) => setTimeout(resolve, milliseconds)));
    let status: YoutubeVideoStatus | undefined;
    for (let check = 0; check < maxChecks; check += 1) {
      status = await fetchYoutubeVideoStatus({
        videoId: uploaded.videoId,
        accessToken,
        fetcher: dependencies.fetcher,
      });
      if (status.status.failureReason || status.status.rejectionReason) {
        throw new Error('YouTube rejected the uploaded video.');
      }
      if (status.status.uploadStatus === 'processed' &&
          status.processingDetails?.processingStatus === 'succeeded' &&
          status.status.privacyStatus === (dependencies.expectedPrivacy ?? 'public')) {
        break;
      }
      if (check < maxChecks - 1) await wait(5000);
    }
    if (!status || status.status.uploadStatus !== 'processed' ||
        status.processingDetails?.processingStatus !== 'succeeded' ||
        status.status.privacyStatus !== (dependencies.expectedPrivacy ?? 'public')) {
      throw new Error('YouTube processing or requested visibility is not yet confirmed; retain the R2 asset for reconciliation.');
    }

    return await confirmYoutubePublication({
      assetId: asset.id,
      attemptId: input.attemptId,
      video: status,
      expectedPrivacy: dependencies.expectedPrivacy ?? 'public',
      publishedAt: (dependencies.now ?? (() => new Date()))(),
      store: dependencies.store,
    });
  } catch (error) {
    // Once upload begins, retain the claim for reconciliation: YouTube may
    // have accepted the video even when the network response was ambiguous.
    if (!uploadStarted) {
      await dependencies.store.releasePreUploadAttempt({
        assetId: input.assetId,
        attemptId: input.attemptId,
      });
    } else {
      await dependencies.store.markReconciliationRequired({
        assetId: input.assetId,
        attemptId: input.attemptId,
      }).catch(() => undefined);
    }
    throw error;
  }
}
