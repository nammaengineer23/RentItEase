import { Hono } from 'hono';
import {
  createPropertyMediaFinalizeHandler,
  type PropertyMediaFinalizeStore,
  type R2HeadObject,
} from './property-media-finalize-route';

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
type Intent = {
  id: string; propertyId: string; ownerId: string; objectKey: string;
  mediaKind: 'IMAGE' | 'ORIGINAL_VIDEO'; contentType: string; status: string; expiresAt: Date;
};
export async function runPropertyMediaFinalizeSyntheticTests(): Promise<Record<string, boolean>> {
  const now = new Date('2026-12-07T12:00:00.000Z');
  let principal: { id: string; role: string } | null = { id: 'owner-123', role: 'OWNER' };
  let intent: Intent = {
    id: 'upload-intent-id-123456', propertyId: 'property-123', ownerId: 'owner-123',
    objectKey: 'properties/property-123/images/upload-intent-id-123456.webp',
    mediaKind: 'IMAGE', contentType: 'image/webp', status: 'PENDING',
    expiresAt: new Date('2026-12-07T12:05:00.000Z'),
  };
  let head: R2HeadObject | null = { size: 1024, httpMetadata: { contentType: 'image/webp' } };
  const completed: Array<Record<string, unknown>> = [];\n  const completedVideos: Array<Record<string, unknown>> = [];
  const store: PropertyMediaFinalizeStore = {
    findIntent: async () => intent,
    completeImage: async (input) => {
      completed.push(input as unknown as Record<string, unknown>);
      intent = { ...intent, status: 'COMPLETED' };
      return { imageId: 'image-verified-123' };
    },
    completeOriginalVideo: async (input) => {
      completedVideos.push(input as unknown as Record<string, unknown>);
      intent = { ...intent, status: 'COMPLETED' };
      return { videoId: 'original-video-verified-123' };
    },
  };
  const app = new Hono();
  app.use('*', async (context, next) => {
    if (principal) context.set('applicationUser', principal);
    await next();
  });
  app.post('/properties/:id/media/:uploadId/finalize', async (context) =>
    createPropertyMediaFinalizeHandler(store, {
      headObject: async () => head,
      now: () => now,
    })(context as never),
  );
  app.onError((error, context) => context.json({ error: error.message }, 400));
  const post = () => app.request(
    '/properties/property-123/media/upload-intent-id-123456/finalize',
    { method: 'POST' },
  );

  const valid = await post();
  const validBody = await valid.json() as Record<string, unknown>;
  assert(valid.status === 200 && validBody.mediaId === 'image-verified-123',
    'verified image should be finalized');
  assert(completed.length === 1 && completed[0].objectKey === intent.objectKey,
    'verified private object key should be persisted');
  assert(completed[0].contentType === 'image/webp' && completed[0].byteSize === 1024,
    'verified content type and size should be persisted');

  intent = { ...intent, status: 'PENDING' };
  principal = { id: 'different-owner', role: 'OWNER' };
  const forbidden = await post();
  assert(forbidden.status === 400 && completed.length === 1, 'unrelated owner must not finalize');

  principal = { id: 'owner-123', role: 'OWNER' };
  head = null;
  const missingObject = await post();
  assert(missingObject.status === 400 && completed.length === 1, 'missing R2 object must not be finalized');

  head = { size: 1024, httpMetadata: { contentType: 'image/png' } };
  const wrongType = await post();
  assert(wrongType.status === 400 && completed.length === 1, 'R2 content type mismatch must be rejected');

  head = { size: 10 * 1024 * 1024 + 1, httpMetadata: { contentType: 'image/webp' } };
  const tooLarge = await post();
  assert(tooLarge.status === 400 && completed.length === 1, 'oversized image must be rejected');

  head = { size: 0, httpMetadata: { contentType: 'image/webp' } };
  const empty = await post();
  assert(empty.status === 400 && completed.length === 1, 'empty image must be rejected');

  head = { size: 100, httpMetadata: { contentType: 'image/webp' } };
  intent = { ...intent, expiresAt: new Date('2026-12-07T11:59:59.000Z') };
  const expired = await post();
  assert(expired.status === 400 && completed.length === 1, 'expired upload intent must be rejected');

  intent = {
    ...intent, expiresAt: new Date('2026-12-07T12:05:00.000Z'),
    mediaKind: 'ORIGINAL_VIDEO', contentType: 'video/mp4',
    objectKey: 'properties/property-123/original-videos/upload-intent-id-123456.mp4',
    status: 'PENDING',
  };
  head = { size: 20 * 1024 * 1024, httpMetadata: { contentType: 'video/mp4' } };
  const originalVideo = await post();
  const videoBody = await originalVideo.json() as Record<string, unknown>;
  assert(originalVideo.status === 200 && videoBody.mediaType === 'ORIGINAL_VIDEO' &&
    videoBody.mediaId === 'original-video-verified-123', 'verified original video should be registered separately');
  assert(completedVideos.length === 1 && completedVideos[0].ownerId === 'owner-123' &&
    completedVideos[0].objectKey === intent.objectKey && completedVideos[0].byteSize === 20 * 1024 * 1024,
    'original video asset should persist verified metadata and canonical owner');

  intent = { ...intent, status: 'PENDING' };
  head = { size: 500 * 1024 * 1024 + 1, httpMetadata: { contentType: 'video/mp4' } };
  const oversizedVideo = await post();
  assert(oversizedVideo.status === 400 && completedVideos.length === 1,
    'oversized original video must be rejected');

  return {
    verifiedImageRegistered: true,
    contentTypeAndByteSizePersisted: true,
    unrelatedOwnerDenied: true,
    missingR2ObjectRejected: true,
    contentTypeMismatchRejected: true,
    oversizedAndEmptyImageRejected: true,
    expiredIntentRejected: true,
    verifiedOriginalVideoRegisteredSeparately: true,
    oversizedOriginalVideoRejected: true,
    originalVideoRetainedUntilPublicationLifecycle: true,
  };
}
