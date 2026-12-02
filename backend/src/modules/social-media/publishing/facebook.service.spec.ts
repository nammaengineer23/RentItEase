import { FacebookService } from './facebook.service';
import { SocialProviderAmbiguousError } from './social-provider.errors';

describe('FacebookService publishing outcome classification', () => {
  const accounts: any = { getCredentials: jest.fn() };
  const service = new FacebookService(accounts);
  const originalFetch = global.fetch;

  beforeEach(() => {
    jest.clearAllMocks();
    accounts.getCredentials.mockResolvedValue({ accessToken: 'token', accountId: 'page-1' });
    global.fetch = jest.fn() as jest.Mock;
  });

  afterAll(() => { global.fetch = originalFetch; });

  const response = (status: number, body: unknown, ok = status >= 200 && status < 300) => ({
    ok, status, json: jest.fn().mockResolvedValue(body),
  });

  it('returns the provider ID after a successful response', async () => {
    (global.fetch as jest.Mock).mockResolvedValue(response(200, { id: 'fb-1' }));
    await expect(service.publish({ videoUrl: 'https://video.example/reel.mp4', caption: 'caption' }))
      .resolves.toEqual({ externalId: 'fb-1' });
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it.each([500, 502, 503])('classifies HTTP %i as ambiguous', async (status) => {
    (global.fetch as jest.Mock).mockResolvedValue(response(status, {}));
    await expect(service.publish({ videoUrl: 'https://video.example/reel.mp4', caption: 'caption' }))
      .rejects.toBeInstanceOf(SocialProviderAmbiguousError);
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it('classifies HTTP 429 as a retryable rejection, not an ambiguous outcome', async () => {
    (global.fetch as jest.Mock).mockResolvedValue(response(429, {}, false));
    await expect(service.publish({ videoUrl: 'https://video.example/reel.mp4', caption: 'caption' }))
      .rejects.toThrow('rate limit rejected');
  });

  it.each([400, 401, 403, 404])('classifies definitive HTTP %i as provider rejection', async (status) => {
    (global.fetch as jest.Mock).mockResolvedValue(response(status, {}, false));
    await expect(service.publish({ videoUrl: 'https://video.example/reel.mp4', caption: 'caption' }))
      .rejects.toThrow('provider rejected');
  });

  it('classifies success without an ID as ambiguous', async () => {
    (global.fetch as jest.Mock).mockResolvedValue(response(200, {}));
    await expect(service.publish({ videoUrl: 'https://video.example/reel.mp4', caption: 'caption' }))
      .rejects.toBeInstanceOf(SocialProviderAmbiguousError);
  });

  it('classifies transport failures as ambiguous and never retries in-process', async () => {
    (global.fetch as jest.Mock).mockRejectedValue(new Error('socket hang up'));
    await expect(service.publish({ videoUrl: 'https://video.example/reel.mp4', caption: 'caption' }))
      .rejects.toBeInstanceOf(SocialProviderAmbiguousError);
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });
  it('lists recent Page videos as read-only reconciliation candidates', async () => {
    (global.fetch as jest.Mock).mockResolvedValue(response(200, {
      data: [{ id: 'fb-1', description: 'caption', created_time: '2026-12-02T10:00:00+0000', permalink_url: 'https://facebook.example/fb-1' }],
    }));
    const result = await service.findRecentPublications({
      after: new Date('2026-12-02T09:00:00Z'),
      before: new Date('2026-12-02T11:00:00Z'),
    });
    expect(result).toEqual([expect.objectContaining({ externalId: 'fb-1', text: 'caption' })]);
    expect((global.fetch as jest.Mock).mock.calls[0][1]).toBeDefined();
  });

  it('follows bounded Graph API pagination for reconciliation candidates', async () => {
    (global.fetch as jest.Mock)
      .mockResolvedValueOnce(response(200, {
        data: [{ id: 'fb-page-1', description: 'first', created_time: '2026-12-02T10:00:00+0000' }],
        paging: { next: 'https://graph.facebook.com/v23.0/page-1/videos?after=cursor-1&access_token=token' },
      }))
      .mockResolvedValueOnce(response(200, {
        data: [{ id: 'fb-page-2', description: 'second', created_time: '2026-12-02T10:01:00+0000' }],
      }));
    const result = await service.findRecentPublications({
      after: new Date('2026-12-02T09:00:00Z'),
      before: new Date('2026-12-02T11:00:00Z'),
    });
    expect(result.map((item) => item.externalId)).toEqual(['fb-page-1', 'fb-page-2']);
    expect(global.fetch).toHaveBeenCalledTimes(2);
    expect((global.fetch as jest.Mock).mock.calls.every((call) => call[1]?.redirect === 'error')).toBe(true);
  });

  it('rejects pagination URLs outside the Facebook Graph videos edge', async () => {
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
