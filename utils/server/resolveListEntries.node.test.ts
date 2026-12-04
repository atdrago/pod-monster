import { createHash } from 'node:crypto';
import { inspect } from 'node:util';

import { captureMessage } from '@sentry/nextjs';

import type { ListEntryAnswer, ListEntryPair } from 'types/ListEntry';
import { decodeFeedUrlSegment, encodeBase64Url } from 'utils/base64Url';

import type * as ResolverModule from './resolveListEntries';

const {
  cachedFunctionArguments,
  cachedValues,
  thrownCacheErrors,
  unstableCacheMock,
} = vi.hoisted(() => {
  const hoistedCachedValues = new Map<string, string>();
  const hoistedCachedFunctionArguments = new Array<Array<unknown>>();
  const hoistedThrownCacheErrors = new Array<unknown>();

  // The double keeps a JSON copy of each value by the joined key parts, as the
  // data cache of Next.js does. It keeps no throw.
  const hoistedUnstableCacheMock = vi.fn(
    (
      callback: (...args: Array<unknown>) => Promise<unknown>,
      keyParts: Array<string>,
      _options: { revalidate: number },
    ) =>
      async (...args: Array<unknown>) => {
        hoistedCachedFunctionArguments.push(args);

        const key = keyParts.join(',');
        const cachedValue = hoistedCachedValues.get(key);

        if (cachedValue !== undefined) {
          return JSON.parse(cachedValue);
        }

        try {
          const value = await callback(...args);

          hoistedCachedValues.set(key, JSON.stringify(value));

          return value;
        } catch (error) {
          hoistedThrownCacheErrors.push(error);

          throw error;
        }
      },
  );

  return {
    cachedFunctionArguments: hoistedCachedFunctionArguments,
    cachedValues: hoistedCachedValues,
    thrownCacheErrors: hoistedThrownCacheErrors,
    unstableCacheMock: hoistedUnstableCacheMock,
  };
});

const { captureMessageMock } = vi.hoisted(() => ({
  captureMessageMock: vi.fn(),
}));

// Each test loads a new copy of the resolver, so the mocks return hoisted
// functions that stay the same across the copies.
vi.mock('next/cache', () => ({ unstable_cache: unstableCacheMock }));
vi.mock('@sentry/nextjs', () => ({
  captureException: vi.fn(),
  captureMessage: captureMessageMock,
}));

const ALBUM_FEED_GUID = '917393e3-1b1e-5cef-ace4-edaa54e1f810';
const SHOW_FEED_GUID = '9b024349-ccf0-5f69-a609-6b82873eab3c';
const OTHER_FEED_GUID = 'c3b51d93-52b8-5a1c-a9b4-03c3b5e2f6b0';
const UNKNOWN_FEED_GUID = 'd4c62ea4-63c9-5b2d-b0c5-14d4c6f3a7c1';
const UNKNOWN_ITEM_GUID = 'unknown-song';
const START_TIME = new Date('2026-12-03T12:00:00.000Z');

interface FeedRow {
  author: string;
  categories: Record<string, string>;
  dead: number;
  description: string;
  explicit: boolean;
  id: number;
  image: string;
  link: string;
  medium: string;
  podcastGuid: string;
  title: string;
  type: number;
  url: string;
}

function createFeedRow(
  overrides: Pick<FeedRow, 'id' | 'podcastGuid'> & Partial<FeedRow>,
): FeedRow {
  return {
    author: `Author of feed ${overrides.id}`,
    categories: { '9': 'Music' },
    dead: 0,
    description: `Description of feed ${overrides.id}`,
    explicit: false,
    image: `https://example.com/feed-${overrides.id}.jpg`,
    link: `https://example.com/feed-${overrides.id}`,
    medium: 'podcast',
    title: `Title of feed ${overrides.id}`,
    type: 0,
    url: `https://example.com/feed-${overrides.id}.xml`,
    ...overrides,
  };
}

const ALBUM_ROW = createFeedRow({
  author: 'Album Artist',
  id: 1001,
  medium: 'music',
  podcastGuid: ALBUM_FEED_GUID,
  title: 'Album Title',
});
const SHOW_ROW = createFeedRow({ id: 1002, podcastGuid: SHOW_FEED_GUID });
const OTHER_ROW = createFeedRow({ id: 1003, podcastGuid: OTHER_FEED_GUID });
const LIVE_ROWS = [ALBUM_ROW, SHOW_ROW, OTHER_ROW];

function createEpisodeJson(itemGuid: string, feedId: number) {
  return {
    chaptersUrl: null,
    datePublished: 1_696_420_740,
    description: `Description of ${itemGuid}`,
    duration: 245,
    enclosureLength: 1,
    enclosureType: 'audio/mpeg',
    enclosureUrl: `https://example.com/media/${itemGuid}.mp3`,
    episode: null,
    episodeType: 'full',
    explicit: 0,
    feedId,
    feedImage: `https://example.com/feed-${feedId}-from-episode.jpg`,
    feedTitle: `Title of feed ${feedId}`,
    guid: itemGuid,
    id: 5_000_000 + feedId,
    image: `https://example.com/media/${itemGuid}.jpg`,
    persons: [{ id: 1, name: 'A Person', role: 'host' }],
    season: 0,
    title: `Song ${itemGuid}`,
    transcripts: null,
  };
}

