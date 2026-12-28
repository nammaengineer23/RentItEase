import type { Context } from 'hono';
import { ApiError } from '../http/api-error';
import { createR2PresignedPutUrl, type R2PresignConfig } from './r2-presigner';

type Principal = { id: string; role: string };
type RouteContext = Context<{ Variables: { applicationUser: Principal } }>;
type MediaKind = 'IMAGE' | 'ORIGINAL_VIDEO';
type PropertyAccess = { id: string; ownerId: string };
type UploadIntent = {
  id: string; propertyId: string; ownerId: string; objectKey: string;
  mediaKind: MediaKind; contentType: string; expiresAt: Date;
};
export interface PropertyMediaUploadStore {
  findProperty(propertyId: string): Promise<PropertyAccess | null>;
  createIntent(input: UploadIntent): Promise<void>;
}
export interface PropertyMediaUploadOptions {
  config: R2PresignConfig;
  now?: () => Date;
  createId?: () => string;
}
const imageTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);
const videoTypes = new Set(['video/mp4', 'video/quicktime', 'video/x-m4v']);
function bad(message: string): never { throw new ApiError('bad_request', message); }

export function createPropertyMediaUploadHandler(
  store: PropertyMediaUploadStore,
  options: PropertyMediaUploadOptions,
) {
  return async (context: RouteContext) => {
    const user = context.get('applicationUser');
    if (!user?.id) throw new ApiError('unauthorized', 'Authentication required.');
    if (user.role !== 'USER' && user.role !== 'OWNER' && user.role !== 'ADMIN') {
      throw new ApiError('forbidden', 'This account cannot upload property media.');
    }

    const propertyId = context.req.param('id');
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(propertyId)) throw new ApiError('not_found', 'Property not found.');
    const property = await store.findProperty(propertyId);
    if (!property) throw new ApiError('not_found', 'Property not found.');
    if (user.role !== 'ADMIN' && property.ownerId !== user.id) {
      throw new ApiError('forbidden', 'Only the property owner or an administrator can upload media.');
    }

    const body = await context.req.json().catch(() => null) as Record<string, unknown> | null;
    if (!body || typeof body !== 'object' || Array.isArray(body)) bad('A JSON object is required.');
    if (Object.keys(body).some((key) => !['mediaKind', 'contentType'].includes(key))) {
      bad('Unknown upload field.');
    }
    const mediaKind = body.mediaKind;
    const contentType = body.contentType;
    if (mediaKind !== 'IMAGE' && mediaKind !== 'ORIGINAL_VIDEO') bad('Invalid mediaKind.');
    if (typeof contentType !== 'string') bad('Invalid contentType.');
    if (mediaKind === 'IMAGE' && !imageTypes.has(contentType)) bad('Unsupported image content type.');
    if (mediaKind === 'ORIGINAL_VIDEO' && !videoTypes.has(contentType)) bad('Unsupported original-video content type.');

    const now = (options.now ?? (() => new Date()))();
    const id = (options.createId ?? (() => crypto.randomUUID()))();
    if (!/^[A-Za-z0-9_-]{16,64}$/.test(id)) throw new Error('Upload intent ID generator returned an unsafe value.');
    const extension: Record<string, string> = {
      'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp',
      'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/x-m4v': 'm4v',
    };
    const folder = mediaKind === 'IMAGE' ? 'images' : 'original-videos';
    const objectKey = 'properties/' + property.id + '/' + folder + '/' + id + '.' + extension[contentType];
    const expiresAt = new Date(now.getTime() + 5 * 60 * 1000);
    const signed = await createR2PresignedPutUrl(options.config, objectKey, contentType, {
      now, expiresInSeconds: 300,
    });
    await store.createIntent({
      id, propertyId: property.id, ownerId: user.id, objectKey,
      mediaKind, contentType, expiresAt,
    });
    return context.json({
      success: true,
      uploadId: id,
      uploadUrl: signed.url,
      headers: signed.headers,
      expiresAt: expiresAt.toISOString(),
      message: 'Upload URL issued. Complete the upload before the URL expires.',
    }, 201);
  };
}
