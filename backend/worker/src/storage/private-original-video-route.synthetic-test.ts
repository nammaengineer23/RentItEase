import { Hono } from 'hono';
import { apiErrorHandler } from '../http/api-error';
import { createPrivateOriginalVideoHandler } from './private-original-video-route';

export async function runPrivateOriginalVideoSyntheticTests(): Promise<Record<string, boolean>> {
  let principal: { id: string; role: string } | null = { id: 'owner-1', role: 'OWNER' };
  let signs = 0;
  const app = new Hono();
  app.onError(apiErrorHandler);
  app.use('*', async (context, next) => {
    if (principal) context.set('applicationUser', principal);
    await next();
  });
  app.get('/properties/:id/media/original-video/private', (context) => createPrivateOriginalVideoHandler({
    findPropertyVideos: async (id) => id === 'draft-1' ? ({
      ownerId: 'owner-1',
      videos: [
        { id: 'video-1', objectKey: 'properties/draft-1/original-videos/source.mp4', contentType: 'video/mp4',
          byteSize: 2048n, status: 'AVAILABLE', createdAt: new Date('2026-12-08T00:00:00.000Z'),
          youtubePublicationId: null, youtubeUrl: null, youtubePublishedAt: null },
        { id: 'video-deleted', objectKey: 'properties/draft-1/original-videos/old.mp4', contentType: 'video/mp4',
          byteSize: 100n, status: 'DELETED', createdAt: new Date('2026-12-07T00:00:00.000Z'),
          youtubePublicationId: null, youtubeUrl: null, youtubePublishedAt: null },
      ],
    }) : null,
  }, {
    createSignedGetUrl: async (key) => { signs++; return 'https://private-r2.example/signed/' + encodeURIComponent(key); },
  })(context));
  const request = () => app.request('/properties/draft-1/media/original-video/private');
  const owner = await request();
  const body = await owner.json() as { data: Array<Record<string, unknown>> };
  if (owner.status !== 200 || body.data.length !== 1 || signs !== 1 ||
      body.data[0].objectKey !== undefined || body.data[0].youtubeUrl !== null) {
    throw new Error('Owner preview should expose only available original videos and safe metadata.');
  }
  principal = { id: 'other-user', role: 'USER' }; signs = 0;
  const unrelated = await request();
  if (unrelated.status !== 403 || signs !== 0) throw new Error('Unrelated user must not receive a signed video URL.');
  principal = { id: 'admin-1', role: 'ADMIN' };
  const admin = await request();
  if (admin.status !== 200 || signs !== 1) throw new Error('Admin should preview original video.');
  principal = null; signs = 0;
  const anonymous = await request();
  if (anonymous.status !== 401 || signs !== 0) throw new Error('Anonymous access must be denied before signing.');
  return {
    ownerCanPreviewOriginalVideo: true,
    onlyAvailableOriginalVideosReturned: true,
    unrelatedUserDeniedBeforeSigning: true,
    adminCanPreviewOriginalVideo: true,
    anonymousDeniedBeforeSigning: true,
    objectKeysNeverReturned: true,
  };
}