type BatchAnswer = (feedGuids: Array<string>) => Promise<Response>;
type EpisodeAnswer = (itemGuid: string, feedId: number) => Promise<Response>;

// The two bodies of `podcasts/batch/byguid` that U1 measured.
function answerFromRows(rows: Array<FeedRow>): BatchAnswer {
  return async (feedGuids) => {
    const foundRows = rows.filter(({ podcastGuid }) =>
      feedGuids.includes(podcastGuid.toLowerCase()),
    );

    return Response.json(
      foundRows.length === 0
        ? {
            description: "The guid list given doesn't match any feeds.",
            found: 0,
            status: 'false',
          }
        : {
            allFound: foundRows.length === feedGuids.length,
            description: 'Found matching feeds.',
            feeds: foundRows,
            found: foundRows.length,
            status: 'true',
          },
    );
  };
}

// The bodies of `episodes/byguid` that U1 measured. The index does not know
// `UNKNOWN_ITEM_GUID`, and its "not found" episode is an empty array.
const answerFromEpisodes: EpisodeAnswer = async (itemGuid, feedId) =>
  Response.json(
    itemGuid === UNKNOWN_ITEM_GUID
      ? { description: 'Episode not found.', episode: [], status: 'true' }
      : {
          description: 'Found matching item.',
          episode: createEpisodeJson(itemGuid, feedId),
          status: 'true',
        },
  );

function stubPodcastIndex({
  answerBatch = answerFromRows(LIVE_ROWS),
  answerEpisode = answerFromEpisodes,
}: { answerBatch?: BatchAnswer; answerEpisode?: EpisodeAnswer } = {}) {
  return vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async (input, init) => {
      const requestUrl = new URL(String(input));

      if (requestUrl.origin !== 'https://api.podcastindex.org') {
        throw new Error('The test has no answer for this origin.');
      }

      const endpoint = requestUrl.pathname.replace('/api/1.0/', '');

      if (endpoint === 'podcasts/batch/byguid') {
        return answerBatch(JSON.parse(String(init?.body)));
      }

      if (endpoint === 'episodes/byguid') {
        return answerEpisode(
          requestUrl.searchParams.get('guid') ?? '',
          Number(requestUrl.searchParams.get('feedid')),
        );
      }

      throw new Error(`The test has no answer for ${endpoint}.`);
    });
}

type FetchSpy = ReturnType<typeof stubPodcastIndex>;

function getRequestUrls(fetchSpy: FetchSpy, endpoint: string) {
  return fetchSpy.mock.calls
    .map(([input]) => new URL(String(input)))
    .filter(({ pathname }) => pathname === `/api/1.0/${endpoint}`);
}

function getBatchBodies(fetchSpy: FetchSpy) {
  return fetchSpy.mock.calls
    .filter(([input]) => String(input).endsWith('/podcasts/batch/byguid'))
    .map(([, init]) => JSON.parse(String(init?.body)));
}

function getEpisodeItemGuids(fetchSpy: FetchSpy) {
  return getRequestUrls(fetchSpy, 'episodes/byguid').map(({ searchParams }) =>
    searchParams.get('guid'),
  );
}

function getStates(answers: Array<ListEntryAnswer>) {
  return answers.map(({ state }) => state);
}

function delay(milliseconds: number) {
  return new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });
}

function createEpisodePairs(feedGuid: string, count: number, prefix: string) {
  return Array.from({ length: count }, (_, index) => ({
    feedGuid,
    itemGuid: `${prefix}-${index + 1}`,
  }));
}

function getEventNames() {
  return vi.mocked(captureMessage).mock.calls.map(([eventName]) => eventName);
}

const PRIVATE_VALUES = [
  ALBUM_FEED_GUID,
  SHOW_FEED_GUID,
  OTHER_FEED_GUID,
  UNKNOWN_FEED_GUID,
  UNKNOWN_ITEM_GUID,
  'song-',
  'example.com',
  'EXAMPLE.com',
  'Album Title',
  'Album Artist',
  'Title of feed',
];

