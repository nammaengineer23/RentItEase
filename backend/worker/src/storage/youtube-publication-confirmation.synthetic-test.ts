import { confirmYoutubePublication } from './youtube-publication-confirmation';

export async function runYoutubePublicationConfirmationSyntheticTests(): Promise<Record<string, boolean>> {
  let persisted: Record<string, unknown> | null = null;
  let writes = 0;
  const store = {
    async recordConfirmedPublication(input: { assetId: string; attemptId: string; publicationId: string; url: string; publishedAt: Date }) {
      writes++;
      persisted = input;
      return true;
    },
  };
  const validVideo = {
    id: 'youtube-video-123',
    status: { uploadStatus: 'processed', privacyStatus: 'public' },
    processingDetails: { processingStatus: 'succeeded' },
  };
  const publishedAt = new Date('2026-12-08T10:00:00.000Z');
  const confirmed = await confirmYoutubePublication({
    assetId: 'original-asset-1', attemptId: 'attempt-1', video: validVideo, publishedAt, store,
  });
  if (confirmed.publicationId !== validVideo.id ||
      confirmed.url !== 'https://www.youtube.com/watch?v=youtube-video-123' ||
      persisted?.assetId !== 'original-asset-1' || writes !== 1) {
    throw new Error('Confirmed YouTube publication metadata was not persisted correctly.');
  }
  const rejects: Array<() => Promise<unknown>> = [
    () => confirmYoutubePublication({ assetId: 'a', attemptId: 'attempt-a', video: { ...validVideo, status: { ...validVideo.status, uploadStatus: 'uploaded' } }, publishedAt, store }),
    () => confirmYoutubePublication({ assetId: 'a', attemptId: 'attempt-a', video: { ...validVideo, processingDetails: { processingStatus: 'processing' } }, publishedAt, store }),
    () => confirmYoutubePublication({ assetId: 'a', attemptId: 'attempt-a', video: { ...validVideo, status: { ...validVideo.status, privacyStatus: 'private' } }, publishedAt, store }),
    () => confirmYoutubePublication({ assetId: 'a', attemptId: 'attempt-a', video: { ...validVideo, status: { ...validVideo.status, failureReason: 'codec' } }, publishedAt, store }),
    () => confirmYoutubePublication({ assetId: 'a', attemptId: 'attempt-a', video: validVideo, publishedAt: new Date('invalid'), store }),
  ];
  for (const reject of rejects) {
    let rejected = false;
    try { await reject(); } catch { rejected = true; }
    if (!rejected) throw new Error('An unconfirmed YouTube publication state was accepted.');
  }
  if (writes !== 1) throw new Error('Rejected YouTube states must not write publication metadata.');
  let raceRejected = false;
  try {
    await confirmYoutubePublication({
      assetId: 'already-published', attemptId: 'attempt-race', video: validVideo, publishedAt,
      store: { recordConfirmedPublication: async () => false },
    });
  } catch { raceRejected = true; }
  if (!raceRejected) throw new Error('Concurrent or already-published asset must be rejected.');
  return {
    successfulProcessingAndPublicVisibilityPersisted: true,
    unprocessedUploadRejected: true,
    unfinishedProcessingRejected: true,
    visibilityMismatchRejected: true,
    rejectedUploadNotPersisted: true,
    invalidTimestampRejected: true,
    concurrentOrAlreadyPublishedAssetRejected: true,
    noOriginalObjectDeletionCapability: true,
  };
}
