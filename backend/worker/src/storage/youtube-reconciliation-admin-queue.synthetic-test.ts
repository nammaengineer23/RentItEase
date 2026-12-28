import { createAdminYoutubeReconciliationQueueHandler } from './youtube-reconciliation-admin-queue';

export async function runYoutubeReconciliationAdminQueueSyntheticTests(): Promise<Record<string, boolean>> {
  let auditWrites = 0;
  let queueReads = 0;
  let auditSucceeds = true;
  const headers = new Map<string, string>();
  const row = {
    attemptId: 'attempt-1', assetId: 'asset-1', ownerId: 'owner-1',
    status: 'RECONCILIATION_REQUIRED', providerVideoId: 'provider-video-1',
    createdAt: '2026-12-18T00:00:00.000Z', updatedAt: '2026-12-18T00:01:00.000Z',
    assetStatus: 'AVAILABLE', youtubePublicationId: null, consentApproved: 1, revokedAt: null,
  };
  const db = {
    prepare(_query: string) {
      return {
        bind(..._values: unknown[]) { return this; },
        async run() { auditWrites++; return { success: auditSucceeds, meta: { changes: auditSucceeds ? 1 : 0 } }; },
        async all<T>() { queueReads++; return { results: [row] as T[] }; },
      };
    },
  };
  const handler = createAdminYoutubeReconciliationQueueHandler();
  const context = {
    env: { DB: db },
    header(name: string, value: string) { headers.set(name.toLowerCase(), value); },
    get(_key: string) { return { id: 'admin-1' }; },
    req: { query(_name: string) { return '500'; } },
    json(value: unknown, status = 200) { return new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } }); },
  };
  const ok = await handler(context);
  const body = await ok.json() as { count: number; attempts: Array<Record<string, unknown>> };
  const success = ok.status === 200 && headers.get('cache-control') === 'no-store' &&
    headers.get('pragma') === 'no-cache' && body.count === 1 &&
    body.attempts[0]?.manualReviewRequired === false &&
    !JSON.stringify(body).includes('objectKey') && !JSON.stringify(body).includes('accessToken');
  row.youtubePublicationId = 'already-published';
  const published = await handler(context);
  const publishedBody = await published.json() as { attempts: Array<Record<string, unknown>> };
  const publishedFlagged = published.status === 200 &&
    publishedBody.attempts[0]?.alreadyPublished === true &&
    publishedBody.attempts[0]?.manualReviewRequired === true;
  row.youtubePublicationId = null;
  row.assetStatus = 'DELETED';
  const unavailable = await handler(context);
  const unavailableBody = await unavailable.json() as { attempts: Array<Record<string, unknown>> };
  const unavailableFlagged = unavailable.status === 200 &&
    unavailableBody.attempts[0]?.manualReviewRequired === true;
  row.assetStatus = 'AVAILABLE';
  auditSucceeds = false;
  const readsBeforeFailure = queueReads;
  const failed = await handler(context);
  const failClosed = failed.status === 503 && queueReads === readsBeforeFailure;
  return { auditedAdminQueueReturnsMinimalMetadata: success, alreadyPublishedAttemptFlaggedForReview: publishedFlagged, unavailableAssetFlaggedForReview: unavailableFlagged, auditFailureFailsClosedBeforeQueueRead: failClosed, auditWrittenForEachAuthorizedRead: auditWrites === 4 };
}
