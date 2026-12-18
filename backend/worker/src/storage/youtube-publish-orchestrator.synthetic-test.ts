import { publishRegisteredYoutubeReel, type YoutubePublishDependencies } from './youtube-publish-orchestrator';
import type { YoutubeVideoStatus } from './youtube-publication-confirmation';

const assert = (value: unknown, message: string): asserts value => {
  if (!value) throw new Error(message);
};
const reel = (overrides: Record<string, unknown> = {}) => ({
  id: 'asset_1', ownerId: 'owner_1', objectKey: 'generated/asset_1.mp4',
  contentType: 'video/mp4', byteSize: 3, title: 'Property reel',
  description: 'Generated reel', status: 'AVAILABLE' as const,
  youtubePublicationId: null, marketingConsentActive: true, ...overrides,
});
const stream = () => new ReadableStream<Uint8Array>({
  start(controller) { controller.enqueue(new Uint8Array([1,2,3])); controller.close(); },
});
const processed: YoutubeVideoStatus = {
  id: 'yt_video_123',
  status: { uploadStatus: 'processed', privacyStatus: 'public' },
  processingDetails: { processingStatus: 'succeeded' },
};
function dependencies(options: {
  asset?: ReturnType<typeof reel> | null;
  status?: YoutubeVideoStatus;
  consent?: boolean;
  uploadFailure?: boolean;
} = {}) {
  const state = { claims: 0, releases: 0, persisted: 0, uploaded: 0, statusCalls: 0, tokenCalls: 0, uploadStarts: 0, reconciliation: 0 };
  const deps: YoutubePublishDependencies = {
    store: {
      async claimAttempt() { state.claims += 1; return true; },
      async findGeneratedReel() {
        if (options.asset === null) return null;
        return { ...reel(options.asset ?? {}), marketingConsentActive: options.consent ?? true };
      },
      async markUploadStarted() { state.uploadStarts += 1; return true; },
      async recordProviderVideoId() { return true; },
      async findReconciliation() { return { providerVideoId: 'yt_video_123', status: 'RECONCILIATION_REQUIRED' as const }; },
      async markReconciliationRequired() { state.reconciliation += 1; },
      async releasePreUploadAttempt() { state.releases += 1; },
      async recordConfirmedPublication() { state.persisted += 1; return true; },
    },
    r2: { async get() { return { body: stream() }; } },
    credentials: { async getFreshAccessToken() { state.tokenCalls += 1; return 'server-token'; } },
    fetcher: async (_input, init) => {
      if (init?.method === 'POST') {
        return new Response(null, { status: 200, headers: { location: 'https://www.googleapis.com/upload/youtube/session/test' } });
      }
      if (init?.method === 'PUT') {
        state.uploaded += 1;
        if (options.uploadFailure) throw new Error('network interrupted');
        return Response.json({ id: 'yt_video_123' });
      }
      state.statusCalls += 1;
      return Response.json({ items: [options.status ?? processed] });
    },
    wait: async () => undefined,
    now: () => new Date('2026-12-18T00:00:00.000Z'),
  };
  return { deps, state };
}
const request = { ownerId: 'owner_1', assetId: 'asset_1', attemptId: 'attempt_1', manualApproval: true as const };

export async function runYoutubePublishOrchestratorSyntheticTests(): Promise<Record<string, boolean>> {
  const denied = dependencies({ consent: false });
  let consentDenied = false;
  try { await publishRegisteredYoutubeReel(request, denied.deps); } catch { consentDenied = true; }
  assert(consentDenied && denied.state.uploaded === 0 && denied.state.releases === 1, 'revoked consent must stop before upload and release pre-upload claim');

  const mismatch = dependencies({ asset: reel({ ownerId: 'owner_other' }) });
  let ownerMismatchDenied = false;
  try { await publishRegisteredYoutubeReel(request, mismatch.deps); } catch { ownerMismatchDenied = true; }
  assert(ownerMismatchDenied && mismatch.state.uploaded === 0, 'owner mismatch must stop before upload');

  const duplicate = dependencies();
  duplicate.deps.store.claimAttempt = async () => false;
  let duplicateDenied = false;
  try { await publishRegisteredYoutubeReel(request, duplicate.deps); } catch { duplicateDenied = true; }
  assert(duplicateDenied && duplicate.state.tokenCalls === 0, 'duplicate attempt must be rejected before credentials or upload');

  const ambiguous = dependencies({ uploadFailure: true });
  let ambiguousFailed = false;
  try { await publishRegisteredYoutubeReel(request, ambiguous.deps); } catch { ambiguousFailed = true; }
  assert(ambiguousFailed && ambiguous.state.releases === 0 && ambiguous.state.persisted === 0 && ambiguous.state.reconciliation === 1, 'ambiguous upload must transition to reconciliation and retain claim');

  const processingFailure = dependencies({ status: {
    id: 'yt_video_123', status: { uploadStatus: 'failed', privacyStatus: 'public' },
    processingDetails: { processingStatus: 'failed' },
  } });
  let processingRejected = false;
  try { await publishRegisteredYoutubeReel(request, processingFailure.deps); } catch { processingRejected = true; }
  assert(processingRejected && processingFailure.state.persisted === 0, 'failed processing must not persist publication');

  const success = dependencies();
  const result = await publishRegisteredYoutubeReel(request, success.deps);
  assert(result.publicationId === 'yt_video_123' && result.url.endsWith('yt_video_123'), 'successful verified publication should return canonical URL');
  assert(success.state.persisted === 1 && success.state.uploaded === 1 && success.state.statusCalls === 1, 'successful flow must upload, verify, then persist exactly once');
  assert(success.state.releases === 0 && success.state.uploadStarts === 1 && success.state.reconciliation === 0, 'successful publication must durably enter UPLOADING and not require reconciliation');

  return {
    revokedConsentRejected: true,
    ownerMismatchRejected: true,
    duplicateAttemptRejected: true,
    ambiguousUploadRetainsClaimAndMarksReconciliation: true,
    uploadStartDurablyRecordedBeforeProviderRequest: true,
    failedProcessingNotPersisted: true,
    verifiedPublicationPersisted: true,
  };
}
