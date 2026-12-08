import type { Context } from 'hono';
import { ApiError } from '../http/api-error';

type Principal = { id: string; role: string };
type RouteContext = Context<{ Variables: { applicationUser: Principal } }>;
export interface PrivateOriginalVideoStore {
  findPropertyVideos(propertyId: string): Promise<{
    ownerId: string;
    videos: Array<{
      id: string; objectKey: string; contentType: string; byteSize: bigint;
      status: string; createdAt: Date; youtubePublicationId: string | null;
      youtubeUrl: string | null; youtubePublishedAt: Date | null;
    }>;
  } | null>;
}
export interface PrivateOriginalVideoOptions {
  createSignedGetUrl(objectKey: string): Promise<string>;
}
export function createPrivateOriginalVideoHandler(
  store: PrivateOriginalVideoStore,
  options: PrivateOriginalVideoOptions,
) {
  return async (context: RouteContext) => {
    const user = context.get('applicationUser');
    if (!user?.id) throw new ApiError('unauthorized', 'Authentication required.');
    if (!['USER', 'OWNER', 'ADMIN'].includes(user.role)) {
      throw new ApiError('forbidden', 'This account cannot access original property videos.');
    }
    const propertyId = context.req.param('id');
    if (!propertyId || propertyId.length > 128) throw new ApiError('not_found', 'Property not found.');
    const property = await store.findPropertyVideos(propertyId);
    if (!property) throw new ApiError('not_found', 'Property not found.');
    if (user.role !== 'ADMIN' && property.ownerId !== user.id) {
      throw new ApiError('forbidden', 'Only the property owner or an administrator can preview original videos.');
    }
    const videos = await Promise.all(property.videos
      .filter((video) => video.status === 'AVAILABLE')
      .map(async (video) => ({
        id: video.id,
        url: await options.createSignedGetUrl(video.objectKey),
        contentType: video.contentType,
        byteSize: Number(video.byteSize),
        createdAt: video.createdAt.toISOString(),
        youtubePublicationId: video.youtubePublicationId,
        youtubeUrl: video.youtubeUrl,
        youtubePublishedAt: video.youtubePublishedAt?.toISOString() ?? null,
      })));
    return context.json({ success: true, expiresInSeconds: 300, data: videos });
  };
}
