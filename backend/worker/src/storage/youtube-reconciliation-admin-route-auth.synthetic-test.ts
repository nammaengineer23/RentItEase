import { Hono } from 'hono';
import { createApplicationJwtMiddleware } from '../auth/application-jwt-middleware';
import { requireApplicationRoles } from '../auth/application-role-middleware';
import type { ApplicationJwtVariables } from '../auth/application-jwt-middleware';
import { signApplicationJwtTestToken } from '../auth/application-jwt-middleware.synthetic-test';
import { createAdminYoutubeReconciliationQueueHandler } from './youtube-reconciliation-admin-queue';

interface TestBindings { JWT_ACCESS_SECRET?: string; DB: ReturnType<typeof createQueueDb>; }
function createQueueDb() {
  let auditWrites = 0;
  let queueReads = 0;
  return {
    prepare(_query: string) {
      return {
        bind(..._values: unknown[]) { return this; },
        async run() { auditWrites++; return { success: true, meta: { changes: 1 } }; },
        async all<T>() {
          queueReads++;
          return { results: [{
            attemptId: 'attempt-1', assetId: 'asset-1', ownerId: 'owner-1',
            status: 'RECONCILIATION_REQUIRED', providerVideoId: 'provider-video-1',
            createdAt: '2026-12-18T00:00:00.000Z', updatedAt: '2026-12-18T00:01:00.000Z',
            assetStatus: 'AVAILABLE', youtubePublicationId: null, consentApproved: 1, revokedAt: null,
          }] as T[] };
        },
      };
    },
    counts: () => ({ auditWrites, queueReads }),
  };
}

/** Composes real JWT and canonical-role middleware with the real admin queue handler. */
export async function runYoutubeReconciliationAdminRouteAuthTests() {
  const secret = 'synthetic-admin-route-secret-with-at-least-32-bytes';
  const now = Math.floor(Date.now() / 1000);
  const adminToken = await signApplicationJwtTestToken({ sub: 'synthetic-admin', email: 'synthetic-admin@example.invalid', role: 'USER', iat: now - 5, exp: now + 300 }, secret);
  const userToken = await signApplicationJwtTestToken({ sub: 'synthetic-user', email: 'synthetic-user@example.invalid', role: 'ADMIN', iat: now - 5, exp: now + 300 }, secret);
  const db = createQueueDb();
  const app = new Hono<{ Bindings: TestBindings; Variables: ApplicationJwtVariables }>();
  app.use('/admin/social-media/youtube/reconciliation', createApplicationJwtMiddleware<TestBindings>({
    resolveUser: async (id) => ({
      id, fullName: 'Synthetic Principal', email: id + '@example.invalid',
      role: id === 'synthetic-admin' ? 'ADMIN' : 'USER',
    }),
  }));
  app.get('/admin/social-media/youtube/reconciliation',
    requireApplicationRoles('ADMIN'),
    (context) => createAdminYoutubeReconciliationQueueHandler()({
      env: { DB: context.env.DB },
      header: (name, value) => context.header(name, value),
      get: (key) => context.get(key as never),
      req: { query: (name) => context.req.query(name) },
      json: (value, status) => context.json(value, status as never),
    }),
  );
  const env = { JWT_ACCESS_SECRET: secret, DB: db };
  const unauthenticated = await app.request('/admin/social-media/youtube/reconciliation', {}, env);
  const ordinaryUser = await app.request('/admin/social-media/youtube/reconciliation', {
    headers: { Authorization: 'Bearer ' + userToken },
  }, env);
  const admin = await app.request('/admin/social-media/youtube/reconciliation', {
    headers: { Authorization: 'Bearer ' + adminToken },
  }, env);
  const body = await admin.json() as { status?: string; count?: number };
  const counts = db.counts();
  return {
    unauthenticatedRejected: unauthenticated.status === 401,
    canonicalUserRejectedDespiteAdminJwtClaim: ordinaryUser.status === 403,
    canonicalAdminAllowedDespiteUserJwtClaim: admin.status === 200 && body.status === 'ok' && body.count === 1,
    rejectedRequestsDoNotWriteAuditOrReadQueue: counts.auditWrites === 1 && counts.queueReads === 1,
    syntheticOnly: true,
  };
}
