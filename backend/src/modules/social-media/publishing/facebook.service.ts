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
  async findRecentPublications(params: { after: Date; before: Date }) {
    const credentials = await this.accounts.getCredentials('FACEBOOK', {
      accessToken: process.env.FACEBOOK_PAGE_ACCESS_TOKEN,
      accountId: process.env.FACEBOOK_PAGE_ID,
    });
    if (!credentials.accessToken || !credentials.accountId) {
      throw new ServiceUnavailableException('Facebook publishing is not configured.');
    }
    const url = new URL('https://graph.facebook.com/' + this.graphVersion + '/' + credentials.accountId + '/videos');
    url.searchParams.set('fields', 'id,description,created_time,permalink_url');
    url.searchParams.set('since', String(Math.floor(params.after.getTime() / 1000)));
    url.searchParams.set('until', String(Math.floor(params.before.getTime() / 1000)));
    url.searchParams.set('limit', '100');
    url.searchParams.set('access_token', credentials.accessToken);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);
    try {
      const results: Array<{ id?: string; description?: string; created_time?: string; permalink_url?: string }> = [];
      let nextUrl: URL | undefined = url;
      const maxPages = 5;
      for (let page = 0; page < maxPages && nextUrl; page += 1) {
        // Only follow Graph API cursors for this exact Page videos edge.
        if (nextUrl.protocol !== 'https:' || nextUrl.hostname !== 'graph.facebook.com' ||
          nextUrl.pathname !== url.pathname || nextUrl.username || nextUrl.password) {
          throw new ServiceUnavailableException('Facebook reconciliation returned an invalid pagination URL.');
        }
        const response = await fetch(nextUrl, { signal: controller.signal, redirect: 'error' });
        const payload = await response.json().catch(() => ({})) as {
          data?: Array<{ id?: string; description?: string; created_time?: string; permalink_url?: string }>;
          paging?: { next?: string };
        };
        if (!response.ok) throw new ServiceUnavailableException('Facebook reconciliation lookup failed.');
        results.push(...(payload.data || []));
        nextUrl = payload.paging?.next ? new URL(payload.paging.next) : undefined;
      }
      if (nextUrl) {
        throw new ServiceUnavailableException('Facebook reconciliation exceeded the safe pagination limit; results are incomplete.');
      }
      return results.filter((item) => {
        if (!item.id || !item.created_time) return false;
        const createdAt = new Date(item.created_time);
        return Number.isFinite(createdAt.getTime()) && createdAt >= params.after && createdAt <= params.before;
      }).map((item) => ({ externalId: item.id!, text: item.description || '', createdAt: item.created_time!, url: item.permalink_url }));
    } catch (error) {
      if (error instanceof ServiceUnavailableException) throw error;
      throw new ServiceUnavailableException('Facebook reconciliation lookup is unavailable.');
    } finally {
      clearTimeout(timer);
    }
  }

}
