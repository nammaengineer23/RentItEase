export type YoutubeVideoStatus = {
  id: string;
  status: {
    uploadStatus?: string;
    privacyStatus?: string;
    failureReason?: string;
    rejectionReason?: string;
  };
  processingDetails?: { processingStatus?: string };
};

export type ConfirmedYoutubePublication = {
  publicationId: string;
  url: string;
  publishedAt: Date;
};

export interface YoutubePublicationStore {
  recordConfirmedPublication(input: {
    assetId: string;
    attemptId: string;
    publicationId: string;
    url: string;
    publishedAt: Date;
  }): Promise<boolean>;
}

/**
 * Persists publication metadata only after YouTube reports a completed,
 * successful upload and processing, with the requested visibility confirmed.
 * This function deliberately has no R2 delete capability.
 */
export async function confirmYoutubePublication(input: {
  assetId: string;
  attemptId: string;
  video: YoutubeVideoStatus;
  expectedPrivacy?: 'public' | 'unlisted';
  publishedAt: Date;
  store: YoutubePublicationStore;
}): Promise<ConfirmedYoutubePublication> {
  if (!input.assetId || !input.video.id || input.video.id.length > 128) {
    throw new Error('A valid asset and YouTube video ID are required.');
  }
  if (!Number.isFinite(input.publishedAt.getTime())) {
    throw new Error('A valid YouTube publication timestamp is required.');
  }
  const status = input.video.status;
  if (status.failureReason || status.rejectionReason) {
    throw new Error('YouTube reports a failed or rejected upload.');
  }
  if (status.uploadStatus !== 'processed') {
    throw new Error('YouTube upload is not confirmed as processed.');
  }
  if (input.video.processingDetails?.processingStatus !== 'succeeded') {
    throw new Error('YouTube video processing is not confirmed as successful.');
  }
  const expectedPrivacy = input.expectedPrivacy ?? 'public';
  if (status.privacyStatus !== expectedPrivacy) {
    throw new Error('YouTube visibility does not match the required privacy setting.');
  }
  const publication = {
    publicationId: input.video.id,
    url: 'https://www.youtube.com/watch?v=' + encodeURIComponent(input.video.id),
    publishedAt: input.publishedAt,
  };
  const persisted = await input.store.recordConfirmedPublication({
    assetId: input.assetId,
    attemptId: input.attemptId,
    ...publication,
  });
  if (!persisted) {
    throw new Error('Original-video asset was missing, already published, or changed concurrently.');
  }
  return publication;
}
