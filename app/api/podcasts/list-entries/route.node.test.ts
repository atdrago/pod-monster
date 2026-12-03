import { captureMessage } from '@sentry/nextjs';
import { NextRequest } from 'next/server';

import type { ListEntryAnswer, ListEntryPair } from 'types/ListEntry';
import { resolveListEntries } from 'utils/server/resolveListEntries';

import { POST } from './route';

vi.mock('@sentry/nextjs', () => ({
  captureException: vi.fn(),
  captureMessage: vi.fn(),
}));

vi.mock('utils/server/resolveListEntries', () => ({
  resolveListEntries: vi.fn(),
}));

const FEED_GUID_A = '917393e3-1b1e-5cef-ace4-edaa54e1f810';
const FEED_GUID_B = '24cbdc9f-61e1-5e8b-ad1f-3c4b6e5f2a11';
const FEED_GUID_C = 'c4f1e2a0-3b5d-5e7f-9a1b-2c3d4e5f6a7b';
const INVALID_BODY_ANSWER = { error: { code: 'invalid_body' } };

function createListEntriesRequest(body: string) {
  return new NextRequest('https://pod.monster/api/podcasts/list-entries', {
    body,
    headers: { 'Content-Type': 'application/json' },
    method: 'POST',
  });
}

function createJsonRequest(body: unknown) {
  return createListEntriesRequest(JSON.stringify(body));
}

// The fake resolver answers `unavailable` for an empty pair, as the real
// resolver does, and gives each other pair an answer that names its guids.
function answerForPair({ feedGuid, itemGuid }: ListEntryPair): ListEntryAnswer {
  if (feedGuid === undefined) {
    return { state: 'unavailable' };
  }

  return {
    show: {
      author: itemGuid,
      mediumKind: 'standard',
      title: feedGuid,
      url: `https://example.com/${feedGuid}.xml`,
    },
    state: 'show',
  };
}

