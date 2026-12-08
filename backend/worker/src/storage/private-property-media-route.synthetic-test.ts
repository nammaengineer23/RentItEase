import { Hono } from 'hono';
import { apiErrorHandler } from '../http/api-error';
import { createPrivatePropertyMediaHandler } from './private-property-media-route';

export async function runPrivatePropertyMediaSyntheticTests(): Promise<Record<string, boolean>> {
  let principal: { id: string; role: string } | null = { id: 'owner-1', role: 'OWNER' };
  let signs = 0;
  const app = new Hono();
  app.onError(apiErrorHandler);
  app.use('*', async (context, next) => {
    if (principal) context.set('applicationUser', principal);
    await next();
  });
  app.get('/properties/:id/media/private', (context) => createPrivatePropertyMediaHandler({
    findPropertyMedia: async (id) => id === 'draft-1' ? ({
      ownerId: 'owner-1',
      images: [{ id: 'img-1', objectKey: 'properties/draft-1/images/private.webp', isPrimary: true, displayOrder: 0, section: 'OTHER', contentType: 'image/webp' }],
    }) : null,
  }, {
    createSignedGetUrl: async (key) => {
      signs++;
      return 'https://private-r2.example/signed/' + encodeURIComponent(key) + '?expires=300';
    },
  })(context));
  const request = () => app.request('/properties/draft-1/media/private');
  const owner = await request();
  const ownerBody = await owner.json() as { data: Array<Record<string, unknown>> };
  if (owner.status !== 200 || ownerBody.data.length !== 1 || signs !== 1 ||
      ownerBody.data[0].objectKey !== undefined) throw new Error('Owner should preview private draft media without object-key disclosure.');
  principal = { id: 'other-user', role: 'USER' };
  signs = 0;
  const unrelated = await request();
  if (unrelated.status !== 403 || signs !== 0) throw new Error('Unrelated user must not receive signed media URLs.');
  principal = { id: 'admin-1', role: 'ADMIN' };
  const admin = await request();
  if (admin.status !== 200 || signs !== 1) throw new Error('Administrator should be able to preview private media.');
  principal = null;
  signs = 0;
  const anonymous = await request();
  if (anonymous.status !== 401 || signs !== 0) throw new Error('Anonymous requests must not receive signed URLs.');
  principal = { id: 'owner-1', role: 'OWNER' };
  const missing = await app.request('/properties/missing/media/private');
  if (missing.status !== 404 || signs !== 0) throw new Error('Missing properties must not receive signed URLs.');
  return {
    ownerCanPreviewPrivateDraft: true,
    unrelatedUserDeniedBeforeSigning: true,
    adminCanPreviewPrivateMedia: true,
    anonymousDeniedBeforeSigning: true,
    missingPropertyDeniedBeforeSigning: true,
    objectKeysNeverReturned: true,
  };
}