describe('resolveListEntries', () => {
  let resolveListEntries: typeof ResolverModule.resolveListEntries;

  async function resolveWithTimers(pairs: Array<ListEntryPair>) {
    const answersPromise = resolveListEntries(pairs);

    await vi.runAllTimersAsync();

    return answersPromise;
  }

  beforeEach(async () => {
    vi.stubEnv('NEXT_PUBLIC_PODCAST_INDEX_API_KEY', 'test-api-key');
    vi.stubEnv('NEXT_PUBLIC_PODCAST_INDEX_API_SECRET', 'test-api-secret');
    // The slots, the pace, and the pause are module state, so each test
    // loads a new copy of the module.
    vi.resetModules();
    ({ resolveListEntries } = await import('./resolveListEntries'));
    vi.useFakeTimers({ now: START_TIME });
  });

  afterEach(() => {
    const loggedText = JSON.stringify(vi.mocked(captureMessage).mock.calls);

    for (const value of PRIVATE_VALUES) {
      expect(loggedText).not.toContain(value);
    }

    cachedValues.clear();
    cachedFunctionArguments.length = 0;
    thrownCacheErrors.length = 0;
    unstableCacheMock.mockReset();
    vi.mocked(captureMessage).mockClear();
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  describe('states', () => {
    it('should give episode, unavailable, episode, show, and episode for five pairs where the index does not know the second feed (AE1)', async () => {
      const fetchSpy = stubPodcastIndex();

      const answers = await resolveWithTimers([
        { feedGuid: ALBUM_FEED_GUID, itemGuid: 'song-1' },
        { feedGuid: UNKNOWN_FEED_GUID, itemGuid: 'song-2' },
        { feedGuid: SHOW_FEED_GUID, itemGuid: 'song-3' },
        { feedGuid: OTHER_FEED_GUID },
        { feedGuid: ALBUM_FEED_GUID, itemGuid: 'song-5' },
      ]);

      expect(getStates(answers)).toEqual([
        'episode',
        'unavailable',
        'episode',
        'show',
        'episode',
      ]);
      expect(getEpisodeItemGuids(fetchSpy)).toEqual([
        'song-1',
        'song-3',
        'song-5',
      ]);
      expect(captureMessage).not.toHaveBeenCalled();
    });

    it('should give the fields of the episode that a row and the start of play read', async () => {
      stubPodcastIndex();

      const [answer] = await resolveWithTimers([
        { feedGuid: ALBUM_FEED_GUID, itemGuid: 'song-1' },
      ]);

      expect(answer).toEqual({
        episode: {
          datePublished: 1_696_420_740,
          duration: 245,
          enclosureType: 'audio/mpeg',
          enclosureUrl: 'https://example.com/media/song-1.mp3',
          episodeType: 'full',
          explicit: false,
          feedAuthor: 'Album Artist',
          feedImage: 'https://example.com/feed-1001-from-episode.jpg',
          feedMediumKind: 'music',
          feedTitle: 'Album Title',
          feedUrl: 'https://example.com/feed-1001.xml',
          identity: 'song-1',
          image: 'https://example.com/media/song-1.jpg',
          title: 'Song song-1',
        },
        state: 'episode',
      });
    });

    it('should give the feed URL, the title, the image, the author, and the medium kind of the feed row for a show entry', async () => {
      stubPodcastIndex();

      const [answer] = await resolveWithTimers([{ feedGuid: ALBUM_FEED_GUID }]);

      expect(answer).toEqual({
        show: {
          author: 'Album Artist',
          image: 'https://example.com/feed-1001.jpg',
          mediumKind: 'music',
          title: 'Album Title',
          url: 'https://example.com/feed-1001.xml',
        },
        state: 'show',
      });
    });

    it('should give unavailable for a dead feed, and send no episode request', async () => {
      const fetchSpy = stubPodcastIndex({
        answerBatch: answerFromRows([{ ...ALBUM_ROW, dead: 1 }]),
      });

      const answers = await resolveWithTimers([
        { feedGuid: ALBUM_FEED_GUID, itemGuid: 'song-1' },
        { feedGuid: ALBUM_FEED_GUID },
      ]);

      expect(getStates(answers)).toEqual(['unavailable', 'unavailable']);
      expect(getEpisodeItemGuids(fetchSpy)).toEqual([]);
    });

    it('should give unavailable for two live feeds with one guid, and send no episode request', async () => {
      const fetchSpy = stubPodcastIndex({
        answerBatch: answerFromRows([
          ALBUM_ROW,
          { ...ALBUM_ROW, id: 2001, url: 'https://example.com/copy.xml' },
        ]),
      });

      const answers = await resolveWithTimers([
        { feedGuid: ALBUM_FEED_GUID, itemGuid: 'song-1' },
        { feedGuid: ALBUM_FEED_GUID },
      ]);

      expect(getStates(answers)).toEqual(['unavailable', 'unavailable']);
      expect(getEpisodeItemGuids(fetchSpy)).toEqual([]);
    });

    it('should use the live row of a feed guid with one dead row and one live row', async () => {
      const fetchSpy = stubPodcastIndex({
        answerBatch: answerFromRows([
          {
            ...ALBUM_ROW,
            dead: 1,
            id: 2001,
            url: 'https://example.com/old.xml',
          },
          ALBUM_ROW,
        ]),
      });

      const answers = await resolveWithTimers([
        { feedGuid: ALBUM_FEED_GUID, itemGuid: 'song-1' },
        { feedGuid: ALBUM_FEED_GUID },
      ]);

      expect(answers).toMatchObject([
        {
          episode: { feedUrl: 'https://example.com/feed-1001.xml' },
          state: 'episode',
        },
        { show: { url: 'https://example.com/feed-1001.xml' }, state: 'show' },
      ]);
      expect(
        getRequestUrls(fetchSpy, 'episodes/byguid').map(({ searchParams }) =>
          searchParams.get('feedid'),
        ),
      ).toEqual(['1001']);
    });

    it('should use a row whose guid is in upper case', async () => {
      stubPodcastIndex({
        answerBatch: answerFromRows([
          { ...ALBUM_ROW, podcastGuid: ALBUM_FEED_GUID.toUpperCase() },
        ]),
      });

      const answers = await resolveWithTimers([{ feedGuid: ALBUM_FEED_GUID }]);

      expect(getStates(answers)).toEqual(['show']);
    });

    it('should give unavailable for a live row whose URL is not an http or https URL', async () => {
      const fetchSpy = stubPodcastIndex({
        answerBatch: answerFromRows([
          { ...ALBUM_ROW, url: 'ftp://example.com/feed.xml' },
          { ...SHOW_ROW, url: 'not a url' },
        ]),
      });

      const answers = await resolveWithTimers([
        { feedGuid: ALBUM_FEED_GUID, itemGuid: 'song-1' },
        { feedGuid: SHOW_FEED_GUID },
      ]);

      expect(getStates(answers)).toEqual(['unavailable', 'unavailable']);
      expect(getEpisodeItemGuids(fetchSpy)).toEqual([]);
    });

    it('should give unavailable for an empty pair, and add no guid to an index call', async () => {
      const fetchSpy = stubPodcastIndex();

      const answers = await resolveWithTimers([
        {},
        { itemGuid: 'song-2' },
        { feedGuid: SHOW_FEED_GUID },
      ]);

      expect(getStates(answers)).toEqual([
        'unavailable',
        'unavailable',
        'show',
      ]);
      expect(getBatchBodies(fetchSpy)).toEqual([[SHOW_FEED_GUID]]);
      expect(getEpisodeItemGuids(fetchSpy)).toEqual([]);
    });

    it('should send no request when each pair is empty', async () => {
      const fetchSpy = stubPodcastIndex();

      const answers = await resolveWithTimers([{}, { itemGuid: 'song-2' }]);

      expect(getStates(answers)).toEqual(['unavailable', 'unavailable']);
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('should give the feed URL of the show page address for a row URL with an upper-case host', async () => {
      stubPodcastIndex({
        answerBatch: answerFromRows([
          { ...ALBUM_ROW, url: 'HTTPS://EXAMPLE.com:443/Album.xml#part' },
        ]),
      });

      const answers = await resolveWithTimers([
        { feedGuid: ALBUM_FEED_GUID, itemGuid: 'song-1' },
        { feedGuid: ALBUM_FEED_GUID },
      ]);
      const feedUrls = answers.map((answer) =>
        answer.state === 'episode'
          ? answer.episode.feedUrl
          : answer.state === 'show'
            ? answer.show.url
            : undefined,
      );

      expect(feedUrls).toEqual([
        'https://example.com/Album.xml',
        'https://example.com/Album.xml',
      ]);
      expect(
        decodeFeedUrlSegment(encodeBase64Url('https://example.com/Album.xml')),
      ).toBe('https://example.com/Album.xml');
    });

    it('should give unavailable and no event when the index knows none of the feed guids', async () => {
      const fetchSpy = stubPodcastIndex({ answerBatch: answerFromRows([]) });

      const answers = await resolveWithTimers([
        { feedGuid: UNKNOWN_FEED_GUID, itemGuid: 'song-1' },
        { feedGuid: OTHER_FEED_GUID },
      ]);

      expect(getStates(answers)).toEqual(['unavailable', 'unavailable']);
      expect(getEpisodeItemGuids(fetchSpy)).toEqual([]);
      expect(captureMessage).not.toHaveBeenCalled();
    });

    it('should give unavailable and no event for an item that the index does not know, and ask the index again at the next call', async () => {
      const fetchSpy = stubPodcastIndex();
      const pairs = [
        { feedGuid: ALBUM_FEED_GUID, itemGuid: UNKNOWN_ITEM_GUID },
      ];

      const firstAnswers = await resolveWithTimers(pairs);
      const secondAnswers = await resolveWithTimers(pairs);

      expect(getStates(firstAnswers)).toEqual(['unavailable']);
      expect(getStates(secondAnswers)).toEqual(['unavailable']);
      expect(getEpisodeItemGuids(fetchSpy)).toEqual([
        UNKNOWN_ITEM_GUID,
        UNKNOWN_ITEM_GUID,
      ]);
      expect(captureMessage).not.toHaveBeenCalled();
    });

    it('should give unavailable and no event for an episode of another feed than the live row', async () => {
      stubPodcastIndex({
        answerEpisode: async (itemGuid) =>
          Response.json({
            episode: createEpisodeJson(itemGuid, 9999),
            status: 'true',
          }),
      });

      const answers = await resolveWithTimers([
        { feedGuid: ALBUM_FEED_GUID, itemGuid: 'song-1' },
      ]);

      expect(getStates(answers)).toEqual(['unavailable']);
      expect(captureMessage).not.toHaveBeenCalled();
    });

    it('should give unavailable for an episode whose identity is not the item guid', async () => {
      stubPodcastIndex({
        answerEpisode: async (_itemGuid, feedId) =>
          Response.json({
            episode: createEpisodeJson('song-other', feedId),
            status: 'true',
          }),
      });

      const answers = await resolveWithTimers([
        { feedGuid: ALBUM_FEED_GUID, itemGuid: 'song-1' },
      ]);

      expect(getStates(answers)).toEqual(['unavailable']);
    });

    it('should give episode for an episode with no playable file', async () => {
      stubPodcastIndex({
        answerEpisode: async (itemGuid, feedId) =>
          Response.json({
            episode: {
              ...createEpisodeJson(itemGuid, feedId),
              enclosureUrl: '',
            },
            status: 'true',
          }),
      });

      const [answer] = await resolveWithTimers([
        { feedGuid: ALBUM_FEED_GUID, itemGuid: 'song-1' },
      ]);

      expect(answer).toMatchObject({
        episode: { enclosureUrl: undefined, identity: 'song-1' },
        state: 'episode',
      });
    });

    it('should send one episode request and give two answers for one pair two times', async () => {
      const fetchSpy = stubPodcastIndex();

      const answers = await resolveWithTimers([
        { feedGuid: ALBUM_FEED_GUID, itemGuid: 'song-1' },
        { feedGuid: SHOW_FEED_GUID },
        { feedGuid: ALBUM_FEED_GUID, itemGuid: 'song-1' },
      ]);

      expect(getStates(answers)).toEqual(['episode', 'show', 'episode']);
      expect(answers[2]).toEqual(answers[0]);
      expect(getEpisodeItemGuids(fetchSpy)).toEqual(['song-1']);
    });

    it('should send only guids in the feed call, and only the item guid and the feed id of the live row in the episode request (AE4)', async () => {
      const fetchSpy = stubPodcastIndex();

      await resolveWithTimers([
        { feedGuid: ALBUM_FEED_GUID, itemGuid: 'song-1' },
        { feedGuid: SHOW_FEED_GUID },
        { feedGuid: ALBUM_FEED_GUID, itemGuid: 'song-2' },
        { feedGuid: ALBUM_FEED_GUID },
      ]);

      const episodeRequestUrls = getRequestUrls(fetchSpy, 'episodes/byguid');

      expect(getBatchBodies(fetchSpy)).toEqual([
        [ALBUM_FEED_GUID, SHOW_FEED_GUID],
      ]);
      expect(
        episodeRequestUrls.map(({ searchParams }) =>
          Array.from(searchParams.entries()).sort(),
        ),
      ).toEqual([
        [
          ['feedid', '1001'],
          ['guid', 'song-1'],
        ],
        [
          ['feedid', '1001'],
          ['guid', 'song-2'],
        ],
      ]);
    });
  });

  describe('failures', () => {
    it('should give retry for each entry and log one event that names the endpoint when the feed call answers 500', async () => {
      const fetchSpy = stubPodcastIndex({
        answerBatch: async () => new Response('error', { status: 500 }),
      });

      const answers = await resolveWithTimers([
        { feedGuid: ALBUM_FEED_GUID, itemGuid: 'song-1' },
        { feedGuid: SHOW_FEED_GUID },
      ]);

      expect(getStates(answers)).toEqual(['retry', 'retry']);
      expect(getEpisodeItemGuids(fetchSpy)).toEqual([]);
      expect(captureMessage).toHaveBeenCalledTimes(1);
      expect(captureMessage).toHaveBeenCalledWith(
        'podcast_index_unavailable',
        expect.objectContaining({
          extra: expect.objectContaining({
            endpoint: 'podcasts/batch/byguid',
            status: 500,
          }),
        }),
      );
    });

    it('should give retry for each entry and log one event when the feed answer has another shape', async () => {
      stubPodcastIndex({
        answerBatch: async () => Response.json({ status: 'true' }),
      });

      const answers = await resolveWithTimers([
        { feedGuid: ALBUM_FEED_GUID, itemGuid: 'song-1' },
        { feedGuid: SHOW_FEED_GUID },
      ]);

      expect(getStates(answers)).toEqual(['retry', 'retry']);
      expect(captureMessage).toHaveBeenCalledTimes(1);
      expect(captureMessage).toHaveBeenCalledWith(
        'podcast_index_unavailable',
        expect.objectContaining({
          extra: expect.objectContaining({
            endpoint: 'podcasts/batch/byguid',
            reason: 'invalid_shape',
          }),
        }),
      );
    });

    it('should give retry for an episode call that times out, and keep the answer of each other entry', async () => {
      stubPodcastIndex({
        answerEpisode: async (itemGuid, feedId) => {
          if (itemGuid === 'song-2') {
            throw new DOMException('The operation timed out.', 'TimeoutError');
          }

          return answerFromEpisodes(itemGuid, feedId);
        },
      });

      const answers = await resolveWithTimers([
        { feedGuid: ALBUM_FEED_GUID, itemGuid: 'song-1' },
        { feedGuid: ALBUM_FEED_GUID, itemGuid: 'song-2' },
        { feedGuid: SHOW_FEED_GUID },
        { feedGuid: ALBUM_FEED_GUID, itemGuid: 'song-4' },
      ]);

      expect(getStates(answers)).toEqual([
        'episode',
        'retry',
        'show',
        'episode',
      ]);
      expect(captureMessage).toHaveBeenCalledTimes(1);
      expect(captureMessage).toHaveBeenCalledWith(
        'podcast_index_unavailable',
        expect.objectContaining({
          extra: expect.objectContaining({
            endpoint: 'episodes/byguid',
            reason: 'timeout',
          }),
        }),
      );
    });

    it('should log one event for each endpoint in one call when many episode calls fail', async () => {
      stubPodcastIndex({
        answerEpisode: async () => new Response('error', { status: 503 }),
      });

      const answers = await resolveWithTimers(
        createEpisodePairs(ALBUM_FEED_GUID, 3, 'song'),
      );

      expect(getStates(answers)).toEqual(['retry', 'retry', 'retry']);
      expect(getEventNames()).toEqual(['podcast_index_unavailable']);
    });

    it('should not keep a failed episode call in the cache, and ask the index again at the next call', async () => {
      let shouldFail = true;
      const fetchSpy = stubPodcastIndex({
        answerEpisode: async (itemGuid, feedId) =>
          shouldFail
            ? new Response('error', { status: 500 })
            : answerFromEpisodes(itemGuid, feedId),
      });
      const pairs = [{ feedGuid: ALBUM_FEED_GUID, itemGuid: 'song-1' }];

      const firstAnswers = await resolveWithTimers(pairs);

      shouldFail = false;

      const secondAnswers = await resolveWithTimers(pairs);

      expect(getStates(firstAnswers)).toEqual(['retry']);
      expect(getStates(secondAnswers)).toEqual(['episode']);
      expect(getEpisodeItemGuids(fetchSpy)).toEqual(['song-1', 'song-1']);
    });
  });

  describe('cache', () => {
    it('should send no episode request at the next call for an episode that the index knows', async () => {
      const fetchSpy = stubPodcastIndex();
      const pairs = [{ feedGuid: ALBUM_FEED_GUID, itemGuid: 'song-1' }];

      const firstAnswers = await resolveWithTimers(pairs);
      const secondAnswers = await resolveWithTimers(pairs);

      expect(secondAnswers).toEqual(firstAnswers);
      expect(getStates(secondAnswers)).toEqual(['episode']);
      expect(getEpisodeItemGuids(fetchSpy)).toEqual(['song-1']);
      expect(getBatchBodies(fetchSpy)).toHaveLength(2);
    });

    it('should give the cache key parts of the SHA-256 of the guids and the UTC date, a day of revalidate time, and no argument', async () => {
      stubPodcastIndex();

      await resolveWithTimers([
        { feedGuid: ALBUM_FEED_GUID, itemGuid: 'song-1' },
      ]);

      const [[cachedFunction, keyParts, options]] =
        unstableCacheMock.mock.calls;
      const expectedPairHash = createHash('sha256')
        .update(JSON.stringify([ALBUM_FEED_GUID, 'song-1']))
        .digest('hex');

      expect(keyParts).toEqual([expectedPairHash, '2026-12-03']);
      expect(keyParts.join()).not.toContain(ALBUM_FEED_GUID);
      expect(keyParts.join()).not.toContain('song-1');
      expect(options).toEqual({ revalidate: 86_400 });
      expect(cachedFunction).toHaveLength(0);
      expect(cachedFunctionArguments).toEqual([[]]);
    });

    it('should send a new episode request for a pair that the cache holds from the UTC day before', async () => {
      const fetchSpy = stubPodcastIndex();
      const pairs = [{ feedGuid: ALBUM_FEED_GUID, itemGuid: 'song-1' }];

      vi.setSystemTime(new Date('2026-12-03T23:59:00.000Z'));
      await resolveWithTimers(pairs);
      vi.setSystemTime(new Date('2026-12-04T00:01:00.000Z'));
      await resolveWithTimers(pairs);

      expect(getEpisodeItemGuids(fetchSpy)).toEqual(['song-1', 'song-1']);
      expect(
        unstableCacheMock.mock.calls.map(([, keyParts]) => keyParts[1]),
      ).toEqual(['2026-12-03', '2026-12-04']);
    });

    it('should throw an error with no guid and no URL from the cached function for a miss and for a failure', async () => {
      stubPodcastIndex({
        answerEpisode: async (itemGuid, feedId) =>
          itemGuid === 'https://example.com/items/song-2'
            ? new Response('error', { status: 500 })
            : answerFromEpisodes(itemGuid, feedId),
      });

      await resolveWithTimers([
        { feedGuid: ALBUM_FEED_GUID, itemGuid: UNKNOWN_ITEM_GUID },
        {
          feedGuid: ALBUM_FEED_GUID,
          itemGuid: 'https://example.com/items/song-2',
        },
      ]);

      expect(thrownCacheErrors).toHaveLength(2);

      for (const thrownError of thrownCacheErrors) {
        const inspected = inspect(thrownError, {
          depth: Infinity,
          showHidden: true,
        });

        expect(thrownError).toBeInstanceOf(Error);
        expect(inspected).not.toContain(ALBUM_FEED_GUID);
        expect(inspected).not.toContain(UNKNOWN_ITEM_GUID);
        expect(inspected).not.toContain('example.com');
        expect(inspected).not.toContain('1001');
      }
    });

    it('should give retry and log one event with the error name when the cache throws', async () => {
      stubPodcastIndex();
      unstableCacheMock.mockImplementation(() => async () => {
        throw new TypeError(`The cache failed for ${ALBUM_FEED_GUID}`);
      });

      const answers = await resolveWithTimers(
        createEpisodePairs(ALBUM_FEED_GUID, 2, 'song'),
      );

      expect(getStates(answers)).toEqual(['retry', 'retry']);
      expect(captureMessage).toHaveBeenCalledTimes(1);
      expect(captureMessage).toHaveBeenCalledWith('list_entry_lookup_failed', {
        extra: { errorName: 'TypeError' },
        level: 'error',
      });
    });
  });

  describe('limits', () => {
    it('should give retry and not unavailable for each entry with no answer at 8 seconds (AE2)', async () => {
      stubPodcastIndex({
        answerEpisode: async (itemGuid, feedId) => {
          if (itemGuid !== 'song-1') {
            await delay(30_000);
          }

          return answerFromEpisodes(itemGuid, feedId);
        },
      });

      const answersPromise = resolveListEntries([
        { feedGuid: ALBUM_FEED_GUID, itemGuid: 'song-1' },
        { feedGuid: ALBUM_FEED_GUID, itemGuid: 'song-2' },
        { feedGuid: SHOW_FEED_GUID },
        { feedGuid: ALBUM_FEED_GUID, itemGuid: 'song-4' },
      ]);

      await vi.advanceTimersByTimeAsync(7_999);

      let didAnswer = false;

      answersPromise.then(
        () => {
          didAnswer = true;
        },
        () => {},
      );
      await vi.advanceTimersByTimeAsync(0);

      expect(didAnswer).toBe(false);

      await vi.advanceTimersByTimeAsync(1);

      const answers = await answersPromise;

      expect(getStates(answers)).toEqual(['episode', 'retry', 'show', 'retry']);
      expect(getEventNames()).toEqual(['list_entry_lookup_timed_out']);

      await vi.runAllTimersAsync();

      expect(getStates(answers)).toEqual(['episode', 'retry', 'show', 'retry']);
    });

    it('should give retry for each entry when the feed call has no answer at 8 seconds', async () => {
      stubPodcastIndex({
        answerBatch: async (feedGuids) => {
          await delay(30_000);

          return answerFromRows(LIVE_ROWS)(feedGuids);
        },
      });

      const answers = await resolveWithTimers([
        { feedGuid: ALBUM_FEED_GUID, itemGuid: 'song-1' },
        { feedGuid: SHOW_FEED_GUID },
        {},
      ]);

      expect(getStates(answers)).toEqual(['retry', 'retry', 'unavailable']);
    });

    it('should hold at most 8 episode calls in flight for 25 entries', async () => {
      let inFlightCount = 0;
      let maxInFlightCount = 0;

      stubPodcastIndex({
        answerEpisode: async (itemGuid, feedId) => {
          inFlightCount += 1;
          maxInFlightCount = Math.max(maxInFlightCount, inFlightCount);
          await delay(3_000);
          inFlightCount -= 1;

          return answerFromEpisodes(itemGuid, feedId);
        },
      });

      await resolveWithTimers(createEpisodePairs(ALBUM_FEED_GUID, 25, 'song'));

      expect(maxInFlightCount).toBe(8);
    });

    it('should hold at most 16 episode calls in flight for three calls at one time', async () => {
      let inFlightCount = 0;
      let maxInFlightCount = 0;

      stubPodcastIndex({
        answerEpisode: async (itemGuid, feedId) => {
          inFlightCount += 1;
          maxInFlightCount = Math.max(maxInFlightCount, inFlightCount);
          await delay(6_000);
          inFlightCount -= 1;

          return answerFromEpisodes(itemGuid, feedId);
        },
      });

      const answersPromises = ['a', 'b', 'c'].map((prefix) =>
        resolveListEntries(createEpisodePairs(ALBUM_FEED_GUID, 25, prefix)),
      );

      await vi.runAllTimersAsync();
      await Promise.all(answersPromises);

      expect(maxInFlightCount).toBe(16);
    });

    it('should send at most 5 calls in each second for 25 entries', async () => {
      const callTimes = new Array<number>();
      const fetchSpy = stubPodcastIndex({
        answerBatch: async (feedGuids) => {
          callTimes.push(Date.now());

          return answerFromRows(LIVE_ROWS)(feedGuids);
        },
        answerEpisode: async (itemGuid, feedId) => {
          callTimes.push(Date.now());

          return answerFromEpisodes(itemGuid, feedId);
        },
      });

      const answers = await resolveWithTimers(
        createEpisodePairs(ALBUM_FEED_GUID, 25, 'song'),
      );

      expect(getStates(answers)).toEqual(new Array(25).fill('episode'));
      expect(fetchSpy).toHaveBeenCalledTimes(26);

      for (let i = 0; i + 5 < callTimes.length; i += 1) {
        expect(callTimes[i + 5] - callTimes[i]).toBeGreaterThanOrEqual(1_000);
      }
    });

    it('should send the feed call of the next call at once after two calls reach the time limit', async () => {
      const batchCallTimes = new Array<number>();

      stubPodcastIndex({
        answerBatch: async (feedGuids) => {
          batchCallTimes.push(Date.now());

          return answerFromRows(LIVE_ROWS)(feedGuids);
        },
      });

      // Two calls of 26 index calls each need more than 8 seconds at 5 calls
      // each second.
      const earlierAnswersPromises = ['a', 'b'].map((prefix) =>
        resolveListEntries(createEpisodePairs(ALBUM_FEED_GUID, 25, prefix)),
      );

      await vi.advanceTimersByTimeAsync(8_000);

      const earlierAnswers = await Promise.all(earlierAnswersPromises);

      expect(getStates(earlierAnswers.flat())).toContain('retry');
      expect(getEventNames()).toEqual([
        'list_entry_lookup_timed_out',
        'list_entry_lookup_timed_out',
      ]);

      const laterStartTime = Date.now();
      const laterAnswers = await resolveWithTimers(
        createEpisodePairs(ALBUM_FEED_GUID, 1, 'c'),
      );

      expect(getStates(laterAnswers)).toEqual(['episode']);
      expect(batchCallTimes.at(-1)).toBe(laterStartTime);
    });

    it.each([
      { pauseSeconds: 60, retryAfter: undefined },
      { pauseSeconds: 120, retryAfter: '120' },
      { pauseSeconds: 3_600, retryAfter: '7200' },
    ])(
      'should send no call for $pauseSeconds seconds after a 429 answer with the retry-after header $retryAfter, and give retry with no request in that time',
      async ({ pauseSeconds, retryAfter }) => {
        let shouldBlock = true;
        const fetchSpy = stubPodcastIndex({
          answerBatch: async (feedGuids) =>
            shouldBlock
              ? new Response('<html>blocked</html>', {
                  headers:
                    retryAfter === undefined
                      ? {}
                      : { 'retry-after': retryAfter },
                  status: 429,
                })
              : answerFromRows(LIVE_ROWS)(feedGuids),
        });
        const pairs = [
          { feedGuid: ALBUM_FEED_GUID, itemGuid: 'song-1' },
          { feedGuid: SHOW_FEED_GUID },
          {},
        ];

        const blockedAnswers = await resolveWithTimers(pairs);

        shouldBlock = false;
        fetchSpy.mockClear();

        const pausedAnswers = await resolveWithTimers(pairs);

        vi.setSystemTime(START_TIME.getTime() + pauseSeconds * 1_000 - 1_000);

        const stillPausedAnswers = await resolveWithTimers(pairs);

        expect(fetchSpy).not.toHaveBeenCalled();

        vi.setSystemTime(START_TIME.getTime() + pauseSeconds * 1_000);

        const resumedAnswers = await resolveWithTimers(pairs);

        expect(getStates(blockedAnswers)).toEqual([
          'retry',
          'retry',
          'unavailable',
        ]);
        expect(getStates(pausedAnswers)).toEqual([
          'retry',
          'retry',
          'unavailable',
        ]);
        expect(getStates(stillPausedAnswers)).toEqual([
          'retry',
          'retry',
          'unavailable',
        ]);
        expect(getStates(resumedAnswers)).toEqual([
          'episode',
          'show',
          'unavailable',
        ]);
        expect(fetchSpy).toHaveBeenCalledTimes(2);
        expect(captureMessage).toHaveBeenCalledTimes(1);
        expect(captureMessage).toHaveBeenCalledWith(
          'podcast_index_unavailable',
          expect.objectContaining({
            extra: expect.objectContaining({
              endpoint: 'podcasts/batch/byguid',
              status: 429,
            }),
          }),
        );
      },
    );

    it('should send no more episode calls in one call after an episode call answers 429', async () => {
      const fetchSpy = stubPodcastIndex({
        answerEpisode: async () =>
          new Response('<html>blocked</html>', { status: 429 }),
      });

      const answers = await resolveWithTimers(
        createEpisodePairs(ALBUM_FEED_GUID, 3, 'song'),
      );

      expect(getStates(answers)).toEqual(['retry', 'retry', 'retry']);
      expect(getEpisodeItemGuids(fetchSpy)).toEqual(['song-1']);
      expect(getEventNames()).toEqual(['podcast_index_unavailable']);
    });
  });

  describe('switches', () => {
    it('should give retry for each pair, send no request, and log nothing with the off switch', async () => {
      vi.stubEnv('DISABLE_LIST_ENTRY_LOOKUP', 'true');

      const fetchSpy = stubPodcastIndex();

      const answers = await resolveWithTimers([
        { feedGuid: ALBUM_FEED_GUID, itemGuid: 'song-1' },
        { feedGuid: SHOW_FEED_GUID },
        {},
      ]);

      expect(getStates(answers)).toEqual(['retry', 'retry', 'retry']);
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(captureMessage).not.toHaveBeenCalled();
    });

    it('should give retry for each pair, send no request, and log one podcast_index_auth_failed event with no credentials', async () => {
      vi.stubEnv('NEXT_PUBLIC_PODCAST_INDEX_API_SECRET', '');

      const fetchSpy = stubPodcastIndex();

      const answers = await resolveWithTimers([
        { feedGuid: ALBUM_FEED_GUID, itemGuid: 'song-1' },
        { feedGuid: SHOW_FEED_GUID },
        {},
      ]);

      expect(getStates(answers)).toEqual(['retry', 'retry', 'retry']);
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(getEventNames()).toEqual(['podcast_index_auth_failed']);
    });
  });
});