describe('list entries route', () => {
  beforeEach(() => {
    vi.mocked(resolveListEntries).mockImplementation(async (pairs) =>
      pairs.map(answerForPair),
    );
  });

  afterEach(() => {
    vi.mocked(captureMessage).mockClear();
    vi.mocked(resolveListEntries).mockReset();
  });

  it('should answer three pairs with three answers in the same order', async () => {
    const response = await POST(
      createJsonRequest({
        entries: [
          { feedGuid: FEED_GUID_A, itemGuid: 'episode-1' },
          { feedGuid: FEED_GUID_B },
          { feedGuid: FEED_GUID_C, itemGuid: 'episode-3' },
        ],
      }),
    );

    expect(response.status).toBe(200);
    expect(resolveListEntries).toHaveBeenCalledWith([
      { feedGuid: FEED_GUID_A, itemGuid: 'episode-1' },
      { feedGuid: FEED_GUID_B },
      { feedGuid: FEED_GUID_C, itemGuid: 'episode-3' },
    ]);
    await expect(response.json()).resolves.toEqual({
      entries: [
        answerForPair({ feedGuid: FEED_GUID_A, itemGuid: 'episode-1' }),
        answerForPair({ feedGuid: FEED_GUID_B }),
        answerForPair({ feedGuid: FEED_GUID_C, itemGuid: 'episode-3' }),
      ],
    });
  });

  it('should answer 25 pairs, the limit of one call', async () => {
    const response = await POST(
      createJsonRequest({
        entries: Array.from({ length: 25 }, () => ({ feedGuid: FEED_GUID_A })),
      }),
    );

    expect(response.status).toBe(200);
    expect(vi.mocked(resolveListEntries).mock.calls[0]?.[0]).toHaveLength(25);
  });

  it('should send the resolver only the two guids of a pair with more fields', async () => {
    const response = await POST(
      createJsonRequest({
        entries: [
          {
            feedGuid: FEED_GUID_A,
            feedUrl: 'https://example.com/private.xml?token=member-secret',
            itemGuid: 'episode-1',
            title: 'Episode 1',
          },
        ],
        listUrl: 'https://example.com/list.xml',
      }),
    );

    expect(response.status).toBe(200);
    expect(resolveListEntries).toHaveBeenCalledWith([
      { feedGuid: FEED_GUID_A, itemGuid: 'episode-1' },
    ]);
    await expect(response.json()).resolves.toEqual({
      entries: [
        answerForPair({ feedGuid: FEED_GUID_A, itemGuid: 'episode-1' }),
      ],
    });
  });

  it('should send the resolver an empty pair for a malformed pair, and answer unavailable', async () => {
    const response = await POST(
      createJsonRequest({
        entries: [
          { feedGuid: 'not-a-uuid', itemGuid: 'episode-1' },
          { feedGuid: FEED_GUID_A, itemGuid: 'x'.repeat(513) },
          { feedGuid: ` ${FEED_GUID_B.toUpperCase()} `, itemGuid: ' ' },
        ],
      }),
    );

    expect(response.status).toBe(200);
    expect(resolveListEntries).toHaveBeenCalledWith([
      {},
      {},
      { feedGuid: FEED_GUID_B },
    ]);
    await expect(response.json()).resolves.toEqual({
      entries: [
        { state: 'unavailable' },
        { state: 'unavailable' },
        answerForPair({ feedGuid: FEED_GUID_B }),
      ],
    });
  });

  it('should answer with Cache-Control: private, no-store', async () => {
    const response = await POST(
      createJsonRequest({ entries: [{ feedGuid: FEED_GUID_A }] }),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
  });

  it('should answer a resolver failure with 500 and lookup_failed, and log only the error name', async () => {
    vi.mocked(resolveListEntries).mockRejectedValueOnce(
      new TypeError(`The lookup of ${FEED_GUID_A} failed.`),
    );

    const response = await POST(
      createJsonRequest({ entries: [{ feedGuid: FEED_GUID_A }] }),
    );

    expect(response.status).toBe(500);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    await expect(response.json()).resolves.toEqual({
      error: { code: 'lookup_failed' },
    });
    expect(captureMessage).toHaveBeenCalledWith('list_entries_route_failed', {
      extra: { errorName: 'TypeError' },
      level: 'error',
    });
    expect(JSON.stringify(vi.mocked(captureMessage).mock.calls)).not.toContain(
      FEED_GUID_A,
    );
  });

  describe('invalid body', () => {
    it.each([
      ['a body that is not JSON', '{"entries": ['],
      ['a body with no entries array', JSON.stringify({ entries: 'none' })],
      ['a body with no entries field', JSON.stringify({})],
      ['a body that is an array', JSON.stringify([{ feedGuid: FEED_GUID_A }])],
      ['a body with zero entries', JSON.stringify({ entries: [] })],
      [
        'a body with 26 entries',
        JSON.stringify({
          entries: Array.from({ length: 26 }, () => ({
            feedGuid: FEED_GUID_A,
          })),
        }),
      ],
      [
        'an entry that is not an object',
        JSON.stringify({ entries: [FEED_GUID_A] }),
      ],
      [
        'a feedGuid that is a number',
        JSON.stringify({ entries: [{ feedGuid: 42 }] }),
      ],
      [
        'an itemGuid that is null',
        JSON.stringify({
          entries: [{ feedGuid: FEED_GUID_A, itemGuid: null }],
        }),
      ],
    ])(
      'should answer %s with 400 and invalid_body, with no resolver call',
      async (_, body) => {
        const response = await POST(createListEntriesRequest(body));

        expect(response.status).toBe(400);
        expect(response.headers.get('cache-control')).toBe('private, no-store');
        await expect(response.json()).resolves.toEqual(INVALID_BODY_ANSWER);
        expect(resolveListEntries).not.toHaveBeenCalled();
      },
    );
  });
});
