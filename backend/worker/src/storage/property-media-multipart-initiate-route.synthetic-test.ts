import { Hono } from 'hono';
import { createPropertyMediaMultipartInitiateHandler, type MultipartInitiateStore } from './property-media-multipart-initiate-route';
import type { PropertyMediaR2Bucket } from './property-media-multipart-r2';

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

export async function runPropertyMediaMultipartInitiateSyntheticTests(): Promise<Record<string, boolean>> {
  const now = new Date('2026-12-27T12:00:00.000Z');
  let principal: { id: string; role: string } | null = { id: 'owner-123', role: 'OWNER' };
  let property: { id: string; ownerId: string } | null = { id: 'property-123', ownerId: 'owner-123' };
  let persistFails = false;
  let aborts = 0;
  const persisted: Array<Record<string, unknown>> = [];
  const store: MultipartInitiateStore = {
    findProperty: async () => property,
    createIntentAndSession: async (input) => {
      if (persistFails) throw new Error('synthetic D1 write failure');
      persisted.push(input as unknown as Record<string, unknown>);
    },
  };
  const bucket: PropertyMediaR2Bucket = {
    createMultipartUpload: async (key, options) => ({
      key, uploadId: 'synthetic-r2-upload-id',
      uploadPart: async (partNumber) => ({ partNumber, etag: 'unused' }),
      complete: async () => ({ key, size: 0, httpEtag: 'unused' }),
      abort: async () => { aborts += 1; },
    }),
    resumeMultipartUpload: () => { throw new Error('not used'); },
    head: async () => null,
  };
  const app = new Hono();
  app.use('*', async (c, next) => { if (principal) c.set('applicationUser', principal); await next(); });
  app.post('/properties/:id/media/multipart', (c) => createPropertyMediaMultipartInitiateHandler({
    store, bucket, now: () => now, createId: () => 'multipart-session-id-1234',
  })(c as never));
  app.onError((error, c) => c.json({ error: error instanceof Error ? error.message : 'error' }, 400));
  const post = (body: unknown, user = principal) => {
    principal = user;
    return app.request('/properties/property-123/media/multipart', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
    });
  };
  const other = await post({ mediaKind: 'IMAGE', contentType: 'image/webp', expectedBytes: 1024 },
    { id: 'other-owner', role: 'OWNER' });
  assert(other.status === 400 && persisted.length === 0, 'unrelated owner must be denied before R2');
  const valid = await post({ mediaKind: 'IMAGE', contentType: 'image/webp', expectedBytes: 5 * 1024 * 1024 + 17 },
    { id: 'owner-123', role: 'OWNER' });
  const validBody = await valid.json() as Record<string, unknown>;
  assert(valid.status === 201 && validBody.expectedPartCount === 2, 'server computes exact multipart plan');
  const saved = persisted[0] as { intent: Record<string, unknown>; session: Record<string, unknown> };
  assert(saved.intent.objectKey === 'properties/property-123/images/multipart-session-id-1234.webp' &&
    saved.session.r2UploadId === 'synthetic-r2-upload-id' && saved.session.expectedBytes === 5 * 1024 * 1024 + 17,
    'server persists canonical key, R2 upload ID, and declared byte count');
  const badField = await post({ mediaKind: 'IMAGE', contentType: 'image/webp', expectedBytes: 100, objectKey: 'attacker' },
    { id: 'owner-123', role: 'OWNER' });
  const oversized = await post({ mediaKind: 'ORIGINAL_VIDEO', contentType: 'video/mp4', expectedBytes: 500 * 1024 * 1024 + 1 },
    { id: 'owner-123', role: 'OWNER' });
  assert(badField.status === 400 && oversized.status === 400, 'unknown fields and oversize declarations rejected');
  persistFails = true;
  const beforeAbort = aborts;
  const failed = await post({ mediaKind: 'IMAGE', contentType: 'image/png', expectedBytes: 1024 },
    { id: 'owner-123', role: 'OWNER' });
  assert(failed.status === 400 && aborts === beforeAbort + 1, 'R2 multipart upload aborted when D1 persistence fails');
  principal = null;
  const anonymous = await post({ mediaKind: 'IMAGE', contentType: 'image/webp', expectedBytes: 1024 }, null);
  assert(anonymous.status === 400, 'anonymous caller denied');
  return {
    unrelatedOwnerDeniedBeforeR2: true,
    multipartPlanComputedByServer: true,
    canonicalKeyAndUploadIdPersisted: true,
    unknownFieldsAndOversizeRejected: true,
    r2MultipartAbortedOnD1Failure: true,
    anonymousCallerDenied: true,
  };
}
