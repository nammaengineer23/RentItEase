export type YoutubeVideoUploadFetcher = (
  input: RequestInfo | URL,
  init?: RequestInit,
) => Promise<Response>;

export type YoutubeVideoUploadResult = { videoId: string };

const isValidVideoId = (value: unknown): value is string =>
  typeof value === 'string' && value.length >= 1 && value.length <= 128 &&
  /^[A-Za-z0-9_-]+$/.test(value);

/**
 * Uploads a generated reel using YouTube's resumable upload protocol.
 * The access token and media stream are server-side inputs only. Never log
 * request headers, upload URLs, provider response bodies, or token values.
 */
export async function uploadYoutubeVideo(input: {
  accessToken: string;
  media: ReadableStream<Uint8Array>;
  contentType: string;
  byteSize: number;
  title: string;
  description: string;
  privacyStatus?: 'public' | 'unlisted' | 'private';
  fetcher?: YoutubeVideoUploadFetcher;
}): Promise<YoutubeVideoUploadResult> {
  if (!input.accessToken || input.accessToken.length > 8192 ||
      /[\r\n]/.test(input.accessToken)) {
    throw new Error('A valid server-side YouTube access token is required.');
  }
  if (!(input.media instanceof ReadableStream)) {
    throw new Error('A readable video stream is required.');
  }
  if (!/^video\/[A-Za-z0-9.+-]+$/.test(input.contentType) ||
      !Number.isSafeInteger(input.byteSize) || input.byteSize <= 0) {
    throw new Error('A valid video content type and size are required.');
  }
  const title = input.title.trim();
  const description = input.description.trim();
  if (!title || title.length > 100 || description.length > 5000) {
    throw new Error('Video title or description is invalid.');
  }
  const privacyStatus = input.privacyStatus ?? 'public';
  if (!['public', 'unlisted', 'private'].includes(privacyStatus)) {
    throw new Error('A valid YouTube privacy status is required.');
  }

  const fetcher = input.fetcher ?? fetch;
  const initUrl = new URL('https://www.googleapis.com/upload/youtube/v3/videos');
  initUrl.searchParams.set('uploadType', 'resumable');
  initUrl.searchParams.set('part', 'snippet,status');

  let initResponse: Response;
  try {
    initResponse = await fetcher(initUrl, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + input.accessToken,
        Accept: 'application/json',
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': input.contentType,
        'X-Upload-Content-Length': String(input.byteSize),
      },
      body: JSON.stringify({
        snippet: { title, description },
        status: { privacyStatus, selfDeclaredMadeForKids: false },
      }),
    });
  } catch {
    throw new Error('YouTube upload could not be initialized.');
  }
  if (!initResponse.ok) {
    throw new Error(initResponse.status === 401 || initResponse.status === 403
      ? 'YouTube authorization was rejected.'
      : 'YouTube upload initialization failed.');
  }

  const location = initResponse.headers.get('location');
  if (!location) throw new Error('YouTube did not return an upload session.');
  let uploadUrl: URL;
  try {
    uploadUrl = new URL(location);
  } catch {
    throw new Error('YouTube returned an invalid upload session.');
  }
  if (uploadUrl.protocol !== 'https:' ||
      !['youtube.googleapis.com', 'www.googleapis.com'].includes(uploadUrl.hostname)) {
    throw new Error('YouTube returned an untrusted upload session.');
  }

  let uploadResponse: Response;
  try {
    uploadResponse = await fetcher(uploadUrl, {
      method: 'PUT',
      headers: {
        Authorization: 'Bearer ' + input.accessToken,
        'Content-Type': input.contentType,
        'Content-Length': String(input.byteSize),
      },
      body: input.media,
    });
  } catch {
    throw new Error('YouTube video upload did not complete.');
  }
  if (!uploadResponse.ok) {
    throw new Error(uploadResponse.status === 401 || uploadResponse.status === 403
      ? 'YouTube authorization was rejected.'
      : 'YouTube video upload failed.');
  }

  let payload: unknown;
  try {
    payload = await uploadResponse.json();
  } catch {
    throw new Error('YouTube returned an invalid upload response.');
  }
  const videoId = payload && typeof payload === 'object'
    ? (payload as Record<string, unknown>).id
    : undefined;
  if (!isValidVideoId(videoId)) {
    throw new Error('YouTube did not confirm a valid uploaded video ID.');
  }
  return { videoId };
}
