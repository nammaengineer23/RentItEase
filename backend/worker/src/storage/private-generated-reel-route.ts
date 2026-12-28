import type { Context } from 'hono';
import { ApiError } from '../http/api-error';

type Principal = { id: string; role: string };
type RouteContext = Context<{ Variables: { applicationUser: Principal } }>;
export interface PrivateGeneratedReelStore {
  findPropertyReels(propertyId: string): Promise<{
    ownerId: string;
    reels: Array<{
      id: string; objectKey: string; contentType: string; byteSize: bigint;
      status: string; createdAt: Date; youtubePublicationId: string | null;
      youtubeUrl: string | null; youtubePublishedAt: Date | null;
    }>;
  } | null>;
}
export interface PrivateGeneratedReelOptions {
  createSignedGetUrl(objectKey: string): Promise<string>;
}

/** Owner/admin preview only. Generated reels remain separate from original uploads. */
export function createPrivateGeneratedReelHandler(
  store: PrivateGeneratedReelStore,
  options: PrivateGeneratedReelOptions,
) {
  return async (context: RouteContext) => {
    const user = context.get('applicationUser');
    if (!user?.id) throw new ApiError('unauthorized', 'Authentication required.');
    if (!['USER', 'OWNER', 'ADMIN'].includes(user.role)) {
      throw new ApiError('forbidden', 'This account cannot access generated property reels.');
    }
    const propertyId = context.req.param('id');
    if (!propertyId || propertyId.length > 128) throw new ApiError('not_found', 'Property not found.');
    const property = await store.findPropertyReels(propertyId);
    if (!property) throw new ApiError('not_found', 'Property not found.');
    if (user.role !== 'ADMIN' && property.ownerId !== user.id) {
      throw new ApiError('forbidden', 'Only the property owner or an administrator can preview generated reels.');
    }
    const reels = await Promise.all(property.reels
      .filter((reel) => reel.status === 'AVAILABLE')
      .map(async (reel) => ({
        id: reel.id,
        url: await options.createSignedGetUrl(reel.objectKey),
        contentType: reel.contentType,
        byteSize: Number(reel.byteSize),
        createdAt: reel.createdAt.toISOString(),
        youtubePublicationId: reel.youtubePublicationId,
        youtubeUrl: reel.youtubeUrl,
        youtubePublishedAt: reel.youtubePublishedAt?.toISOString() ?? null,
      })));
    return context.json({ success: true, mediaType: 'GENERATED_REEL', expiresInSeconds: 300, data: reels });
  };
}
