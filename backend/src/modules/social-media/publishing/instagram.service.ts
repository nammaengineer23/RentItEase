import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { SocialAccountService } from '../accounts/social-account.service';
import { SocialProviderAmbiguousError } from './social-provider.errors';

@Injectable()
export class InstagramService {
  private readonly graphVersion = process.env.META_GRAPH_VERSION || 'v23.0';
  constructor(private readonly accounts: SocialAccountService) {}

  private async request(url: string, body: URLSearchParams) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);
    try {
      const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body, signal: controller.signal });
      const payload = await response.json().catch(() => ({})) as { id?: string };
      if (response.ok) return payload;
      if (response.status >= 500) throw new SocialProviderAmbiguousError('Instagram request may have been processed despite the server error.');
      if (response.status === 429) throw new Error('Instagram rate limit rejected the request; retry may be attempted later.');
      throw new Error('Instagram provider rejected the request.');
    } catch (error) {
      if (error instanceof SocialProviderAmbiguousError) throw error;
      if (error instanceof Error && (error.message.startsWith('Instagram provider rejected') || error.message.startsWith('Instagram rate limit'))) throw error;
      throw new SocialProviderAmbiguousError('Instagram request outcome is unknown; reconcile before retrying.');
    } finally {
      clearTimeout(timer);
    }
  }

  async publish(params: { videoUrl: string; caption: string }): Promise<{ externalId: string; url?: string }> {
    const configuredToken = process.env.INSTAGRAM_ACCESS_TOKEN;
    const configuredId = process.env.INSTAGRAM_USER_ID;
    const credentials = await this.accounts.getCredentials('INSTAGRAM', { accessToken: configuredToken, accountId: configuredId });
    const accessToken = credentials.accessToken;
    const instagramUserId = credentials.accountId;
    if (!accessToken || !instagramUserId) throw new ServiceUnavailableException('Instagram publishing is not configured.');
    const base = 'https://graph.facebook.com/' + this.graphVersion;
    const creation = await this.request(base + '/' + instagramUserId + '/media', new URLSearchParams({ media_type: 'REELS', video_url: params.videoUrl, caption: params.caption, access_token: accessToken }));
    if (!creation.id) throw new SocialProviderAmbiguousError('Instagram container creation returned no ID; reconcile before retrying.');
    const published = await this.request(base + '/' + instagramUserId + '/media_publish', new URLSearchParams({ creation_id: creation.id, access_token: accessToken }));
    if (!published.id) throw new SocialProviderAmbiguousError('Instagram publish returned no ID; reconcile before retrying.');
    return { externalId: published.id };
  }
  async findRecentPublications(params: { after: Date; before: Date }) {
    const credentials = await this.accounts.getCredentials('INSTAGRAM', {
      accessToken: process.env.INSTAGRAM_ACCESS_TOKEN,
      accountId: process.env.INSTAGRAM_USER_ID,
    });
    if (!credentials.accessToken || !credentials.accountId) {
      throw new ServiceUnavailableException('Instagram publishing is not configured.');
    }
    const url = new URL('https://graph.facebook.com/' + this.graphVersion + '/' + credentials.accountId + '/media');
    url.searchParams.set('fields', 'id,caption,media_type,media_product_type,permalink,timestamp');
    url.searchParams.set('limit', '100');
    url.searchParams.set('access_token', credentials.accessToken);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);
    try {
      const results: Array<{ id?: string; caption?: string; media_type?: string; media_product_type?: string; permalink?: string; timestamp?: string }> = [];
      let nextUrl: URL | undefined = url;
      const maxPages = 5;
      for (let page = 0; page < maxPages && nextUrl; page += 1) {
        // Do not send the account token to a URL outside this Graph API media edge.
        if (nextUrl.protocol !== 'https:' || nextUrl.hostname !== 'graph.facebook.com' ||
          nextUrl.pathname !== url.pathname || nextUrl.username || nextUrl.password) {
          throw new ServiceUnavailableException('Instagram reconciliation returned an invalid pagination URL.');
        }
        const response = await fetch(nextUrl, { signal: controller.signal, redirect: 'error' });
        const payload = await response.json().catch(() => ({})) as {
          data?: Array<{ id?: string; caption?: string; media_type?: string; media_product_type?: string; permalink?: string; timestamp?: string }>;
          paging?: { next?: string };
        };
        if (!response.ok) throw new ServiceUnavailableException('Instagram reconciliation lookup failed.');
        results.push(...(payload.data || []));
        nextUrl = payload.paging?.next ? new URL(payload.paging.next) : undefined;
      }
      if (nextUrl) {
        throw new ServiceUnavailableException('Instagram reconciliation exceeded the safe pagination limit; results are incomplete.');
      }
      return results.filter((item) => {
        if (!item.id || !item.timestamp) return false;
        const createdAt = new Date(item.timestamp);
        return Number.isFinite(createdAt.getTime()) && createdAt >= params.after && createdAt <= params.before &&
          (item.media_type === 'VIDEO' || item.media_product_type === 'REELS');
      }).map((item) => ({ externalId: item.id!, text: item.caption || '', createdAt: item.timestamp!, url: item.permalink }));
    } catch (error) {
      if (error instanceof ServiceUnavailableException) throw error;
      throw new ServiceUnavailableException('Instagram reconciliation lookup is unavailable.');
    } finally {
      clearTimeout(timer);
    }
  }

}
