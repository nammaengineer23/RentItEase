import type { Context } from 'hono';
import { ApiError } from '../http/api-error';

type Principal = { id: string; role: string };
type RouteContext = Context<{ Variables: { applicationUser: Principal } }>;
export interface PrivatePropertyMediaStore {
  findPropertyMedia(propertyId: string): Promise<{
    ownerId: string;
    images: Array<{
      id: string; objectKey: string; isPrimary: boolean; displayOrder: number;
      section: string; contentType: string | null;
    }>;
  } | null>;
}
export interface PrivatePropertyMediaOptions {
  createSignedGetUrl(objectKey: string): Promise<string>;
}
export function createPrivatePropertyMediaHandler(
  store: PrivatePropertyMediaStore,
  options: PrivatePropertyMediaOptions,
) {
  return async (context: RouteContext) => {
    const user = context.get('applicationUser');
    if (!user?.id) throw new ApiError('unauthorized', 'Authentication required.');
    if (!['USER', 'OWNER', 'ADMIN'].includes(user.role)) {
      throw new ApiError('forbidden', 'This account cannot access property media.');
    }
    const propertyId = context.req.param('id');
    if (!propertyId || propertyId.length > 128) throw new ApiError('not_found', 'Property not found.');
    const property = await store.findPropertyMedia(propertyId);
    if (!property) throw new ApiError('not_found', 'Property not found.');
    if (user.role !== 'ADMIN' && property.ownerId !== user.id) {
      throw new ApiError('forbidden', 'Only the property owner or an administrator can preview private media.');
    }
    const data = await Promise.all(property.images.map(async (image) => ({
      id: image.id,
      url: await options.createSignedGetUrl(image.objectKey),
      isPrimary: image.isPrimary,
      displayOrder: image.displayOrder,
      section: image.section,
      contentType: image.contentType,
    })));
    return context.json({ success: true, expiresInSeconds: 300, data });
  };
}
