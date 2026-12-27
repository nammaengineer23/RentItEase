import { Hono } from 'hono';
import {
  createPropertyMediaMultipartCompleteHandler,
  type MultipartCompleteStore,
} from './property-media-multipart-complete-route';
import type { PropertyMediaMultipartSession } from './property-media-multipart.d1-repository';
import type { PropertyMediaR2Bucket } from './property-media-multipart-r2';

export async function runPropertyMediaMultipartCompleteSyntheticTests(): Promise<Record<string, boolean>> {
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
  const receipts = [
    { partNumber: 1, etag: 'etag-1', byteSize: 5 * 1024 * 1024 },
    { partNumber: 2, etag: 'etag-2', byteSize: 1 * 1024 * 1024 },
  ];
  let objectExists = false;
  let completeCalls = 0;
  let commitCalls = 0;
  let principal: { id: string; role: string } | null = { id: 'other-owner', role: 'OWNER' };
  const store: MultipartCompleteStore = {
    findOwned: async (id, ownerId) => id === session.id && ownerId === session.ownerId ? session : null,
    hasCompletePartSet: async () => true,
    listParts: async () => receipts,
    transition: async ({ from, to }) => {
      if (!from.includes(session.status)) return false;
      session.status = to; if (from.includes('FAILED')) session.recoveryAction = null; return true;
    },
    claimDue: async ({ workerId, leaseExpiresAt }) => {
      if (!['COMPLETING', 'FAILED'].includes(session.status) ||
          (session.nextAttemptAt && Date.parse(session.nextAttemptAt) > now.getTime()) ||
          (session.leaseExpiresAt && Date.parse(session.leaseExpiresAt) > now.getTime())) return null;
      session.leaseOwner = workerId; session.leaseExpiresAt = leaseExpiresAt; session.attempts++;
      return { ...session };
    },
    scheduleRetry: async ({ workerId, nextAttemptAt, errorCode }) => {
      if (session.leaseOwner !== workerId) return false;
      session.status = 'FAILED'; session.recoveryAction = 'COMPLETE'; session.nextAttemptAt = nextAttemptAt;
      session.lastErrorCode = errorCode; session.leaseOwner = null; session.leaseExpiresAt = null;
      return true;
    },
    commitCompleted: async ({ workerId, byteSize, contentType, now: completedAt }) => {
      commitCalls++;
      if (session.leaseOwner !== workerId || byteSize !== session.expectedBytes || contentType !== session.contentType) return false;
      if (commitCalls === 1) return false; // Simulate a D1 outage after R2 completion.
      session.status = 'COMPLETED'; session.completedAt = completedAt;
      session.leaseOwner = null; session.leaseExpiresAt = null;
      return true;
    },
  };
  const bucket: PropertyMediaR2Bucket = {
    createMultipartUpload: async () => { throw new Error('not used'); },
    resumeMultipartUpload: (key, uploadId) => ({
      key, uploadId,
      uploadPart: async (partNumber) => ({ partNumber, etag: 'unused' }),
      complete: async (parts) => {
        completeCalls++;
        if (parts.length !== 2 || parts[0].etag !== 'etag-1' || parts[1].etag !== 'etag-2') {
          throw new Error('server receipts must drive R2 completion');
        }
        objectExists = true;
        return { key, size: session.expectedBytes, httpEtag: 'object-etag' };
      },
      abort: async () => undefined,
    }),
    head: async () => objectExists
      ? { size: session.expectedBytes, httpMetadata: { contentType: session.contentType } }
      : null,
  };
  const app = new Hono();
  app.use('*', async (c, next) => { if (principal) c.set('applicationUser', principal); await next(); });
  app.post('/properties/:id/media/multipart/:sessionId/complete', (c) =>
    createPropertyMediaMultipartCompleteHandler({
      store, bucket, now: () => now, createWorkerId: () => 'synthetic-worker-' + session.attempts,
    })(c as never));
  app.onError((error, c) => c.json({ error: error instanceof Error ? error.message : 'error' }, 409));
  const path = '/properties/property-123/media/multipart/' + session.id + '/complete';
  const denied = await app.request(path, { method: 'POST' });
  const otherOwnerDenied = denied.status === 409 && completeCalls === 0;
  principal = { id: 'owner-123', role: 'OWNER' };
  const failedCommit = await app.request(path, { method: 'POST' });
  const retryWasScheduled = failedCommit.status === 409 && session.status === 'FAILED' &&
    session.lastErrorCode === 'R2_COMPLETE_OR_D1_COMMIT_FAILED' && completeCalls === 1;
  now = new Date(now.getTime() + 6 * 60_000);
  const recovered = await app.request(path, { method: 'POST' });
  const crashRecoveryReusesCompletedR2Object = recovered.status === 200 && completeCalls === 1 &&
    session.status === 'COMPLETED' && commitCalls === 2;
  const idempotent = await app.request(path, { method: 'POST' });
  return {
    unrelatedOwnerDenied: otherOwnerDenied,
    failedD1CommitSchedulesDurableRetry: retryWasScheduled,
    retryFindsCompletedR2ObjectWithoutCompletingTwice: crashRecoveryReusesCompletedR2Object,
    repeatedCompletionIsIdempotent: idempotent.status === 200 && completeCalls === 1,
    finalR2SizeAndContentTypeVerified: recovered.status === 200,
  };
}
