import { Hono } from 'hono';
import { createPropertyMediaMultipartAbortHandler, type MultipartAbortStore } from './property-media-multipart-abort-route';
import type { PropertyMediaMultipartSession } from './property-media-multipart.d1-repository';
import type { PropertyMediaR2Bucket } from './property-media-multipart-r2';

export async function runPropertyMediaMultipartAbortSyntheticTests(): Promise<Record<string, boolean>> {
  let now = new Date('2026-12-27T12:00:00.000Z');
  const session: PropertyMediaMultipartSession = {
    id: 'multipart-session-123456', uploadIntentId: 'upload-intent-123456',
    r2UploadId: 'synthetic-r2-upload', propertyId: 'property-123', ownerId: 'owner-123',
    mediaKind: 'IMAGE', objectKey: 'properties/property-123/images/upload.webp',
    contentType: 'image/webp', partSize: 5 * 1024 * 1024, maxBytes: 6 * 1024 * 1024,
    expectedBytes: 6 * 1024 * 1024, expectedPartCount: 2, status: 'UPLOADING',
    expiresAt: '2026-12-27T13:00:00.000Z', createdAt: now.toISOString(),
    updatedAt: now.toISOString(), completedAt: null, abortedAt: null, attempts: 0,
    nextAttemptAt: null, leaseOwner: null, leaseExpiresAt: null, lastErrorCode: null, recoveryAction: null,
  };
  let principal: { id: string; role: string } | null = { id: 'other-owner', role: 'OWNER' };
  let abortCalls = 0;
  let failFirstAbort = true;
  const store: MultipartAbortStore = {
    findOwned: async (id, ownerId) => id === session.id && ownerId === session.ownerId ? session : null,
    transition: async ({ from, to }) => {
      if (!from.includes(session.status)) return false;
      session.status = to;
      if (from.includes('FAILED')) session.recoveryAction = null;
      return true;
    },
    claimDue: async ({ workerId, now: at, leaseExpiresAt }) => {
      if (!['ABORTING', 'FAILED'].includes(session.status) ||
          (session.nextAttemptAt && Date.parse(session.nextAttemptAt) > Date.parse(at)) ||
          (session.leaseExpiresAt && Date.parse(session.leaseExpiresAt) > Date.parse(at))) return null;
      session.leaseOwner = workerId; session.leaseExpiresAt = leaseExpiresAt; session.attempts++;
      return { ...session };
    },
    markAborted: async ({ workerId, now: at }) => {
      if (session.leaseOwner !== workerId) return false;
      session.status = 'ABORTED'; session.abortedAt = at;
      session.leaseOwner = null; session.leaseExpiresAt = null; return true;
    },
    scheduleRetry: async ({ workerId, now: at, nextAttemptAt, errorCode }) => {
      if (session.leaseOwner !== workerId) return false;
      session.status = 'FAILED'; session.recoveryAction = 'ABORT';
      session.nextAttemptAt = nextAttemptAt; session.lastErrorCode = errorCode;
      session.updatedAt = at; session.leaseOwner = null; session.leaseExpiresAt = null;
      return true;
    },
  };
  const bucket: PropertyMediaR2Bucket = {
    createMultipartUpload: async () => { throw new Error('not used'); },
    resumeMultipartUpload: (key, uploadId) => ({
      key, uploadId,
      uploadPart: async (partNumber) => ({ partNumber, etag: 'unused' }),
      complete: async () => { throw new Error('not used'); },
      abort: async () => {
        abortCalls++;
        if (failFirstAbort) { failFirstAbort = false; throw new Error('synthetic R2 outage'); }
      },
    }),
    head: async () => null,
  };
  const app = new Hono();
  app.use('*', async (c, next) => { if (principal) c.set('applicationUser', principal); await next(); });
  app.post('/properties/:id/media/multipart/:sessionId/abort', (c) =>
    createPropertyMediaMultipartAbortHandler({
      store, bucket, now: () => now, createWorkerId: () => 'abort-worker-' + session.attempts,
    })(c as never));
  app.onError((error, c) => c.json({ error: error instanceof Error ? error.message : 'error' },
    error instanceof Error && error.message.includes('could not be confirmed') ? 500 : 409));
  const path = '/properties/property-123/media/multipart/' + session.id + '/abort';
  const denied = await app.request(path, { method: 'POST' });
  const unrelatedOwnerDenied = denied.status === 409 && abortCalls === 0;
  principal = { id: 'owner-123', role: 'OWNER' };
  const wrongProperty = await app.request('/properties/other-property/media/multipart/' + session.id + '/abort', { method: 'POST' });
  const propertyScopeEnforced = wrongProperty.status === 409 && abortCalls === 0;
  const first = await app.request(path, { method: 'POST' });
  const retryPersisted = first.status === 500 && session.status === 'FAILED' &&
    session.recoveryAction === 'ABORT' && session.lastErrorCode === 'R2_ABORT_OR_D1_COMMIT_FAILED';
  now = new Date(now.getTime() + 6 * 60_000);
  const recovered = await app.request(path, { method: 'POST' });
  const abortRecovered = recovered.status === 200 && session.status === 'ABORTED' && abortCalls === 2;
  const repeated = await app.request(path, { method: 'POST' });
  return {
    unrelatedOwnerDenied,
    propertyScopeEnforced,
    failedR2AbortPersistsAbortRetry: retryPersisted,
    retryAbortsAndCommitsD1State: abortRecovered,
    repeatedAbortIsIdempotent: repeated.status === 200 && abortCalls === 2,
  };
}
