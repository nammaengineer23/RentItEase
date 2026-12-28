import { uploadYoutubeVideo, type YoutubeVideoUploadFetcher } from './youtube-video-upload-client';

const assert = (condition: unknown, message: string): asserts condition => {
  if (!condition) throw new Error(message);
};

function stream(): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new Uint8Array([1, 2, 3]));
      controller.close();
    },
  });
}

export async function runYoutubeVideoUploadClientSyntheticTests(): Promise<Record<string, boolean>> {
  let initRequest: { url: string; init?: RequestInit } | undefined;
  let uploadRequest: { url: string; init?: RequestInit } | undefined;
  const fetcher: YoutubeVideoUploadFetcher = async (input, init) => {
    const url = String(input);
    if (init?.method === 'POST') {
      initRequest = { url, init };
      return new Response(null, {
        status: 200,
        headers: { location: 'https://www.googleapis.com/upload/youtube/session/opaque' },
      });
    }
    uploadRequest = { url, init };
    return Response.json({ id: 'youtube_video_123' }, { status: 200 });
  };

  const result = await uploadYoutubeVideo({
    accessToken: 'server-only-access-token',
    media: stream(),
    contentType: 'video/mp4',
    byteSize: 3,
    title: 'RentItEase property reel',
    description: 'Generated property reel',
    fetcher,
  });
  assert(result.videoId === 'youtube_video_123', 'uploaded video ID should be returned');
  assert(initRequest?.url.includes('uploadType=resumable'), 'upload must use resumable protocol');
  assert(initRequest?.url.includes('part=snippet%2Cstatus'), 'upload must set snippet and status parts');
  const metadata = JSON.parse(String(initRequest?.init?.body)) as {
    snippet?: { title?: string };
    status?: { privacyStatus?: string };
  };
  assert(metadata.snippet?.title === 'RentItEase property reel', 'video metadata should be submitted');
  assert(metadata.status?.privacyStatus === 'public', 'public visibility should be the default');
  assert(initRequest?.init?.headers instanceof Object, 'initialization headers should exist');
  const initHeaders = new Headers(initRequest?.init?.headers);
  assert(initHeaders.get('authorization') === 'Bearer server-only-access-token', 'server token should authorize initialization');
  assert(initHeaders.get('x-upload-content-length') === '3', 'declared media size should be sent');
  assert(uploadRequest?.url === 'https://www.googleapis.com/upload/youtube/session/opaque', 'media should be sent only to trusted Google upload host');
  assert(uploadRequest?.init?.method === 'PUT', 'media should use PUT for resumable upload');
  assert(uploadRequest?.init?.body instanceof ReadableStream, 'media stream should be forwarded without buffering');
  const uploadHeaders = new Headers(uploadRequest?.init?.headers);
  assert(uploadHeaders.get('content-type') === 'video/mp4', 'media content type should be preserved');

  let rejectedUntrustedSession = false;
  try {
    await uploadYoutubeVideo({
      accessToken: 'server-only-access-token',
      media: stream(),
      contentType: 'video/mp4',
      byteSize: 3,
      title: 'Reel',
      description: '',
      fetcher: async (_input, init) => init?.method === 'POST'
        ? new Response(null, { status: 200, headers: { location: 'https://attacker.example/upload' } })
        : Response.json({ id: 'should-not-upload' }),
    });
  } catch {
    rejectedUntrustedSession = true;
  }
  assert(rejectedUntrustedSession, 'untrusted resumable upload URL must be rejected');

  let rejectedInvalidVideoId = false;
  try {
    await uploadYoutubeVideo({
      accessToken: 'server-only-access-token',
      media: stream(),
      contentType: 'video/mp4',
      byteSize: 3,
      title: 'Reel',
      description: '',
      fetcher: async (_input, init) => init?.method === 'POST'
        ? new Response(null, { status: 200, headers: { location: 'https://www.googleapis.com/upload/youtube/session/opaque' } })
        : Response.json({ id: '../invalid' }),
    });
  } catch {
    rejectedInvalidVideoId = true;
  }
  assert(rejectedInvalidVideoId, 'invalid provider video IDs must be rejected');

  return {
    resumableUploadUsesServerToken: true,
    publicPrivacyIsDefault: true,
    mediaStreamIsForwarded: true,
    untrustedUploadSessionRejected: true,
    invalidVideoIdRejected: true,
  };
}
