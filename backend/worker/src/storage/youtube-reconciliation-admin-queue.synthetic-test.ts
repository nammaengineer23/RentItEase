import { Hono } from 'hono';
import { createAdminYoutubeReconciliationQueueHandler } from './youtube-reconciliation-admin-queue';

export async function runYoutubeReconciliationAdminQueueSyntheticTests(): Promise<Record<string, boolean>> {
  let auditWrites = 0;
  let queueReads = 0;
  let auditSucceeds = true;
  const row = {
    attemptId: 'attempt-1', assetId: 'asset-1', ownerId: 'owner-1',
    status: 'RECONCILIATION_REQUIRED', providerVideoId: 'provider-video-1',
    createdAt: '2026-12-18T00:00:00.000Z', updatedAt: '2026-12-18T00:01:00.000Z',
    assetStatus: 'AVAILABLE', youtubePublicationId: null, consentApproved: 1, revokedAt: null,
  };
  const db = {
    prepare(query: string) {
      return {
        bind(..._values: unknown[]) { return this; },
        async run() { auditWrites++; return { success: auditSucceeds, meta: { changes: auditSucceeds ? 1 : 0 } }; },
        async all<T>() { queueReads++; return { results: [row] as T[] }; },
      };
    },
  };
  const app = new Hono();
  app.get('/queue', async (c, next) => { c.set('applicationUser' as never, { id: 'admin-1' } as never); await next(); },
    async (c) => createAdminYoutubeReconciliationQueueHandler()({
      env: { DB: db }, header: (name, value) => c.header(name, value),
      get: (key) => c.get(key as never), req: { query: (name) => c.req.query(name) },
      json: (value, status) => c.json(value, status as never),
    }));
  const ok = await app.request('/queue?limit=500');
  const body = await ok.json() as { count: number; attempts: Array<Record<string, unknown>> };
  const success = ok.status === 200 && ok.headers.get('cache-control') === 'no-store' &&
    ok.headers.get('pragma') === 'no-cache' && body.count === 1 &&
    body.attempts[0]?.manualReviewRequired === false &&
    !JSON.stringify(body).includes('objectKey') && !JSON.stringify(body).includes('accessToken');
  auditSucceeds = false;
  const readsBeforeFailure = queueReads;
  const failed = await app.request('/queue');
  const failClosed = failed.status === 503 && queueReads === readsBeforeFailure;
  return { auditedAdminQueueReturnsMinimalMetadata: success, auditFailureFailsClosedBeforeQueueRead: failClosed, auditWrittenForEachAuthorizedRead: auditWrites === 2 };
}
