import type { YoutubeVideoStatus } from './youtube-publication-confirmation';

export type YoutubeStatusFetcher = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

type YoutubeVideosListResponse = {
  items?: unknown[];
};

/**
 * Fetches authoritative publication state from YouTube Data API v3.
 * The caller supplies a server-held OAuth access token; this module never
 * accepts provider status fields from an application/client request.
 */
export async function fetchYoutubeVideoStatus(input: {
  videoId: string;
  accessToken: string;
  fetcher?: YoutubeStatusFetcher;
}): Promise<YoutubeVideoStatus> {
  if (!input.videoId || input.videoId.length > 128 || /[^A-Za-z0-9_-]/.test(input.videoId)) {
    throw new Error('A valid YouTube video ID is required.');
  }
  if (!input.accessToken || input.accessToken.length > 8192 || /[\r\n]/.test(input.accessToken)) {
    throw new Error('A valid server-side YouTube access token is required.');
  }

  const url = new URL('https://www.googleapis.com/youtube/v3/videos');
  url.searchParams.set('part', 'status,processingDetails');
  url.searchParams.set('id', input.videoId);

  const fetcher = input.fetcher ?? fetch;
  const response = await fetcher(url, {
    method: 'GET',
    headers: {
      Authorization: 'Bearer ' + input.accessToken,
      Accept: 'application/json',
    },
  });
  if (!response.ok) {
    // Do not include provider response bodies or credentials in thrown errors.
    throw new Error(response.status === 401 || response.status === 403
      ? 'YouTube authorization was rejected.'
      : response.status === 404
        ? 'YouTube status endpoint was not found.'
        : 'YouTube status request failed.');
  }

  let payload: YoutubeVideosListResponse;
  try {
    payload = await response.json() as YoutubeVideosListResponse;
  } catch {
    throw new Error('YouTube returned an invalid status response.');
  }
  if (!Array.isArray(payload.items) || payload.items.length !== 1) {
    throw new Error('YouTube did not return exactly one matching video.');
  }
  const item = payload.items[0] as Record<string, unknown>;
  if (item.id !== input.videoId || !item.status || typeof item.status !== 'object') {
    throw new Error('YouTube returned an incomplete or mismatched video status.');
  }
  const status = item.status as Record<string, unknown>;
  const processingDetails = item.processingDetails;
  const processing = processingDetails && typeof processingDetails === 'object'
    ? (processingDetails as Record<string, unknown>).processingStatus
    : undefined;

  return {
    id: input.videoId,
    status: {
      uploadStatus: typeof status.uploadStatus === 'string' ? status.uploadStatus : undefined,
      privacyStatus: typeof status.privacyStatus === 'string' ? status.privacyStatus : undefined,
      failureReason: typeof status.failureReason === 'string' ? status.failureReason : undefined,
      rejectionReason: typeof status.rejectionReason === 'string' ? status.rejectionReason : undefined,
    },
    processingDetails: {
      processingStatus: typeof processing === 'string' ? processing : undefined,
    },
  };
}
