import { reconcileYoutubePublishAttempt, type YoutubeReconciliationStore } from './youtube-publish-reconciliation';
import type { YoutubePublishAsset } from './youtube-publish-orchestrator';

const asset: YoutubePublishAsset = {
  id: 'reel-1', ownerId: 'owner-1', objectKey: 'generated/reel-1.mp4',
  contentType: 'video/mp4', byteSize: 10, title: 'Reel', description: '',
  status: 'AVAILABLE', youtubePublicationId: null, marketingConsentActive: true,
};
function fixture(options: { providerVideoId?: string | null; consent?: boolean; uploadStatus?: string; processingStatus?: string; privacyStatus?: string } = {}) {
  const state = { persisted: 0, marks: 0, tokenCalls: 0, statusCalls: 0 };
  const store: YoutubeReconciliationStore = {
    async findGeneratedReel() { return { ...asset, marketingConsentActive: options.consent ?? true }; },
    async findReconciliation() {
      return { providerVideoId: options.providerVideoId === undefined ? 'yt-123' : options.providerVideoId, status: 'RECONCILIATION_REQUIRED' };
    },
    async markReconciliationRequired() { state.marks += 1; },
    async recordConfirmedPublication() { state.persisted += 1; return true; },
  };
  return {
    state,
    dependencies: {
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
    },
  };
}
const input = { ownerId: 'owner-1', assetId: 'reel-1', attemptId: 'attempt-1' };
export async function runYoutubePublishReconciliationSyntheticTests(): Promise<Record<string, boolean>> {
  const success = fixture();
  const published = await reconcileYoutubePublishAttempt(input, success.dependencies);
  if (published.status !== 'PUBLISHED' || published.publicationId !== 'yt-123' || success.state.persisted !== 1) {
    throw new Error('A known, verified provider upload must reconcile exactly once.');
  }
  const noId = fixture({ providerVideoId: null });
  const manual = await reconcileYoutubePublishAttempt(input, noId.dependencies);
  if (manual.status !== 'MANUAL_REVIEW_REQUIRED' || noId.state.tokenCalls !== 0 || noId.state.statusCalls !== 0) {
    throw new Error('Missing provider ID must require manual review without retrying.');
  }
  const revoked = fixture({ consent: false });
  const consent = await reconcileYoutubePublishAttempt(input, revoked.dependencies);
  if (consent.status !== 'MANUAL_REVIEW_REQUIRED' || revoked.state.statusCalls !== 0) {
    throw new Error('Revoked consent must block reconciliation.');
  }
  const pending = fixture({ uploadStatus: 'uploaded', processingStatus: 'processing' });
  const waiting = await reconcileYoutubePublishAttempt(input, pending.dependencies);
  if (waiting.status !== 'WAITING_FOR_YOUTUBE' || pending.state.persisted !== 0) {
    throw new Error('Incomplete processing must remain pending.');
  }
  const wrongPrivacy = fixture({ privacyStatus: 'private' });
  const visibility = await reconcileYoutubePublishAttempt(input, wrongPrivacy.dependencies);
  if (visibility.status !== 'WAITING_FOR_YOUTUBE' || wrongPrivacy.state.persisted !== 0) {
    throw new Error('Incorrect privacy must not be marked published.');
  }
  return {
    knownProviderIdReconcilesWithoutReupload: true,
    missingProviderIdRequiresManualReview: true,
    revokedConsentBlocksReconciliation: true,
    pendingProcessingRemainsPending: true,
    visibilityMismatchNotPublished: true,
  };
}
