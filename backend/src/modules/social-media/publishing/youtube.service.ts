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
}
