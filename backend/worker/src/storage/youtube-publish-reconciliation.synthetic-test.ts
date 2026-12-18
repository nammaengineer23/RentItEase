import { reconcileYoutubePublishAttempt, type YoutubeReconciliationStore } from './youtube-publish-reconciliation';
import type { YoutubePublishAsset } from './youtube-publish-orchestrator';

const asset: YoutubePublishAsset = {
  id: 'reel-1', ownerId: 'owner-1', objectKey: 'generated/reel-1.mp4',
  contentType: 'video/mp4', byteSize: 10, title: 'Reel', description: '',
  status: 'AVAILABLE', youtubePublicationId: null, marketingConsentActive: true,
};
function fixture(options: {
  providerVideoId?: string | null;
  consent?: boolean;
  uploadStatus?: string;
  processingStatus?: string;
  privacyStatus?: string;
} = {}) {
  const state = { persisted: 0, reconciliationMarks: 0, tokenCalls: 0, statusCalls: 0 };
  const store: YoutubeReconciliationStore = {
    async findGeneratedReel() { return { ...asset, marketingConsentActive: options.consent ?? true }; },
    async findReconciliation() {
      return { providerVideoId: options.providerVideoId === undefined ? 'yt-123' : options.providerVideoId,
        status: 'RECONCILIATION_REQUIRED' };
    },
    async markReconciliationRequired() { state.reconciliationMarks += 1; },
    async recordConfirmedPublication() { state.persisted += 1; return true; },
  };
  const dependencies = {
    store,
    async getFreshAccessToken() { state.tokenCalls += 1; return 'server-token'; },
    fetcher: async () => {
      state.statusCalls += 1;
      return Response.json({ items: [{
        id: 'yt-123',
        status: { uploadStatus: options.uploadStatus ?? 'processed', privacyStatus: options.privacyStatus ?? 'public' },
        processingDetails: { processingStatus: options.processingStatus ?? 'succeeded' },
      }] });
    },
    now: () => new Date('2026-12-18T00:00:00.000Z'),
  };
  return { dependencies, state };
}
const input = { ownerId: 'owner-1', assetId: 'reel-1', attemptId: 'attempt-1' };

export async function runYoutubePublishReconciliationSyntheticTests(): Promise<Record<string, boolean>> {
  const success = fixture();
  const published = await reconcileYoutubePublishAttempt(input, success.dependencies);
  if (published.status !== 'PUBLISHED' || published.publicationId !== 'yt-123' ||
      success.state.persisted !== 1 || success.state.statusCalls !== 1) {
    throw new Error('Known provider upload must reconcile to one persisted publication after verified processing.');
  }

  const noId = fixture({ providerVideoId: null });
  const manual = await reconcileYoutubePublishAttempt(input, noId.dependencies);
  if (manual.status !== 'MANUAL_REVIEW_REQUIRED' || noId.state.tokenCalls !== 0 ||
      noId.state.statusCalls !== 0 || noId.state.persisted !== 0) {
    throw new Error('An upload with no durable provider ID must never be retried or guessed.');
  }

  const revoked = fixture({ consent: false });
  const consent = await reconcileYoutubePublishAttempt(input, revoked.dependencies);
  if (consent.status !== 'MANUAL_REVIEW_REQUIRED' || revoked.state.statusCalls !== 0 ||
      revoked.state.persisted !== 0) {
    throw new Error('Revoked marketing consent must block automatic reconciliation/publication exposure.');
  }

  const pending = fixture({ uploadStatus: 'uploaded', processingStatus: 'processing' });
  const waiting = await reconcileYoutubePublishAttempt(input, pending.dependencies);
  if (waiting.status !== 'WAITING_FOR_YOUTUBE' || pending.state.persisted !== 0) {
    throw new Error('Incomplete YouTube processing must remain pending without persistence.');
  }

  const privateVideo = fixture({ privacyStatus: 'private' });
  const visibility = await reconcileYoutubePublishAttempt(input, privateVideo.dependencies);
  if (visibility.status !== 'WAITING_FOR_YOUTUBE' || privateVideo.state.persisted !== 0) {
    throw new Error('Wrong visibility must not be exposed as a successful publication.');
  }

  return {
    knownProviderIdReconcilesWithoutReupload: true,
    missingProviderIdRequiresManualReview: true,
    revokedConsentBlocksReconciliation: true,
    pendingProcessingRemainsPending: true,
    visibilityMismatchNotPublished: true,
  };
}
