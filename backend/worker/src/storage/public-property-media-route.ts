import type { Context } from 'hono';
import { ApiError } from '../http/api-error';

export interface PublicPropertyMediaStore {
  findPublishedImages(propertyId: string): Promise<Array<{
    id: string;
    objectKey: string;
    isPrimary: boolean;
    displayOrder: number;
    section: string;
    contentType: string | null;
  }> | null>;
}
export interface PublicPropertyMediaOptions {
  createSignedGetUrl(objectKey: string): Promise<string>;
}
export function createPublicPropertyMediaHandler(
  store: PublicPropertyMediaStore,
  options: PublicPropertyMediaOptions,
) {
  return async (context: Context) => {
    const propertyId = context.req.param('id');
    if (!propertyId || propertyId.length > 128) {
      throw new ApiError('not_found', 'Property not found.');
    }
    const images = await store.findPublishedImages(propertyId);
    if (!images) throw new ApiError('not_found', 'Property not found.');

    const data = await Promise.all(images.map(async (image) => ({
      id: image.id,
      url: await options.createSignedGetUrl(image.objectKey),
      isPrimary: image.isPrimary,
      displayOrder: image.displayOrder,
      section: image.section,
      contentType: image.contentType,
    })));
    return context.json({
      success: true,
      expiresInSeconds: 300,
      data,
    });
  };
}
