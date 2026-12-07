import type { Context } from 'hono';
import { ApiError } from '../http/api-error';

type Principal = { id: string; role: string };
type RouteContext = Context<{ Variables: { applicationUser: Principal } }>;
type MediaKind = 'IMAGE' | 'ORIGINAL_VIDEO';
type PendingIntent = {
  id: string; propertyId: string; ownerId: string; objectKey: string;
  mediaKind: MediaKind; contentType: string; status: string; expiresAt: Date;
};
export interface R2HeadObject {
  size: number;
  httpMetadata?: { contentType?: string };
}
export interface PropertyMediaFinalizeStore {
  findIntent(uploadId: string, propertyId: string): Promise<PendingIntent | null>;
  completeImage(input: {
    uploadId: string; propertyId: string; objectKey: string; contentType: string; byteSize: number;
    isPrimary: boolean; displayOrder: number;
  }): Promise<{ imageId: string }>;
}
export interface PropertyMediaFinalizeOptions {
  headObject(objectKey: string): Promise<R2HeadObject | null>;
  now?: () => Date;
  maxImageBytes?: number;
}
function invalid(message: string): never { throw new ApiError('unprocessable_entity', message); }

export function createPropertyMediaFinalizeHandler(
  store: PropertyMediaFinalizeStore,
  options: PropertyMediaFinalizeOptions,
) {
  return async (context: RouteContext) => {
    const user = context.get('applicationUser');
    if (!user?.id) throw new ApiError('unauthorized', 'Authentication required.');
    if (!['USER', 'OWNER', 'ADMIN'].includes(user.role)) {
      throw new ApiError('forbidden', 'This account cannot finalize property media.');
    }
    const propertyId = context.req.param('id');
    const uploadId = context.req.param('uploadId');
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(propertyId) || !/^[A-Za-z0-9_-]{16,64}$/.test(uploadId)) {
      throw new ApiError('not_found', 'Upload intent not found.');
    }
    const intent = await store.findIntent(uploadId, propertyId);
    if (!intent) throw new ApiError('not_found', 'Upload intent not found.');
    if (user.role !== 'ADMIN' && intent.ownerId !== user.id) {
      throw new ApiError('forbidden', 'Only the uploader or an administrator can finalize this media.');
    }
    if (intent.status !== 'PENDING') throw new ApiError('conflict', 'Upload intent is not pending.');
    const now = (options.now ?? (() => new Date()))();
    if (intent.expiresAt.getTime() <= now.getTime()) {
      throw new ApiError('conflict', 'Upload intent has expired.');
    }

    // Original videos stay pending until the separate original-video DB reference
    // and YouTube publication lifecycle are implemented. Never mis-store as image.
    if (intent.mediaKind !== 'IMAGE') {
      throw new ApiError('conflict', 'Original-video finalization is not enabled yet.');
    }
    const object = await options.headObject(intent.objectKey);
    if (!object) invalid('Uploaded object was not found in private storage.');
    const maxBytes = options.maxImageBytes ?? 10 * 1024 * 1024;
    if (!Number.isSafeInteger(object.size) || object.size < 1 || object.size > maxBytes) {
      invalid('Uploaded image exceeds the allowed size or is empty.');
    }
    if (object.httpMetadata?.contentType !== intent.contentType) {
      invalid('Uploaded object content type does not match the signed upload intent.');
    }

    const result = await store.completeImage({
      uploadId: intent.id, propertyId: intent.propertyId, objectKey: intent.objectKey,
      contentType: intent.contentType, byteSize: object.size, isPrimary: false, displayOrder: 0,
    });
    return context.json({
      success: true,
      mediaType: 'IMAGE',
      mediaId: result.imageId,
      message: 'Private property image verified and registered.',
    }, 200);
  };
}
