const mockInsert = jest.fn();

jest.mock('googleapis', () => ({
  google: {
    auth: {
      OAuth2: jest.fn().mockImplementation(() => ({ setCredentials: jest.fn() })),
    },
    youtube: jest.fn(() => ({
      videos: { insert: mockInsert, list: jest.fn().mockResolvedValue({ data: { items: [] } }) },
      channels: { list: jest.fn().mockResolvedValue({ data: { items: [{ contentDetails: { relatedPlaylists: { uploads: 'uploads-1' } } }] } }) },
      playlistItems: { list: jest.fn().mockResolvedValue({ data: { items: [] } }) },
    })),
  },
}));

import { YouTubeService } from './youtube.service';
import { SocialProviderAmbiguousError } from './social-provider.errors';

describe('YouTubeService publishing outcome classification', () => {
  const accounts: any = { getCredentials: jest.fn() };
  const service = new YouTubeService(accounts);
  const originalEnv = {
    YOUTUBE_CLIENT_ID: process.env.YOUTUBE_CLIENT_ID,
    YOUTUBE_CLIENT_SECRET: process.env.YOUTUBE_CLIENT_SECRET,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.YOUTUBE_CLIENT_ID = 'client-id';
    process.env.YOUTUBE_CLIENT_SECRET = 'client-secret';
    accounts.getCredentials.mockResolvedValue({ refreshToken: 'refresh-token' });
  });

  afterAll(() => {
    if (originalEnv.YOUTUBE_CLIENT_ID === undefined) delete process.env.YOUTUBE_CLIENT_ID;
    else process.env.YOUTUBE_CLIENT_ID = originalEnv.YOUTUBE_CLIENT_ID;
    if (originalEnv.YOUTUBE_CLIENT_SECRET === undefined) delete process.env.YOUTUBE_CLIENT_SECRET;
    else process.env.YOUTUBE_CLIENT_SECRET = originalEnv.YOUTUBE_CLIENT_SECRET;
  });

  const params = { filePath: __filename, title: 'title', description: 'description' };

  it('returns the YouTube video ID and canonical URL on success', async () => {
    mockInsert.mockResolvedValue({ data: { id: 'yt-1' } });
    await expect(service.publish(params)).resolves.toEqual({
      externalId: 'yt-1',
      url: 'https://www.youtube.com/watch?v=yt-1',
    });
    expect(mockInsert).toHaveBeenCalledTimes(1);
  });

  it('classifies a successful response without a video ID as ambiguous', async () => {
    mockInsert.mockResolvedValue({ data: {} });
    await expect(service.publish(params)).rejects.toBeInstanceOf(SocialProviderAmbiguousError);
  });

  it.each([500, 502, 503])('classifies HTTP %i as ambiguous', async (status) => {
    mockInsert.mockRejectedValue({ response: { status } });
    await expect(service.publish(params)).rejects.toBeInstanceOf(SocialProviderAmbiguousError);
    expect(mockInsert).toHaveBeenCalledTimes(1);
  });

  it('classifies transport failures as ambiguous without retrying the upload', async () => {
    mockInsert.mockRejectedValue(new Error('socket hang up'));
    await expect(service.publish(params)).rejects.toBeInstanceOf(SocialProviderAmbiguousError);
    expect(mockInsert).toHaveBeenCalledTimes(1);
  });

  it('classifies HTTP 429 as a retryable rejection, not an ambiguous outcome', async () => {
    mockInsert.mockRejectedValue({ response: { status: 429 } });
    await expect(service.publish(params)).rejects.toThrow('rate limit rejected');
  });

  it.each([400, 401, 403, 404])('classifies definitive HTTP %i as provider rejection', async (status) => {
    mockInsert.mockRejectedValue({ response: { status } });
    await expect(service.publish(params)).rejects.toThrow('provider rejected');
  });
  it('uses the authenticated channel uploads playlist for read-only reconciliation', async () => {
    const result = await service.findRecentPublications({
      after: new Date('2026-12-02T09:00:00Z'),
      before: new Date('2026-12-02T11:00:00Z'),
    });
    expect(result).toEqual([]);
  });

});
