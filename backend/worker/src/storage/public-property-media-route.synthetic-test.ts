import { Hono } from 'hono';
import { apiErrorHandler } from '../http/api-error';
import { createPublicPropertyMediaHandler } from './public-property-media-route';

export async function runPublicPropertyMediaSyntheticTests(): Promise<Record<string, boolean>> {
  let found = true;
  let signedKeys: string[] = [];
  const app = new Hono();
  app.onError(apiErrorHandler);
  app.get('/properties/:id/media', (context) => createPublicPropertyMediaHandler({
    findPublishedImages: async (propertyId) => {
      if (!found || propertyId !== 'published-property') return null;
      return [
        { id: 'image-1', objectKey: 'properties/published-property/images/one.webp', isPrimary: true, displayOrder: 0, section: 'LIVING_ROOM', contentType: 'image/webp' },
        { id: 'image-2', objectKey: 'properties/published-property/images/two.jpg', isPrimary: false, displayOrder: 1, section: 'BEDROOM', contentType: 'image/jpeg' },
      ];
    },
  }, {
    createSignedGetUrl: async (key) => {
      signedKeys.push(key);
      return 'https://private-r2.example/signed/' + encodeURIComponent(key) + '?expires=300';
    },
  })(context));
  const response = await app.request('/properties/published-property/media');
  const body = await response.json() as { expiresInSeconds: number; data: Array<Record<string, unknown>> };
  if (response.status !== 200 || body.expiresInSeconds !== 300 || body.data.length !== 2) {
    throw new Error('Published property images should return short-lived signed URLs.');
  }
  if (body.data[0].url === undefined || body.data[0].objectKey !== undefined ||
      body.data[0].isPrimary !== true || signedKeys.length !== 2) {
    throw new Error('Image response must include signed URLs and never expose object keys.');
  }
  found = false;
  signedKeys = [];
  const hidden = await app.request('/properties/draft-property/media');
  if (hidden.status !== 404 || signedKeys.length !== 0) {
    throw new Error('Unavailable or private property must not receive signed image URLs.');
  }
  return {
    publishedImagesReceiveShortLivedUrls: true,
    privateObjectKeysNeverReturned: true,
    imageOrderAndMetadataPreserved: true,
    hiddenPropertiesReceiveNoSignedUrls: true,
  };
}
