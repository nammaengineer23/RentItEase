import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { createReadStream } from 'node:fs';
import { google } from 'googleapis';
import { SocialAccountService } from '../accounts/social-account.service';
import { SocialProviderAmbiguousError } from './social-provider.errors';

@Injectable()
export class YouTubeService {
  constructor(private readonly accounts: SocialAccountService) {}

  async publish(params: { filePath: string; title: string; description: string }): Promise<{ externalId: string; url?: string }> {
    const clientId = process.env.YOUTUBE_CLIENT_ID;
    const clientSecret = process.env.YOUTUBE_CLIENT_SECRET;
    const fallbackRefreshToken = process.env.YOUTUBE_REFRESH_TOKEN;
    if (!clientId || !clientSecret) throw new ServiceUnavailableException('YouTube publishing is not configured.');
    const credentials = await this.accounts.getCredentials('YOUTUBE', { refreshToken: fallbackRefreshToken });
    const refreshToken = credentials.refreshToken;
    if (!refreshToken) throw new ServiceUnavailableException('YouTube account connection is missing or expired.');
    const oauth2Client = new google.auth.OAuth2(clientId, clientSecret, process.env.YOUTUBE_REDIRECT_URI);
    oauth2Client.setCredentials({ refresh_token: refreshToken });
    const youtube = google.youtube({ version: 'v3', auth: oauth2Client });
    try {
      const response = await youtube.videos.insert({ part: ['snippet', 'status'], requestBody: { snippet: { title: params.title.slice(0, 100), description: params.description.slice(0, 5000), categoryId: '22' }, status: { privacyStatus: process.env.YOUTUBE_DEFAULT_PRIVACY || 'private' } }, media: { body: createReadStream(params.filePath) } });
      const id = response.data.id;
      if (!id) throw new SocialProviderAmbiguousError('YouTube upload returned no video ID; reconcile before retrying.');
      return { externalId: id, url: 'https://www.youtube.com/watch?v=' + id };
    } catch (error) {
      if (error instanceof SocialProviderAmbiguousError) throw error;
      const status = (error as { response?: { status?: number } })?.response?.status;
      if (!status || status >= 500) throw new SocialProviderAmbiguousError('YouTube upload outcome is unknown; reconcile before retrying.');
      throw new Error(status === 429 ? 'YouTube rate limit rejected the upload; retry may be attempted later.' : 'YouTube provider rejected the upload.');
    }
  }
  async findRecentPublications(params: { after: Date; before: Date }) {
    const clientId = process.env.YOUTUBE_CLIENT_ID;
    const clientSecret = process.env.YOUTUBE_CLIENT_SECRET;
    const credentials = await this.accounts.getCredentials('YOUTUBE', { refreshToken: process.env.YOUTUBE_REFRESH_TOKEN });
    if (!clientId || !clientSecret || !credentials.refreshToken) {
      throw new ServiceUnavailableException('YouTube publishing is not configured.');
    }
    try {
      const oauth2Client = new google.auth.OAuth2(clientId, clientSecret, process.env.YOUTUBE_REDIRECT_URI);
      oauth2Client.setCredentials({ refresh_token: credentials.refreshToken });
      const youtube = google.youtube({ version: 'v3', auth: oauth2Client });
      const channel = await youtube.channels.list({ part: ['contentDetails'], mine: true });
      const uploadsPlaylistId = channel.data.items?.[0]?.contentDetails?.relatedPlaylists?.uploads;
      if (!uploadsPlaylistId) throw new ServiceUnavailableException('YouTube uploads playlist is unavailable.');
      const recentItems: Array<{ snippet?: { publishedAt?: string | null }; contentDetails?: { videoId?: string | null } }> = [];
      let pageToken: string | undefined;
      const maxPages = 5;
      for (let page = 0; page < maxPages; page += 1) {
        const playlist = await youtube.playlistItems.list({
          part: ['snippet', 'contentDetails'],
          playlistId: uploadsPlaylistId,
          maxResults: 50,
          ...(pageToken ? { pageToken } : {}),
        });
        const items = playlist.data.items || [];
        recentItems.push(...items);
        const hasOlderThanWindow = items.some((item) => {
          const publishedAt = item.snippet?.publishedAt;
          return publishedAt && Number.isFinite(new Date(publishedAt).getTime()) &&
            new Date(publishedAt) < params.after;
        });
        pageToken = playlist.data.nextPageToken || undefined;
        if (hasOlderThanWindow) {
          // The uploads playlist is newest-first; an older item closes the requested window.
          // Do not report the lookup as incomplete just because older pages exist.
          pageToken = undefined;
          break;
        }
        if (!pageToken) break;
      }
      if (pageToken) {
        throw new ServiceUnavailableException('YouTube reconciliation exceeded the safe pagination limit; results are incomplete.');
      }
      const recent = recentItems.filter((item) => {
        const publishedAt = item.snippet?.publishedAt;
        if (!publishedAt || !item.contentDetails?.videoId) return false;
        const date = new Date(publishedAt);
        return Number.isFinite(date.getTime()) && date >= params.after && date <= params.before;
      });
      const ids = [...new Set(recent.map((item) => item.contentDetails!.videoId!).filter(Boolean))];
      if (!ids.length) return [];
      const videos = await youtube.videos.list({ part: ['snippet', 'status'], id: ids });
      return (videos.data.items || []).filter((item) => item.id && item.snippet?.publishedAt)
        .map((item) => ({
          externalId: item.id!,
          text: [item.snippet?.title, item.snippet?.description].filter(Boolean).join('\n'),
          createdAt: item.snippet!.publishedAt!,
          url: 'https://www.youtube.com/watch?v=' + item.id,
          privacyStatus: item.status?.privacyStatus,
        }));
    } catch (error) {
      if (error instanceof ServiceUnavailableException) throw error;
      throw new ServiceUnavailableException('YouTube reconciliation lookup is unavailable.');
    }
  }

}
