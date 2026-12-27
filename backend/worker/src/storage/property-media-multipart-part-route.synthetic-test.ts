import { Hono } from 'hono';
import { createPropertyMediaMultipartPartHandler, type MultipartPartStore } from './property-media-multipart-part-route';
import type { PropertyMediaMultipartSession } from './property-media-multipart.d1-repository';
import type { PropertyMediaR2Bucket } from './property-media-multipart-r2';

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

export async function runPropertyMediaMultipartPartRouteSyntheticTests(): Promise<Record<string, boolean>> {
  const now = new Date('2026-12-27T12:00:00.000Z');
  const session: PropertyMediaMultipartSession = {
    id: 'multipart-session-123456', uploadIntentId: 'upload-intent-123456',
    r2UploadId: 'synthetic-r2-upload', propertyId: 'property-123', ownerId: 'owner-123',
    mediaKind: 'IMAGE', objectKey: 'properties/property-123/images/upload.webp',
    contentType: 'image/webp', partSize: 5 * 1024 * 1024, maxBytes: 6 * 1024 * 1024,
    expectedBytes: 6 * 1024 * 1024, expectedPartCount: 2, status: 'UPLOADING',
    expiresAt: '2026-12-27T12:05:00.000Z', createdAt: now.toISOString(),
    updatedAt: now.toISOString(), completedAt: null, abortedAt: null, attempts: 0,
    nextAttemptAt: null, leaseOwner: null, leaseExpiresAt: null, lastErrorCode: null, recoveryAction: null,
  };
  const claims = new Set<string>();
  const receipts: Array<{ partNumber: number; etag: string; byteSize: number }> = [];
  let principal: { id: string; role: string } | null = { id: 'owner-123', role: 'OWNER' };
  let uploadedBytes = 0;
  const store: MultipartPartStore = {
    findOwned: async (id, ownerId) => id === session.id && ownerId === session.ownerId ? session : null,
    claimPart: async (input) => {
      const key = input.sessionId + ':' + input.partNumber;
      if (claims.has(key) || receipts.some((r) => r.partNumber === input.partNumber)) return false;
      claims.add(key); return true;
    },
    recordPart: async (input) => {
      const key = input.sessionId + ':' + input.partNumber;
      if (!claims.has(key)) return false;
      receipts.push({ partNumber: input.partNumber, etag: 'synthetic-etag-' + input.partNumber, byteSize: input.byteSize });
      claims.delete(key); return true;
    },
    releasePartClaim: async (input) => claims.delete(input.sessionId + ':' + input.partNumber),
  };
  const bucket: PropertyMediaR2Bucket = {
    createMultipartUpload: async () => { throw new Error('not used'); },
    resumeMultipartUpload: () => ({
      key: session.objectKey, uploadId: session.r2UploadId,
      uploadPart: async (partNumber, body) => {
        const reader = body.getReader(); let size = 0;
        while (true) { const next = await reader.read(); if (next.done) break; size += next.value.byteLength; }
        uploadedBytes += size;
        return { partNumber, etag: 'synthetic-etag-' + partNumber };
      },
      complete: async () => ({ key: session.objectKey, size: session.expectedBytes, httpEtag: 'synthetic-object-etag' }),
      abort: async () => undefined,
    }),
    head: async () => ({ size: session.expectedBytes, httpMetadata: { contentType: session.contentType } }),
  };
  const app = new Hono();
  app.use('*', async (c, next) => { if (principal) c.set('applicationUser', principal); await next(); });
  app.post('/properties/:id/media/multipart/:sessionId/parts', (c) => createPropertyMediaMultipartPartHandler({
    store, bucket, now: () => now, createClaimId: () => 'synthetic-claim-id-123456',
  })(c as never));
  app.onError((error, c) => c.json({ error: error instanceof Error ? error.message : 'error' }, 400));
  const post = (partNumber: number, bytes: number, user = principal) => {
    principal = user;
    const body = new Uint8Array(bytes);
    return app.request('/properties/property-123/media/multipart/' + session.id + '/parts?partNumber=' + partNumber, {
      method: 'POST', headers: { 'content-type': 'application/octet-stream', 'content-length': String(bytes) },
      body,
    });
  };
  const other = await post(1, session.partSize, { id: 'other-owner', role: 'OWNER' });
  assert(other.status === 400, 'other owner must not access session');
  const badLength = await post(1, session.partSize - 1, { id: 'owner-123', role: 'OWNER' });
  assert(badLength.status === 400 && uploadedBytes === 0, 'incorrect length must fail before R2');
  const good = await post(1, session.partSize, { id: 'owner-123', role: 'OWNER' });
  assert(good.status === 200 && uploadedBytes === session.partSize, 'valid part streams to R2 and records receipt');
  const wrongProperty = await app.request('/properties/another-property/media/multipart/' + session.id + '/parts?partNumber=1', {
    method: 'POST', headers: { 'content-type': 'application/octet-stream', 'content-length': String(session.partSize) },
    body: new Uint8Array(session.partSize),
  });
  assert(wrongProperty.status === 400 && uploadedBytes === session.partSize, 'route property ID must match session before R2');
  const duplicate = await post(1, session.partSize, { id: 'owner-123', role: 'OWNER' });
  assert(duplicate.status === 400, 'duplicate part must be rejected');
  const final = await post(2, session.expectedBytes - session.partSize, { id: 'owner-123', role: 'OWNER' });
  assert(final.status === 200 && receipts.length === 2, 'exact-size final part must be accepted');
  principal = null;
  const anonymous = await post(1, session.partSize, null);
  assert(anonymous.status === 400, 'anonymous caller must be rejected');
  return {
    unrelatedOwnerDenied: true,
    invalidLengthRejectedBeforeR2: true,
    validPartStreamAndReceipt: true,
    routePropertyIdMustMatchSession: true,
    duplicatePartRejected: true,
    exactFinalPartAccepted: true,
    anonymousCallerRejected: true,
  };
}
