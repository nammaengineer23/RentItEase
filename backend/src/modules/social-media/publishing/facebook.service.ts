import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { SocialAccountService } from '../accounts/social-account.service';
import { SocialProviderAmbiguousError } from './social-provider.errors';

@Injectable()
export class FacebookService {
  private readonly graphVersion = process.env.META_GRAPH_VERSION || 'v23.0';
  constructor(private readonly accounts: SocialAccountService) {}

  async publish(params: { videoUrl: string; caption: string }): Promise<{ externalId: string; url?: string }> {
    const configuredToken = process.env.FACEBOOK_PAGE_ACCESS_TOKEN;
    const configuredId = process.env.FACEBOOK_PAGE_ID;
    const credentials = await this.accounts.getCredentials('FACEBOOK', { accessToken: configuredToken, accountId: configuredId });
    const accessToken = credentials.accessToken;
    const pageId = credentials.accountId;
    if (!accessToken || !pageId) throw new ServiceUnavailableException('Facebook publishing is not configured.');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);
    try {
      const response = await fetch('https://graph.facebook.com/' + this.graphVersion + '/' + pageId + '/videos', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ file_url: params.videoUrl, description: params.caption, access_token: accessToken }), signal: controller.signal });
      const result = await response.json().catch(() => ({})) as { id?: string };
      if (response.ok && result.id) return { externalId: result.id };
      if (response.status >= 500) throw new SocialProviderAmbiguousError('Facebook accepted or may have accepted the upload but returned a server error.');
      if (response.status === 429) throw new Error('Facebook rate limit rejected the upload; retry may be attempted later.');
      if (response.ok && !result.id) throw new SocialProviderAmbiguousError('Facebook returned success without a publication ID.');
      throw new Error('Facebook provider rejected the request.');
    } catch (error) {
      if (error instanceof SocialProviderAmbiguousError) throw error;
      if (error instanceof Error && error.message.startsWith('Facebook provider rejected')) throw error;
      if (error instanceof Error && error.message.startsWith('Facebook rate limit')) throw error;
      throw new SocialProviderAmbiguousError('Facebook request outcome is unknown; reconcile before retrying.');
    } finally {
      clearTimeout(timer);
    }
  }
  }
}
