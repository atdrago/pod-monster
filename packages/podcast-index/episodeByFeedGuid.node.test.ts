import { inspect } from 'node:util';

import { episodeByFeedGuid } from './episodeByFeedGuid';
import { NetworkError } from './utils/request';

const CONFIG = {
  apiKey: 'test-api-key',
  authTime: 1_700_000_000,
  authToken: 'test-auth-token',
  userAgent: 'pod.monster/test',
};
const FEED_GUID = '917393e3-1b1e-5cef-ace4-edaa54e1f810';
const FEED_ID = 227_573;
const ITEM_GUID = 'episode guid & more';
const URL_ITEM_GUID = 'https://example.com/episodes/1?a=b&c=d#part two';

async function catchError(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    return error;
  }

  throw new Error('The promise did not reject.');
}

describe('episodeByFeedGuid', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should call episodes/byguid with the item guid and the feed guid, and no full text', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(Response.json({ episode: {}, status: 'true' }));

    await episodeByFeedGuid(ITEM_GUID, { feedGuid: FEED_GUID }, CONFIG);

    const [input, init] = fetchSpy.mock.calls[0];
    const requestUrl = new URL(String(input));

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(requestUrl.origin).toBe('https://api.podcastindex.org');
    expect(requestUrl.pathname).toBe('/api/1.0/episodes/byguid');
    expect(requestUrl.searchParams.get('guid')).toBe(ITEM_GUID);
    expect(requestUrl.searchParams.get('podcastguid')).toBe(FEED_GUID);
    expect(requestUrl.searchParams.has('fulltext')).toBe(false);
    expect(Array.from(requestUrl.searchParams.keys()).sort()).toEqual([
      'guid',
      'podcastguid',
    ]);
    expect(new Request(String(input), init).method).toBe('GET');
    expect(init?.headers).toMatchObject({
      Authorization: 'test-auth-token',
      'User-Agent': 'pod.monster/test',
      'X-Auth-Date': '1700000000',
      'X-Auth-Key': 'test-api-key',
    });
  });

  it('should call episodes/byguid with the item guid and the feed id, and keep both out of the error', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(
        new Response(`no episode for ${URL_ITEM_GUID}`, { status: 500 }),
      );

    const caughtError = await catchError(
      episodeByFeedGuid(URL_ITEM_GUID, { feedId: FEED_ID }, CONFIG),
    );

    const [input, init] = fetchSpy.mock.calls[0];
    const requestUrl = new URL(String(input));
    const inspected = inspect(caughtError, {
      depth: Infinity,
      showHidden: true,
    });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(requestUrl.pathname).toBe('/api/1.0/episodes/byguid');
    expect(requestUrl.searchParams.get('guid')).toBe(URL_ITEM_GUID);
    expect(requestUrl.searchParams.get('feedid')).toBe('227573');
    expect(Array.from(requestUrl.searchParams.keys()).sort()).toEqual([
      'feedid',
      'guid',
    ]);
    expect(new Request(String(input), init).method).toBe('GET');
    expect(caughtError).toBeInstanceOf(NetworkError);
    expect(caughtError).toMatchObject({
      endpointPath: '/api/1.0/episodes/byguid',
      status: 500,
    });
    expect(inspected).not.toContain('227573');
    expect(inspected).not.toContain('feedid');
    expect(inspected).not.toContain('example.com');
    expect(inspected).not.toContain(URL_ITEM_GUID);
  });

  it('should encode an item guid that holds an ampersand, a hash, a space, and a full URL', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(Response.json({ episode: {}, status: 'true' }));

    await episodeByFeedGuid(URL_ITEM_GUID, { feedGuid: FEED_GUID }, CONFIG);

    const [input] = fetchSpy.mock.calls[0];
    const rawUrl = String(input);
    const requestUrl = new URL(rawUrl);

    expect(rawUrl).not.toContain('#');
    expect(rawUrl).not.toContain(' ');
    expect(rawUrl).not.toContain('https://example.com');
    expect(requestUrl.hash).toBe('');
    expect(requestUrl.search.slice(1).split('&')).toHaveLength(2);
    expect(requestUrl.searchParams.get('guid')).toBe(URL_ITEM_GUID);
    expect(requestUrl.searchParams.get('podcastguid')).toBe(FEED_GUID);
  });

  it('should return the response body with no change', async () => {
    const body = {
      description: 'Found matching item.',
      episode: {
        enclosureUrl: 'https://example.com/episode.mp3',
        feedId: 227_573,
        guid: ITEM_GUID,
        id: 1,
        podcastGuid: FEED_GUID,
        title: 'An episode',
      },
      id: '',
      status: 'true',
    };

    vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json(body));

    await expect(
      episodeByFeedGuid(ITEM_GUID, { feedGuid: FEED_GUID }, CONFIG),
    ).resolves.toStrictEqual(body);
  });

  it('should throw a NetworkError that names episodes/byguid and the status', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(`no episode for ${ITEM_GUID}`, { status: 500 }),
    );

    const caughtError = await catchError(
      episodeByFeedGuid(ITEM_GUID, { feedGuid: FEED_GUID }, CONFIG),
    );

    expect(caughtError).toBeInstanceOf(NetworkError);
    expect(caughtError).toMatchObject({
      endpointPath: '/api/1.0/episodes/byguid',
      status: 500,
    });
    expect(String(caughtError)).toContain('episodes/byguid');
    expect(String(caughtError)).toContain('500');
  });

  it('should keep the item guid, the feed guid, and the body text out of the error', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(`no episode for ${URL_ITEM_GUID}`, { status: 500 }),
    );

    const caughtError = await catchError(
      episodeByFeedGuid(URL_ITEM_GUID, { feedGuid: FEED_GUID }, CONFIG),
    );
    const inspected = inspect(caughtError, {
      depth: Infinity,
      showHidden: true,
    });

    expect(caughtError).toBeInstanceOf(NetworkError);
    expect(inspected).not.toContain('example.com');
    expect(inspected).not.toContain('no episode for');
    expect(inspected).not.toContain('podcastguid');
    expect(inspected).not.toContain(FEED_GUID);
    expect(inspected).not.toContain(URL_ITEM_GUID);
    expect(caughtError).not.toHaveProperty('response');
    expect(caughtError).not.toHaveProperty('cause');
  });
});
