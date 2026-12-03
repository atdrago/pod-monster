import type { ListEntryAnswer, ListEntryPair } from 'types/ListEntry';

import { fetchListEntries } from './fetchListEntries';

const BASE_URL = 'https://pod.monster';
const PAIRS: Array<ListEntryPair> = [
  { feedGuid: '917393e3-1b1e-5cef-ace4-edaa54e1f810', itemGuid: 'episode-1' },
  { feedGuid: '24cbdc9f-61e1-5e8b-ad1f-3c4b6e5f2a11' },
];
const ANSWERS: Array<ListEntryAnswer> = [
  { state: 'unavailable' },
  { state: 'retry' },
];

let pendingResponses: Array<PromiseWithResolvers<Response>> = [];

const fetchMock = vi.fn(
  (_input: RequestInfo | URL, _init?: RequestInit): Promise<Response> => {
    const pendingResponse = Promise.withResolvers<Response>();

    pendingResponses.push(pendingResponse);

    return pendingResponse.promise;
  },
);

function createAnswersResponse() {
  return new Response(JSON.stringify({ entries: ANSWERS }), { status: 200 });
}

// A macrotask lets each queued microtask run, so a request that can start has
// called `fetch` by the end of the wait.
async function waitForQueuedWork() {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

describe('fetchListEntries', () => {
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
    pendingResponses = [];
  });

  it('should send the pairs in a JSON POST body and return the answers', async () => {
    const answersPromise = fetchListEntries(PAIRS);

    await waitForQueuedWork();
    pendingResponses[0]?.resolve(createAnswersResponse());

    await expect(answersPromise).resolves.toEqual(ANSWERS);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [input, init] = fetchMock.mock.calls[0] ?? [];

    expect(input).toBe(`${BASE_URL}/api/podcasts/list-entries`);
    expect(init?.method).toBe('POST');
    expect(new Headers(init?.headers).get('Content-Type')).toBe(
      'application/json',
    );
    expect(JSON.parse(String(init?.body))).toEqual({ entries: PAIRS });
  });

  it('should start a third request only after one of two requests in flight ends', async () => {
    const answersPromises = [
      fetchListEntries(PAIRS),
      fetchListEntries(PAIRS),
      fetchListEntries(PAIRS),
    ];

    await waitForQueuedWork();
    expect(fetchMock).toHaveBeenCalledTimes(2);

    pendingResponses[1]?.resolve(createAnswersResponse());
    await vi.waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(3);
    });

    pendingResponses[0]?.resolve(createAnswersResponse());
    pendingResponses[2]?.resolve(createAnswersResponse());
    await expect(Promise.all(answersPromises)).resolves.toEqual([
      ANSWERS,
      ANSWERS,
      ANSWERS,
    ]);
  });

  it('should start a waiting request after a request in flight ends with an error', async () => {
    const failedPromise = fetchListEntries(PAIRS);
    const otherPromises = [fetchListEntries(PAIRS), fetchListEntries(PAIRS)];

    await waitForQueuedWork();
    expect(fetchMock).toHaveBeenCalledTimes(2);

    pendingResponses[0]?.reject(new TypeError('Failed to fetch'));
    await expect(failedPromise).rejects.toThrow('Failed to fetch');
    await vi.waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(3);
    });

    pendingResponses[1]?.resolve(createAnswersResponse());
    pendingResponses[2]?.resolve(createAnswersResponse());
    await expect(Promise.all(otherPromises)).resolves.toEqual([
      ANSWERS,
      ANSWERS,
    ]);
  });
});
