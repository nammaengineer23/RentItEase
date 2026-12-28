import { Hono } from 'hono';
import { createPropertyMediaUploadHandler, type PropertyMediaUploadStore } from './property-media-upload-route';

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
const config = {
  endpoint: 'https://00000000000000000000000000000000.r2.cloudflarestorage.com',
  bucket: 'rentitease-private-media',
  accessKeyId: 'SYNTHETIC_ACCESS_KEY',
  secretAccessKey: 'synthetic-secret-never-used-for-network',
};

export async function runPropertyMediaUploadSyntheticTests(): Promise<Record<string, boolean>> {
  const intents: Array<Record<string, unknown>> = [];
  let principal: { id: string; role: string } | null = { id: 'owner-123', role: 'OWNER' };
  let property: { id: string; ownerId: string } | null = { id: 'property-123', ownerId: 'owner-123' };
  const store: PropertyMediaUploadStore = {
    findProperty: async () => property,
    createIntent: async (input) => { intents.push(input as unknown as Record<string, unknown>); },
  };
  const app = new Hono();
  app.use('*', async (context, next) => {
    if (principal) context.set('applicationUser', principal);
    await next();
  });
  app.post('/properties/:id/media/upload-url', async (context) =>
    createPropertyMediaUploadHandler(store, {
      config,
      now: () => new Date('2026-12-07T12:00:00.000Z'),
      createId: () => 'upload-intent-id-123456',
    })(context as never),
  );
  app.onError((error, context) => context.json({ error: error.message }, 400));

  const post = (body: unknown) => app.request('/properties/property-123/media/upload-url', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  });

  const imageResponse = await post({ mediaKind: 'IMAGE', contentType: 'image/webp' });
  const imageBody = await imageResponse.json() as Record<string, unknown>;
  assert(imageResponse.status === 201, 'owner must receive image upload URL');
  assert(typeof imageBody.uploadUrl === 'string', 'upload URL must be returned');
  assert(!('objectKey' in imageBody), 'object key must not be returned as a standalone field');
  assert(typeof imageBody.uploadId === 'string', 'opaque upload ID must be returned');
  assert(intents.length === 1 && intents[0].objectKey === 'properties/property-123/images/upload-intent-id-123456.webp',
    'server must persist generated property-scoped object key');
  assert((intents[0].expiresAt as Date).toISOString() === '2026-12-07T12:05:00.000Z',
    'upload intent must expire in five minutes');

  const beforeForbidden = intents.length;
  principal = { id: 'other-user-123', role: 'OWNER' };
  const forbidden = await post({ mediaKind: 'IMAGE', contentType: 'image/jpeg' });
  assert(forbidden.status === 400 && intents.length === beforeForbidden,
    'unrelated owner must not obtain an upload URL');

  principal = { id: 'admin-user-123', role: 'ADMIN' };
  const adminVideo = await post({ mediaKind: 'ORIGINAL_VIDEO', contentType: 'video/mp4' });
  assert(adminVideo.status === 201, 'admin may upload original property video');
  assert(String(intents[1].objectKey).includes('/original-videos/'), 'original video must use a separate object prefix');

  const invalidKind = await post({ mediaKind: 'IMAGE', contentType: 'video/mp4' });
  const extraField = await post({ mediaKind: 'IMAGE', contentType: 'image/png', objectKey: 'attacker-key' });
  assert(invalidKind.status === 400 && extraField.status === 400,
    'kind/content mismatch and client-supplied object key must be rejected');

  principal = null;
  const unauthenticated = await post({ mediaKind: 'IMAGE', contentType: 'image/png' });
  assert(unauthenticated.status === 400, 'unauthenticated request must be rejected');

  property = null;
  principal = { id: 'admin-user-123', role: 'ADMIN' };
  const missing = await post({ mediaKind: 'IMAGE', contentType: 'image/png' });
  assert(missing.status === 400, 'missing property must be rejected');

  return {
    ownerUploadUrlIssued: true,
    objectKeyGeneratedAndPersistedServerSide: true,
    objectKeyNotReturnedSeparately: true,
    uploadIntentExpiresInFiveMinutes: true,
    unrelatedOwnerDenied: true,
    adminOriginalVideoSeparatePrefix: true,
    invalidMediaAndClientObjectKeyRejected: true,
    unauthenticatedAndMissingPropertyDenied: true,
  };
}
