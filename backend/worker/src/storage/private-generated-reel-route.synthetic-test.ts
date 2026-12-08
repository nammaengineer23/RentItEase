import { Hono } from 'hono';
import { apiErrorHandler } from '../http/api-error';
import { createPrivateGeneratedReelHandler } from './private-generated-reel-route';

export async function runPrivateGeneratedReelSyntheticTests(): Promise<Record<string, boolean>> {
  let principal: { id: string; role: string } | null = { id: 'owner-1', role: 'OWNER' };
  let signs = 0;
  const app = new Hono(); app.onError(apiErrorHandler);
  app.use('*', async (context, next) => { if (principal) context.set('applicationUser', principal); await next(); });
  app.get('/properties/:id/media/generated-reels/private', (context) => createPrivateGeneratedReelHandler({
    findPropertyReels: async (id) => id === 'property-1' ? ({ ownerId: 'owner-1', reels: [
      { id: 'reel-1', objectKey: 'properties/property-1/generated-reels/reel.mp4', contentType: 'video/mp4', byteSize: 4096n,
        status: 'AVAILABLE', createdAt: new Date('2026-12-08T00:00:00.000Z'), youtubePublicationId: 'yt-123',
        youtubeUrl: 'https://www.youtube.com/watch?v=yt-123', youtubePublishedAt: new Date('2026-12-08T01:00:00.000Z') },
      { id: 'reel-retired', objectKey: 'properties/property-1/generated-reels/retired.mp4', contentType: 'video/mp4', byteSize: 1024n,
        status: 'RETIRED', createdAt: new Date('2026-12-07T00:00:00.000Z'), youtubePublicationId: null, youtubeUrl: null, youtubePublishedAt: null },
    ] }) : null,
  }, { createSignedGetUrl: async (key) => { signs++; return 'https://private-r2.example/signed/' + encodeURIComponent(key); } })(context));
  const request = () => app.request('/properties/property-1/media/generated-reels/private');
  const owner = await request(); const body = await owner.json() as { data: Array<Record<string, unknown>>; mediaType: string };
  if (owner.status !== 200 || body.mediaType !== 'GENERATED_REEL' || body.data.length !== 1 || signs !== 1 ||
      body.data[0].objectKey !== undefined || body.data[0].youtubeUrl !== 'https://www.youtube.com/watch?v=yt-123') {
    throw new Error('Owner preview must return only available generated reels and safe publication metadata.');
  }
  principal = { id: 'other-user', role: 'USER' }; signs = 0;
  const unrelated = await request(); if (unrelated.status !== 403 || signs !== 0) throw new Error('Unrelated users must be denied before signing.');
  principal = { id: 'admin-1', role: 'ADMIN' }; const admin = await request();
  if (admin.status !== 200 || signs !== 1) throw new Error('Admins must be able to preview generated reels.');
  principal = null; signs = 0; const anonymous = await request();
  if (anonymous.status !== 401 || signs !== 0) throw new Error('Anonymous access must be denied before signing.');
  return { ownerCanPreviewGeneratedReels: true, retiredReelsExcluded: true, youtubePublicationDisplayedSeparately: true,
    unrelatedUserDeniedBeforeSigning: true, adminCanPreviewGeneratedReels: true, anonymousDeniedBeforeSigning: true, objectKeysNeverReturned: true };
}
