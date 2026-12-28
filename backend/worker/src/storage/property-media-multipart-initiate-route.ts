import type { Context } from 'hono';
import { ApiError } from '../http/api-error';
import type { PropertyMediaR2Bucket } from './property-media-multipart-r2';
import type { PropertyMediaMultipartSession } from './property-media-multipart.d1-repository';

type Principal = { id: string; role: string };
type RouteContext = Context<{ Variables: { applicationUser: Principal } }>;
type MediaKind = 'IMAGE' | 'ORIGINAL_VIDEO';
type PropertyAccess = { id: string; ownerId: string };
export interface MultipartInitiateStore {
  findProperty(propertyId: string): Promise<PropertyAccess | null>;
  createIntentAndSession(input: {
    intent: {
      id: string; propertyId: string; ownerId: string; objectKey: string;
      mediaKind: MediaKind; contentType: string; expiresAt: string; now: string;
    };
    session: Omit<PropertyMediaMultipartSession,
      'status' | 'createdAt' | 'updatedAt' | 'completedAt' | 'abortedAt' | 'attempts' |
      'nextAttemptAt' | 'leaseOwner' | 'leaseExpiresAt' | 'lastErrorCode' | 'recoveryAction'>;
  }): Promise<void>;
}
const imageTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);
const videoTypes = new Set(['video/mp4', 'video/quicktime', 'video/x-m4v']);
const extensions: Record<string, string> = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp',
  'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/x-m4v': 'm4v',
};
const PART_SIZE = 5 * 1024 * 1024;
const MAX_BYTES = 500 * 1024 * 1024;
function bad(message: string): never { throw new ApiError('bad_request', message); }

export function createPropertyMediaMultipartInitiateHandler(input: {
  store: MultipartInitiateStore;
  bucket: PropertyMediaR2Bucket;
  now?: () => Date;
  createId?: () => string;
  partSize?: number;
  maxBytes?: number;
}) {
  return async (context: RouteContext) => {
    const user = context.get('applicationUser');
    if (!user?.id) throw new ApiError('unauthorized', 'Authentication required.');
    if (!['USER', 'OWNER', 'ADMIN'].includes(user.role)) {
      throw new ApiError('forbidden', 'This account cannot upload property media.');
    }
    const propertyId = context.req.param('id');
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(propertyId)) throw new ApiError('not_found', 'Property not found.');
    const property = await input.store.findProperty(propertyId);
    if (!property) throw new ApiError('not_found', 'Property not found.');
    if (user.role !== 'ADMIN' && property.ownerId !== user.id) {
      throw new ApiError('forbidden', 'Only the property owner or an administrator can upload media.');
    }
    const body = await context.req.json().catch(() => null) as Record<string, unknown> | null;
    if (!body || typeof body !== 'object' || Array.isArray(body)) bad('A JSON object is required.');
    if (Object.keys(body).some((key) => !['mediaKind', 'contentType', 'expectedBytes'].includes(key))) {
      bad('Unknown multipart upload field.');
    }
    const mediaKind = body.mediaKind;
    const contentType = body.contentType;
    const expectedBytes = body.expectedBytes;
    if (mediaKind !== 'IMAGE' && mediaKind !== 'ORIGINAL_VIDEO') bad('Invalid mediaKind.');
    if (typeof contentType !== 'string' ||
        (mediaKind === 'IMAGE' && !imageTypes.has(contentType)) ||
        (mediaKind === 'ORIGINAL_VIDEO' && !videoTypes.has(contentType))) bad('Unsupported media content type.');
    const partSize = input.partSize ?? PART_SIZE;
    const maxBytes = input.maxBytes ?? MAX_BYTES;
    if (!Number.isSafeInteger(partSize) || partSize < PART_SIZE ||
        !Number.isSafeInteger(maxBytes) || maxBytes < partSize || maxBytes > MAX_BYTES) {
      throw new Error('Multipart server limits are invalid.');
    }
    if (!Number.isSafeInteger(expectedBytes) || (expectedBytes as number) < 1 || (expectedBytes as number) > maxBytes) {
      bad('expectedBytes must be a positive size within the upload limit.');
    }
    const expectedPartCount = Math.ceil((expectedBytes as number) / partSize);
    if (expectedPartCount > 10_000) bad('Upload requires too many multipart parts.');
    const now = (input.now ?? (() => new Date()))();
    const id = (input.createId ?? (() => crypto.randomUUID()))();
    if (!/^[A-Za-z0-9_-]{16,64}$/.test(id)) throw new Error('Multipart ID generator returned an unsafe value.');
    const folder = mediaKind === 'IMAGE' ? 'images' : 'original-videos';
    const objectKey = 'properties/' + property.id + '/' + folder + '/' + id + '.' + extensions[contentType];
    const expiresAt = new Date(now.getTime() + 60 * 60 * 1000);
    const multipart = await input.bucket.createMultipartUpload(objectKey, {
      httpMetadata: { contentType },
    });
    try {
      await input.store.createIntentAndSession({
        intent: {
          id, propertyId: property.id, ownerId: user.id, objectKey,
          mediaKind, contentType, expiresAt: expiresAt.toISOString(), now: now.toISOString(),
        },
        session: {
          id, uploadIntentId: id, r2UploadId: multipart.uploadId,
          propertyId: property.id, ownerId: user.id, mediaKind, objectKey, contentType,
          partSize, maxBytes, expectedBytes: expectedBytes as number, expectedPartCount,
          expiresAt: expiresAt.toISOString(),
        },
      });
    } catch (error) {
      await multipart.abort().catch(() => undefined);
      throw error;
    }
    return context.json({
      success: true, uploadSessionId: id, partSize, expectedPartCount,
      expectedBytes, expiresAt: expiresAt.toISOString(),
      partUploadPath: '/properties/' + property.id + '/media/multipart/' + id + '/parts',
    }, 201);
  };
}
