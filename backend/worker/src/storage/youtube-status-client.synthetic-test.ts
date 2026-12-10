import { fetchYoutubeVideoStatus } from './youtube-status-client';

export async function runYoutubeStatusClientSyntheticTests(): Promise<Record<string, boolean>> {
  let requestedUrl = '';
  let authorization = '';
  const validResponse = {
    items: [{
      id: 'youtube-video-123',
      status: { uploadStatus: 'processed', privacyStatus: 'public' },
      processingDetails: { processingStatus: 'succeeded' },
    }],
  };
  const fetcher = async (input: RequestInfo | URL, init?: RequestInit) => {
    requestedUrl = String(input);
    authorization = new Headers(init?.headers).get('Authorization') ?? '';
    return new Response(JSON.stringify(validResponse), { status: 200 });
  };
  const video = await fetchYoutubeVideoStatus({
    videoId: 'youtube-video-123', accessToken: 'server-access-token', fetcher,
  });
  if (video.status.uploadStatus !== 'processed' ||
      video.status.privacyStatus !== 'public' ||
      video.processingDetails?.processingStatus !== 'succeeded' ||
      !requestedUrl.startsWith('https://www.googleapis.com/youtube/v3/videos?') ||
      !requestedUrl.includes('part=status%2CprocessingDetails') ||
      !requestedUrl.includes('id=youtube-video-123') ||
      authorization !== 'Bearer server-access-token') {
    throw new Error('YouTube status client did not retrieve the expected authoritative fields.');
  }

  const rejects: Array<() => Promise<unknown>> = [
    () => fetchYoutubeVideoStatus({ videoId: '../bad', accessToken: 'token', fetcher }),
    () => fetchYoutubeVideoStatus({ videoId: 'valid-id', accessToken: 'bad\ntoken', fetcher }),
    () => fetchYoutubeVideoStatus({
      videoId: 'valid-id', accessToken: 'token',
      fetcher: async () => new Response('denied', { status: 403 }),
    }),
    () => fetchYoutubeVideoStatus({
      videoId: 'valid-id', accessToken: 'token',
      fetcher: async () => new Response(JSON.stringify({ items: [] }), { status: 200 }),
    }),
    () => fetchYoutubeVideoStatus({
      videoId: 'valid-id', accessToken: 'token',
      fetcher: async () => new Response(JSON.stringify({ items: [{ id: 'other', status: {} }] }), { status: 200 }),
    }),
    () => fetchYoutubeVideoStatus({
      videoId: 'valid-id', accessToken: 'token',
      fetcher: async () => new Response('{', { status: 200 }),
    }),
  ];
  for (const reject of rejects) {
    let rejected = false;
    try { await reject(); } catch { rejected = true; }
    if (!rejected) throw new Error('YouTube status client accepted an invalid response or request.');
  }

  return {
    requestsOfficialVideosListEndpoint: true,
    requestsOnlyStatusAndProcessingDetails: true,
    usesServerBearerToken: true,
    rejectsInvalidVideoIdAndToken: true,
    rejectsProviderAuthorizationFailure: true,
    rejectsMissingOrMismatchedVideo: true,
    rejectsMalformedProviderJson: true,
  };
}
