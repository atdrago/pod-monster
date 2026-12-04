import { QueryClient, skipToken } from '@tanstack/react-query';

import type { PlayOrderSource } from 'types/PlayOrderSource';

import {
  fetchPlayOrderSource,
  playOrderSourceQueryOptions,
} from './fetchPlayOrderSource';

const BASE_URL = 'https://pod.monster';
const FEED_URL = 'https://example.com/album.xml?season=1&format=rss';
const ALBUM_SOURCE: PlayOrderSource = {
  kind: 'album',
  tracks: [
    {
      enclosureUrl: 'https://example.com/song-1.mp3',
      episodeNumber: 1,
      feedMediumKind: 'music',
      feedTitle: 'Album',
      feedUrl: FEED_URL,
      identity: 'song-1',
      title: 'Song 1',
    },
  ],
};

const fetchMock = vi.fn(
  async (_input: RequestInfo | URL, _init?: RequestInit): Promise<Response> =>
    new Response(JSON.stringify(ALBUM_SOURCE), { status: 200 }),
);

describe('fetchPlayOrderSource', () => {
  beforeEach(() => {
    // In the browser project, `vi.stubEnv` sets only `import.meta.env`. The
    // fetcher reads `process.env`, so the test replaces the `process` global.
    vi.stubGlobal('process', {
      ...process,
      env: { ...process.env, NEXT_PUBLIC_BASE_URL: BASE_URL },
    });
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockClear();
  });

  it('should send a GET request with the feed URL in the url parameter and return the source', async () => {
    await expect(fetchPlayOrderSource(FEED_URL)).resolves.toEqual(ALBUM_SOURCE);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [input, init] = fetchMock.mock.calls[0] ?? [];
    const requestUrl = new URL(String(input));

    expect(requestUrl.origin + requestUrl.pathname).toBe(
      `${BASE_URL}/api/podcasts/feed`,
    );
    expect(requestUrl.searchParams.get('url')).toBe(FEED_URL);
    expect(init?.method).toBe('GET');
  });

  it('should return the none source of a feed with no Play order', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ kind: 'none' }), { status: 200 }),
    );

    await expect(fetchPlayOrderSource(FEED_URL)).resolves.toEqual({
      kind: 'none',
    });
  });

  it('should reject an error answer of the route', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: { code: 'timeout' } }), {
        status: 504,
      }),
    );

    await expect(fetchPlayOrderSource(FEED_URL)).rejects.toThrow(
      "The podcast's server took too long to respond. Please try again later.",
    );
  });

  describe('playOrderSourceQueryOptions', () => {
    it('should key the query by the feed URL and read the source through the fetcher', async () => {
      const queryClient = new QueryClient();
      const options = playOrderSourceQueryOptions(FEED_URL);

      expect(options.queryKey).toEqual(['playOrderSource', FEED_URL]);
      await expect(queryClient.fetchQuery(options)).resolves.toEqual(
        ALBUM_SOURCE,
      );
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('should send no second request while the cache holds the source', async () => {
      const queryClient = new QueryClient();

      await queryClient.fetchQuery(playOrderSourceQueryOptions(FEED_URL));
      await queryClient.fetchQuery(playOrderSourceQueryOptions(FEED_URL));

      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('should skip the request for no feed URL', () => {
      const options = playOrderSourceQueryOptions(null);

      expect(options.queryKey).toEqual(['playOrderSource', null]);
      expect(options.queryFn).toBe(skipToken);
    });
  });
});
