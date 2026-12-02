import { InstagramService } from './instagram.service';
import { SocialProviderAmbiguousError } from './social-provider.errors';

describe('InstagramService publishing outcome classification', () => {
  const accounts: any = { getCredentials: jest.fn() };
  const service = new InstagramService(accounts);
  const originalFetch = global.fetch;

  beforeEach(() => {
    jest.clearAllMocks();
    accounts.getCredentials.mockResolvedValue({ accessToken: 'token', accountId: 'ig-user-1' });
    global.fetch = jest.fn() as jest.Mock;
  });

  afterAll(() => { global.fetch = originalFetch; });

  const response = (status: number, body: unknown, ok = status >= 200 && status < 300) => ({
    ok, status, json: jest.fn().mockResolvedValue(body),
  });
  const params = { videoUrl: 'https://video.example/reel.mp4', caption: 'caption' };

  it('creates a container then publishes it and returns the publication ID', async () => {
    (global.fetch as jest.Mock)
      .mockResolvedValueOnce(response(200, { id: 'container-1' }))
      .mockResolvedValueOnce(response(200, { id: 'ig-post-1' }));
    await expect(service.publish(params)).resolves.toEqual({ externalId: 'ig-post-1' });
    expect(global.fetch).toHaveBeenCalledTimes(2);
    expect((global.fetch as jest.Mock).mock.calls.every((call) => call[1]?.redirect === 'error')).toBe(true);
    expect(String((global.fetch as jest.Mock).mock.calls[1][0])).toContain('/media_publish');
  });

  it('does not call media_publish when container creation is ambiguous', async () => {
    (global.fetch as jest.Mock).mockResolvedValue(response(200, {}));
    await expect(service.publish(params)).rejects.toBeInstanceOf(SocialProviderAmbiguousError);
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it('classifies a missing ID from the final publish response as ambiguous', async () => {
    (global.fetch as jest.Mock)
      .mockResolvedValueOnce(response(200, { id: 'container-1' }))
      .mockResolvedValueOnce(response(200, {}));
    await expect(service.publish(params)).rejects.toBeInstanceOf(SocialProviderAmbiguousError);
    expect(global.fetch).toHaveBeenCalledTimes(2);
  });

  it.each([500, 502, 503])('classifies HTTP %i during container creation as ambiguous', async (status) => {
    (global.fetch as jest.Mock).mockResolvedValue(response(status, {}, false));
    await expect(service.publish(params)).rejects.toBeInstanceOf(SocialProviderAmbiguousError);
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it('classifies HTTP 5xx during final publication as ambiguous', async () => {
    (global.fetch as jest.Mock)
      .mockResolvedValueOnce(response(200, { id: 'container-1' }))
      .mockResolvedValueOnce(response(500, {}, false));
    await expect(service.publish(params)).rejects.toBeInstanceOf(SocialProviderAmbiguousError);
    expect(global.fetch).toHaveBeenCalledTimes(2);
  });

  it('classifies HTTP 429 as a retryable rejection, not an ambiguous outcome', async () => {
    (global.fetch as jest.Mock).mockResolvedValue(response(429, {}, false));
    await expect(service.publish(params)).rejects.toThrow('rate limit rejected');
  });

  it.each([400, 401, 403, 404])('classifies definitive HTTP %i as provider rejection', async (status) => {
    (global.fetch as jest.Mock).mockResolvedValue(response(status, {}, false));
    await expect(service.publish(params)).rejects.toThrow('provider rejected');
  });

  it('classifies transport failures as ambiguous without retrying the request', async () => {
    (global.fetch as jest.Mock).mockRejectedValue(new Error('socket hang up'));
    await expect(service.publish(params)).rejects.toBeInstanceOf(SocialProviderAmbiguousError);
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });
  it('returns only recent video/Reels media for read-only reconciliation', async () => {
    (global.fetch as jest.Mock).mockResolvedValue(response(200, { data: [
      { id: 'ig-1', caption: 'caption', media_type: 'VIDEO', media_product_type: 'REELS', timestamp: '2026-12-02T10:00:00+0000', permalink: 'https://instagram.example/ig-1' },
      { id: 'ig-old', caption: 'caption', media_type: 'VIDEO', timestamp: '2026-11-01T10:00:00+0000' },
      { id: 'ig-image', caption: 'caption', media_type: 'IMAGE', timestamp: '2026-12-02T10:00:00+0000' },
    ] }));
    const result = await service.findRecentPublications({
      after: new Date('2026-12-02T09:00:00Z'),
      before: new Date('2026-12-02T11:00:00Z'),
    });
    expect(result).toEqual([expect.objectContaining({ externalId: 'ig-1', text: 'caption' })]);
  });

  it('follows bounded Graph API pagination for reconciliation candidates', async () => {
    (global.fetch as jest.Mock)
      .mockResolvedValueOnce(response(200, {
        data: [{ id: 'ig-page-1', caption: 'first', media_type: 'VIDEO', timestamp: '2026-12-02T10:00:00+0000' }],
        paging: { next: 'https://graph.facebook.com/v23.0/ig-user-1/media?after=cursor-1&access_token=token' },
      }))
      .mockResolvedValueOnce(response(200, {
        data: [{ id: 'ig-page-2', caption: 'second', media_product_type: 'REELS', timestamp: '2026-12-02T10:01:00+0000' }],
      }));
    const result = await service.findRecentPublications({
      after: new Date('2026-12-02T09:00:00Z'),
      before: new Date('2026-12-02T11:00:00Z'),
    });
    expect(result.map((item) => item.externalId)).toEqual(['ig-page-1', 'ig-page-2']);
    expect(global.fetch).toHaveBeenCalledTimes(2);
  });

  it('rejects pagination URLs outside the Instagram Graph media edge', async () => {
    (global.fetch as jest.Mock).mockResolvedValue(response(200, {
      data: [],
      paging: { next: 'https://attacker.example/steal-token' },
    }));
    await expect(service.findRecentPublications({
      after: new Date('2026-12-02T09:00:00Z'),
      before: new Date('2026-12-02T11:00:00Z'),
    })).rejects.toThrow('invalid pagination URL');
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

});
