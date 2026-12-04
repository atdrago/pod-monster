import { inspect } from 'node:util';

import { podcastsBatchByGuid } from './podcastsBatchByGuid';
import { NetworkError } from './utils/request';

const CONFIG = {
  apiKey: 'test-api-key',
  authTime: 1_700_000_000,
  authToken: 'test-auth-token',
  userAgent: 'pod.monster/test',
};
const FEED_GUIDS = [
  '917393e3-1b1e-5cef-ace4-edaa54e1f810',
  '9b024349-ccf0-5f69-a609-6b82873eab3c',
];

async function catchError(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    return error;
  }

  throw new Error('The promise did not reject.');
}

describe('podcastsBatchByGuid', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should send a POST to podcasts/batch/byguid with the auth headers, a JSON content type, and the guids as the body', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(Response.json({ feeds: [], status: 'true' }));

    await podcastsBatchByGuid(FEED_GUIDS, CONFIG);

    const [input, init] = fetchSpy.mock.calls[0];
    const sentRequest = new Request(String(input), init);
    const requestUrl = new URL(sentRequest.url);

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(requestUrl.origin).toBe('https://api.podcastindex.org');
    expect(requestUrl.pathname).toBe('/api/1.0/podcasts/batch/byguid');
    expect(requestUrl.search).toBe('');
    expect(sentRequest.method).toBe('POST');
    expect(sentRequest.headers.get('Content-Type')).toBe('application/json');
    expect(sentRequest.headers.get('Authorization')).toBe('test-auth-token');
    expect(sentRequest.headers.get('User-Agent')).toBe('pod.monster/test');
    expect(sentRequest.headers.get('X-Auth-Date')).toBe('1700000000');
    expect(sentRequest.headers.get('X-Auth-Key')).toBe('test-api-key');
    await expect(sentRequest.json()).resolves.toEqual(FEED_GUIDS);
  });

  it('should return the response body with no change', async () => {
    const body = {
      allFound: false,
      description: 'Found matching feeds.',
      feeds: [
        {
          author: 'Podnews LLC',
          dead: 0,
          id: 227_573,
          image: 'https://podnews.net/static/_favicons/apple-icon.png',
          medium: 'podcast',
          podcastGuid: FEED_GUIDS[0],
          title: 'Podnews Daily',
          url: 'https://podnews.net/rss',
        },
      ],
      found: 1,
      status: 'true',
    };

    vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json(body));

    await expect(
      podcastsBatchByGuid(FEED_GUIDS, CONFIG),
    ).resolves.toStrictEqual(body);
  });

  it('should throw a NetworkError that names podcasts/batch/byguid and the status', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(`no feed for ${FEED_GUIDS[0]}`, { status: 500 }),
    );

    const caughtError = await catchError(
      podcastsBatchByGuid(FEED_GUIDS, CONFIG),
    );

    expect(caughtError).toBeInstanceOf(NetworkError);
    expect(caughtError).toMatchObject({
      endpointPath: '/api/1.0/podcasts/batch/byguid',
      status: 500,
    });
    expect(String(caughtError)).toContain('podcasts/batch/byguid');
    expect(String(caughtError)).toContain('500');
  });

  it('should keep the guids and the body text out of the error', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(`no feed for ${FEED_GUIDS[0]}`, { status: 500 }),
    );

    const caughtError = await catchError(
      podcastsBatchByGuid(FEED_GUIDS, CONFIG),
    );
    const inspected = inspect(caughtError, {
      depth: Infinity,
      showHidden: true,
    });

    expect(caughtError).toBeInstanceOf(NetworkError);
    expect(inspected).not.toContain('no feed for');
    expect(inspected).not.toContain(FEED_GUIDS[0]);
    expect(inspected).not.toContain(FEED_GUIDS[1]);
    expect(caughtError).not.toHaveProperty('response');
    expect(caughtError).not.toHaveProperty('cause');
  });
});
