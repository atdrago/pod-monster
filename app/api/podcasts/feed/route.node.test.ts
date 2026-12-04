import { captureMessage } from '@sentry/nextjs';
import { NextRequest } from 'next/server';

import type { FeedList } from 'types/ListEntry';
import type { PodcastEpisode, PodcastFeed } from 'types/PodcastFeed';
import { encodeBase64Url } from 'utils/base64Url';
import type { MediumKind } from 'utils/mediumKind';
import { FeedUnavailableError } from 'utils/server/FeedUnavailableError';
import { computeListRevision } from 'utils/server/listEntries';
import { loadShow } from 'utils/server/loadFeed';
import { safeFetchFeed } from 'utils/server/safeFetchFeed';

import { GET } from './route';

vi.mock('@sentry/nextjs', () => ({
  captureException: vi.fn(),
  captureMessage: vi.fn(),
}));

vi.mock('utils/server/loadFeed', () => ({ loadShow: vi.fn() }));
vi.mock('utils/server/safeFetchFeed', () => ({ safeFetchFeed: vi.fn() }));

const FEED_URL = 'https://example.com/album.xml';
const PRIVATE_FEED_URL = 'https://www.patreon.com/rss/x?auth=member-secret';
const PUBLIC_CACHE_CONTROL = 'public, s-maxage=60, stale-while-revalidate=3600';
const TRACK_FIELDS = [
  'chaptersUrl',
  'datePublished',
  'enclosureType',
  'enclosureUrl',
  'episodeNumber',
  'feedAuthor',
  'feedImage',
  'feedMediumKind',
  'feedTitle',
  'feedUrl',
  'identity',
  'image',
  'seasonNumber',
  'title',
];

const LIST_FEED_URL = 'https://example.com/list.xml';
const PRIVATE_LIST_FEED_URL =
  'https://www.patreon.com/rss/list?auth=member-secret';
const FEED_GUID = '917393e3-1b1e-5cef-ace4-edaa54e1f810';
const LIST: FeedList = {
  pairs: [{ feedGuid: FEED_GUID, itemGuid: 'song-1' }, { feedGuid: FEED_GUID }],
  revision: 'revision-1',
};

const fetchMock = vi.fn(async () => {
  throw new Error('The route must send no request.');
});

function createFeedRequest(feedUrl?: string) {
  const requestUrl = new URL('https://pod.monster/api/podcasts/feed');

  if (feedUrl !== undefined) {
    requestUrl.searchParams.set('url', feedUrl);
  }

  return new NextRequest(requestUrl);
}

function createFeed(mediumKind: MediumKind, url = FEED_URL): PodcastFeed {
  return {
    author: 'Artist',
    format: 'rss',
    isMusicList: false,
    isSerial: false,
    mediumKind,
    title: 'Album',
    url,
  };
}

// Each field of the episode has a value, so a field that the route does not
// drop shows in the answer.
function createSong(trackNumber: number, feedUrl = FEED_URL): PodcastEpisode {
  return {
    chaptersUrl: `https://example.com/song-${trackNumber}.json`,
    datePublished: 1_700_000_000 + trackNumber,
    description: `The notes of song ${trackNumber}`,
    duration: 180,
    enclosureType: 'audio/mpeg',
    enclosureUrl: `https://example.com/song-${trackNumber}.mp3`,
    episodeNumber: trackNumber,
    episodeType: 'full',
    explicit: false,
    feedAuthor: 'Artist',
    feedImage: 'https://example.com/album.jpg',
    feedMediumKind: 'music',
    feedTitle: 'Album',
    feedUrl,
    identity: `song-${trackNumber}`,
    image: `https://example.com/song-${trackNumber}.jpg`,
    persons: [{ name: 'Singer', role: 'vocals' }],
    seasonNumber: 1,
    title: `Song ${trackNumber}`,
    transcripts: [
      { type: 'text/vtt', url: `https://example.com/song-${trackNumber}.vtt` },
    ],
  };
}

function answerWithShow(
  mediumKind: MediumKind,
  episodes: Array<PodcastEpisode>,
  feedUrl = FEED_URL,
) {
  vi.mocked(loadShow).mockResolvedValueOnce({
    episodes,
    feed: createFeed(mediumKind, feedUrl),
    isPrivate: feedUrl === PRIVATE_FEED_URL,
    kind: 'found',
    source: 'rss',
  });
}

function expectNoFeedUrlInEvents() {
  const events = JSON.stringify(vi.mocked(captureMessage).mock.calls);

  expect(events).not.toContain(FEED_URL);
  expect(events).not.toContain(PRIVATE_FEED_URL);
  expect(events).not.toContain(PRIVATE_LIST_FEED_URL);
  expect(events).not.toContain('member-secret');
}

describe('feed route', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.mocked(captureMessage).mockClear();
    vi.mocked(loadShow).mockReset();
    fetchMock.mockClear();
  });

  it('should answer an album with its songs in the Track order of the loader, each with only the fields of a track', async () => {
    const songs = [createSong(1), createSong(2), createSong(3)];

    answerWithShow('music', songs);

    const response = await GET(createFeedRequest(FEED_URL));
    const answer = await response.json();

    expect(response.status).toBe(200);
    expect(loadShow).toHaveBeenCalledWith(encodeBase64Url(FEED_URL));
    expect(answer.kind).toBe('album');
    expect(
      answer.tracks.map((track: PodcastEpisode) => track.identity),
    ).toEqual(['song-1', 'song-2', 'song-3']);

    for (const track of answer.tracks) {
      expect(Object.keys(track).sort()).toEqual(TRACK_FIELDS);
    }

    expect(answer.tracks[0]).toEqual({
      chaptersUrl: 'https://example.com/song-1.json',
      datePublished: 1_700_000_001,
      enclosureType: 'audio/mpeg',
      enclosureUrl: 'https://example.com/song-1.mp3',
      episodeNumber: 1,
      feedAuthor: 'Artist',
      feedImage: 'https://example.com/album.jpg',
      feedMediumKind: 'music',
      feedTitle: 'Album',
      feedUrl: FEED_URL,
      identity: 'song-1',
      image: 'https://example.com/song-1.jpg',
      seasonNumber: 1,
      title: 'Song 1',
    });
  });

  it('should leave out a field that a song does not have', async () => {
    answerWithShow('music', [
      {
        feedMediumKind: 'music',
        feedTitle: 'Album',
        feedUrl: FEED_URL,
        identity: 'song-1',
        title: 'Song 1',
      },
    ]);

    const response = await GET(createFeedRequest(FEED_URL));

    await expect(response.json()).resolves.toStrictEqual({
      kind: 'album',
      tracks: [
        {
          feedMediumKind: 'music',
          feedTitle: 'Album',
          feedUrl: FEED_URL,
          identity: 'song-1',
          title: 'Song 1',
        },
      ],
    });
  });

  it('should answer a standard show with the none kind and no episodes', async () => {
    answerWithShow('standard', [createSong(1)]);

    const response = await GET(createFeedRequest(FEED_URL));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toStrictEqual({ kind: 'none' });
  });

  it('should answer a list feed with its pairs, its revision, and its music flag', async () => {
    vi.mocked(loadShow).mockResolvedValueOnce({
      episodes: [],
      feed: { ...createFeed('list', LIST_FEED_URL), isMusicList: true },
      isPrivate: false,
      kind: 'found',
      list: LIST,
      source: 'rss',
    });

    const response = await GET(createFeedRequest(LIST_FEED_URL));

    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe(PUBLIC_CACHE_CONTROL);
    await expect(response.json()).resolves.toStrictEqual({
      entries: LIST.pairs,
      isMusicList: true,
      kind: 'list',
      revision: LIST.revision,
    });
  });

  it('should answer a list feed with a Private URL from the RSS feed, with no request to Podcast Index', async () => {
    const { loadShow: actualLoadShow } = await vi.importActual<
      typeof import('utils/server/loadFeed')
    >('utils/server/loadFeed');

    vi.stubEnv('NEXT_PUBLIC_PODCAST_INDEX_API_KEY', 'test-api-key');
    vi.stubEnv('NEXT_PUBLIC_PODCAST_INDEX_API_SECRET', 'test-api-secret');
    vi.mocked(loadShow).mockImplementationOnce(actualLoadShow);
    vi.mocked(safeFetchFeed).mockResolvedValueOnce({
      body: `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:podcast="https://podcastindex.org/namespace/1.0">
  <channel>
    <title>Private List</title>
    <podcast:medium>musicL</podcast:medium>
    <podcast:remoteItem feedGuid="${FEED_GUID}" itemGuid="song-1"/>
    <podcast:remoteItem feedGuid="${FEED_GUID}"/>
  </channel>
</rss>`,
      kind: 'ok',
    });

    const response = await GET(createFeedRequest(PRIVATE_LIST_FEED_URL));

    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    await expect(response.json()).resolves.toStrictEqual({
      entries: LIST.pairs,
      isMusicList: true,
      kind: 'list',
      revision: computeListRevision(LIST.pairs),
    });
    expect(safeFetchFeed).toHaveBeenCalledWith(PRIVATE_LIST_FEED_URL);
    expect(fetchMock).not.toHaveBeenCalled();
    expectNoFeedUrlInEvents();
  });

  it('should answer a request with no url with 400 and missing_url, with no loader call', async () => {
    const response = await GET(createFeedRequest());

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      error: { code: 'missing_url' },
    });
    expect(loadShow).not.toHaveBeenCalled();
  });

  // The loader gives `not_found` for a feed that does not exist and for a URL
  // that the feed guard refuses.
  it.each([
    ['a feed that does not exist', FEED_URL],
    ['a URL that the feed guard refuses', 'http://localhost/feed.xml'],
  ])('should answer %s with 404 and not_found', async (_, feedUrl) => {
    vi.mocked(loadShow).mockResolvedValueOnce({ kind: 'not_found' });

    const response = await GET(createFeedRequest(feedUrl));

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({
      error: { code: 'not_found' },
    });
  });

  it('should answer a feed read that times out with 504 and timeout, and log an event with no feed URL', async () => {
    vi.mocked(loadShow).mockRejectedValueOnce(
      new FeedUnavailableError('timeout'),
    );

    const response = await GET(createFeedRequest(FEED_URL));

    expect(response.status).toBe(504);
    expect(response.headers.get('cache-control')).toBeNull();
    await expect(response.json()).resolves.toEqual({
      error: { code: 'timeout' },
    });
    expect(captureMessage).toHaveBeenCalledWith('feed_route_feed_unavailable', {
      extra: { reason: 'timeout' },
      level: 'warning',
    });
    expectNoFeedUrlInEvents();
  });

  it('should answer a loader failure with 500 and load_failed, and log only the error name', async () => {
    vi.mocked(loadShow).mockRejectedValueOnce(
      new TypeError(`The read of ${PRIVATE_FEED_URL} failed.`),
    );

    const response = await GET(createFeedRequest(PRIVATE_FEED_URL));

    expect(response.status).toBe(500);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    await expect(response.json()).resolves.toEqual({
      error: { code: 'load_failed' },
    });
    expect(captureMessage).toHaveBeenCalledWith('feed_route_failed', {
      extra: { errorName: 'TypeError' },
      level: 'error',
    });
    expectNoFeedUrlInEvents();
  });

  describe('cache headers', () => {
    it('should answer a public URL with the shared cache header', async () => {
      answerWithShow('music', [createSong(1)]);

      const response = await GET(createFeedRequest(FEED_URL));

      expect(response.status).toBe(200);
      expect(response.headers.get('cache-control')).toBe(PUBLIC_CACHE_CONTROL);
    });

    // The loader applies the Private rule, and `loadFeed.node.test.ts` shows
    // that it sends no request to Podcast Index for a Private URL.
    it('should answer a Private URL with private, no-store, and send no request of its own', async () => {
      answerWithShow(
        'music',
        [createSong(1, PRIVATE_FEED_URL)],
        PRIVATE_FEED_URL,
      );

      const response = await GET(createFeedRequest(PRIVATE_FEED_URL));

      expect(response.status).toBe(200);
      expect(response.headers.get('cache-control')).toBe('private, no-store');
      expect(loadShow).toHaveBeenCalledWith(encodeBase64Url(PRIVATE_FEED_URL));
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('should send private, no-store on an error for a Private URL', async () => {
      vi.mocked(loadShow).mockResolvedValueOnce({ kind: 'not_found' });

      const response = await GET(createFeedRequest(PRIVATE_FEED_URL));

      expect(response.status).toBe(404);
      expect(response.headers.get('cache-control')).toBe('private, no-store');
      expectNoFeedUrlInEvents();
    });
  });
});
