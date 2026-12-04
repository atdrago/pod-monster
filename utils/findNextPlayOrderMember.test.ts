import { QueryClient, QueryObserver } from '@tanstack/react-query';

import { listEntryPageQueryOptions } from 'hooks/useListEntryPage';
import { fetchListEntries } from 'rest/fetchListEntries';
import type {
  ListEntryAnswer,
  ListEntryEpisode,
  ListEntryPair,
} from 'types/ListEntry';
import type { ListPlayOrder } from 'types/PlayOrder';
import type {
  ListPlayOrderSource,
  PlayOrderSource,
  PlayOrderTrack,
} from 'types/PlayOrderSource';

import {
  findNextListMember,
  findNextPlayOrderMember,
  findPreviousListMember,
  findPreviousPlayOrderMember,
  hasLaterListPosition,
  hasLaterPlayOrderPosition,
  type SettledRetryPages,
} from './findNextPlayOrderMember';

vi.mock('rest/fetchListEntries', () => ({ fetchListEntries: vi.fn() }));

const FEED_URL = 'https://example.com/album.xml';

function createTrack(
  trackNumber: number,
  fields: Partial<PlayOrderTrack> = {},
): PlayOrderTrack {
  return {
    enclosureUrl: `https://example.com/song-${trackNumber}.mp3`,
    episodeNumber: trackNumber,
    feedMediumKind: 'music',
    feedTitle: 'Album',
    feedUrl: FEED_URL,
    identity: `song-${trackNumber}`,
    title: `Song ${trackNumber}`,
    ...fields,
  };
}

function createAlbum(tracks: Array<PlayOrderTrack>): PlayOrderSource {
  return { kind: 'album', tracks };
}

describe('findNextPlayOrderMember', () => {
  it('should return the next song of the album in Track order', () => {
    const album = createAlbum([createTrack(1), createTrack(2), createTrack(3)]);

    expect(findNextPlayOrderMember(album, 'song-2')).toEqual({
      episode: createTrack(3),
      kind: 'member',
      position: 2,
    });
  });

  it('should skip each song with no playable file', () => {
    const album = createAlbum([
      createTrack(1),
      createTrack(2, { enclosureUrl: undefined }),
      createTrack(3, { enclosureUrl: '' }),
      createTrack(4),
    ]);

    expect(findNextPlayOrderMember(album, 'song-1')).toEqual({
      episode: createTrack(4),
      kind: 'member',
      position: 3,
    });
  });

  it('should return the end after the last song', () => {
    const album = createAlbum([createTrack(1), createTrack(2)]);

    expect(findNextPlayOrderMember(album, 'song-2')).toEqual({ kind: 'end' });
  });

  it('should return the end when no later song has a playable file', () => {
    const album = createAlbum([
      createTrack(1),
      createTrack(2, { enclosureUrl: undefined }),
    ]);

    expect(findNextPlayOrderMember(album, 'song-1')).toEqual({ kind: 'end' });
  });

  it('should return the end when the album does not hold the episode', () => {
    const album = createAlbum([createTrack(1), createTrack(2)]);

    expect(findNextPlayOrderMember(album, 'song-9')).toEqual({ kind: 'end' });
  });

  it('should return the end for a feed with no Play order', () => {
    expect(findNextPlayOrderMember({ kind: 'none' }, 'song-1')).toEqual({
      kind: 'end',
    });
  });
});

describe('findPreviousPlayOrderMember', () => {
  it('should restart the song at a time above 3 seconds', () => {
    const album = createAlbum([createTrack(1), createTrack(2)]);

    expect(findPreviousPlayOrderMember(album, 'song-2', 10)).toEqual({
      kind: 'restart',
    });
  });

  it('should return the song before at a time of 3 seconds or less', () => {
    const album = createAlbum([createTrack(1), createTrack(2), createTrack(3)]);

    expect(findPreviousPlayOrderMember(album, 'song-3', 2)).toEqual({
      episode: createTrack(2),
      kind: 'member',
      position: 1,
    });
  });

  it('should skip each song with no playable file before the song', () => {
    const album = createAlbum([
      createTrack(1),
      createTrack(2, { enclosureUrl: undefined }),
      createTrack(3, { enclosureUrl: '' }),
      createTrack(4),
    ]);

    expect(findPreviousPlayOrderMember(album, 'song-4', 0)).toEqual({
      episode: createTrack(1),
      kind: 'member',
      position: 0,
    });
  });

  it('should restart the first song', () => {
    const album = createAlbum([createTrack(1), createTrack(2)]);

    expect(findPreviousPlayOrderMember(album, 'song-1', 1)).toEqual({
      kind: 'restart',
    });
  });

  it('should restart a song when no song before it has a playable file', () => {
    const album = createAlbum([
      createTrack(1, { enclosureUrl: undefined }),
      createTrack(2),
    ]);

    expect(findPreviousPlayOrderMember(album, 'song-2', 1)).toEqual({
      kind: 'restart',
    });
  });

  it('should restart the song when the album does not hold it', () => {
    const album = createAlbum([createTrack(1), createTrack(2)]);

    expect(findPreviousPlayOrderMember(album, 'song-9', 1)).toEqual({
      kind: 'restart',
    });
  });

  it('should restart the song for a feed with no Play order', () => {
    expect(findPreviousPlayOrderMember({ kind: 'none' }, 'song-1', 1)).toEqual({
      kind: 'restart',
    });
  });
});

describe('hasLaterPlayOrderPosition', () => {
  it('should be true before the last song of the album', () => {
    const album = createAlbum([createTrack(1), createTrack(2)]);

    expect(hasLaterPlayOrderPosition(album, 'song-1')).toBe(true);
  });

  it('should be true when no later song has a playable file', () => {
    const album = createAlbum([
      createTrack(1),
      createTrack(2, { enclosureUrl: undefined }),
    ]);

    expect(hasLaterPlayOrderPosition(album, 'song-1')).toBe(true);
  });

  it('should be false at the last song of the album', () => {
    const album = createAlbum([createTrack(1), createTrack(2)]);

    expect(hasLaterPlayOrderPosition(album, 'song-2')).toBe(false);
  });

  it('should be false when the album does not hold the song', () => {
    const album = createAlbum([createTrack(1), createTrack(2)]);

    expect(hasLaterPlayOrderPosition(album, 'song-9')).toBe(false);
  });

  it('should be false for a feed with no Play order', () => {
    expect(hasLaterPlayOrderPosition({ kind: 'none' }, 'song-1')).toBe(false);
  });
});

const LIST_URL = 'https://example.com/list.xml';
const REVISION = 'revision-1';
const SHOW_ANSWER: ListEntryAnswer = {
  show: {
    mediumKind: 'standard',
    title: 'Show',
    url: 'https://example.com/show.xml',
  },
  state: 'show',
};
const RETRY_ANSWER: ListEntryAnswer = { state: 'retry' };
const UNAVAILABLE_ANSWER: ListEntryAnswer = { state: 'unavailable' };

function pairAt(position: number): ListEntryPair {
  return { feedGuid: `feed-guid-${position}`, itemGuid: `item-${position}` };
}

function createListEpisode(
  position: number,
  fields: Partial<ListEntryEpisode> = {},
): ListEntryEpisode {
  return {
    enclosureUrl: `https://example.com/episode-${position}.mp3`,
    feedMediumKind: 'standard',
    feedTitle: 'Show',
    feedUrl: 'https://example.com/show.xml',
    identity: `episode-${position}`,
    title: `Episode ${position}`,
    ...fields,
  };
}

function episodeAnswerAt(
  position: number,
  fields: Partial<ListEntryEpisode> = {},
): ListEntryAnswer {
  return { episode: createListEpisode(position, fields), state: 'episode' };
}

function createListSource(
  entryCount: number,
  revision = REVISION,
): ListPlayOrderSource {
  return {
    entries: Array.from({ length: entryCount }, (_, position) =>
      pairAt(position),
    ),
    isMusicList: false,
    kind: 'list',
    revision,
  };
}

function listOrderAt(position: number, revision = REVISION): ListPlayOrder {
  return {
    feedUrl: LIST_URL,
    isMusicList: false,
    kind: 'list',
    pair: pairAt(position),
    position,
    revision,
  };
}

function listMemberAt(position: number, revision = REVISION) {
  const { kind: _kind, ...listEntry } = listOrderAt(position, revision);

  return {
    episode: createListEpisode(position),
    kind: 'member',
    listEntry,
    position,
  };
}

/**
 * Seeds the cache with the answers of each page of the list. A position with
 * no answer in `answers` is an episode with a playable file.
 */
function seedPages(
  queryClient: QueryClient,
  source: ListPlayOrderSource,
  answers: Record<number, ListEntryAnswer>,
  offsets: Array<number>,
) {
  for (const offset of offsets) {
    queryClient.setQueryData(
      ['listEntries', source.revision, offset],
      source.entries
        .slice(offset, offset + 25)
        .map(
          (_, index) =>
            answers[offset + index] ?? episodeAnswerAt(offset + index),
        ),
    );
  }
}

/**
 * Answers each request of the route from `answerOf`, by the position of each
 * pair in the list. It records the most requests at one time.
 */
function stubListEntriesRoute(
  answerOf: (position: number, requestNumber: number) => ListEntryAnswer,
) {
  const requestCounts = { inFlight: 0, maxInFlight: 0, total: 0 };

  vi.mocked(fetchListEntries).mockImplementation(async (pairs) => {
    requestCounts.total += 1;
    requestCounts.inFlight += 1;
    requestCounts.maxInFlight = Math.max(
      requestCounts.maxInFlight,
      requestCounts.inFlight,
    );

    const requestNumber = requestCounts.total;

    await new Promise((resolve) => setTimeout(resolve, 1));
    requestCounts.inFlight -= 1;

    return pairs.map(({ itemGuid }) =>
      answerOf(Number(itemGuid?.replace('item-', '')), requestNumber),
    );
  });

  return requestCounts;
}

function createScan(
  queryClient: QueryClient,
  order: ListPlayOrder,
  source: ListPlayOrderSource,
  settledRetryPages: SettledRetryPages = {
    offsets: new Set(),
    revision: undefined,
  },
) {
  return {
    isCurrent: () => true,
    order,
    queryClient,
    settledRetryPages,
    source,
  };
}

describe('findNextListMember', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    queryClient = new QueryClient();
  });

  afterEach(() => {
    vi.mocked(fetchListEntries).mockReset();
  });

  it('should skip a show entry, an unavailable entry, and an episode with no file, with no request for a page that the cache holds', async () => {
    const source = createListSource(10);

    seedPages(
      queryClient,
      source,
      {
        3: SHOW_ANSWER,
        4: UNAVAILABLE_ANSWER,
        5: episodeAnswerAt(5, { enclosureUrl: undefined }),
      },
      [0],
    );

    await expect(
      findNextListMember(createScan(queryClient, listOrderAt(2), source)),
    ).resolves.toEqual(listMemberAt(6));
    expect(fetchListEntries).not.toHaveBeenCalled();
  });

  it('should give the end after the last playable member, and after the last position', async () => {
    const source = createListSource(5);

    seedPages(queryClient, source, { 4: SHOW_ANSWER }, [0]);

    await expect(
      findNextListMember(createScan(queryClient, listOrderAt(3), source)),
    ).resolves.toEqual({ kind: 'end' });
    await expect(
      findNextListMember(createScan(queryClient, listOrderAt(4), source)),
    ).resolves.toEqual({ kind: 'end' });
  });

  it('should read the next page through the query of the list page, one request at a time', async () => {
    const source = createListSource(100);
    const requestCounts = stubListEntriesRoute((position) =>
      position < 70 ? SHOW_ANSWER : episodeAnswerAt(position),
    );

    seedPages(queryClient, source, {}, [0]);
    seedPages(
      queryClient,
      source,
      Object.fromEntries(
        Array.from({ length: 25 }, (_, index) => [index + 25, SHOW_ANSWER]),
      ),
      [25],
    );

    await expect(
      findNextListMember(createScan(queryClient, listOrderAt(24), source)),
    ).resolves.toEqual(listMemberAt(70));
    expect(requestCounts).toMatchObject({ maxInFlight: 1, total: 1 });
    expect(fetchListEntries).toHaveBeenCalledWith(
      source.entries.slice(50, 75),
      expect.any(AbortSignal),
    );
    expect(queryClient.getQueryData(['listEntries', REVISION, 50])).toEqual([
      ...Array.from({ length: 20 }, () => SHOW_ANSWER),
      ...Array.from({ length: 5 }, (_, index) => episodeAnswerAt(70 + index)),
    ]);
  });

  it('should stop with no member after 4 requests, and go on from the cached pages at the next scan', async () => {
    const source = createListSource(300);
    const requestCounts = stubListEntriesRoute((position) =>
      position < 130 ? UNAVAILABLE_ANSWER : episodeAnswerAt(position),
    );
    const scan = createScan(queryClient, listOrderAt(0), source);

    await expect(findNextListMember(scan)).resolves.toEqual({
      kind: 'unknown',
    });
    expect(requestCounts).toMatchObject({ maxInFlight: 1, total: 4 });

    await expect(findNextListMember(scan)).resolves.toEqual(listMemberAt(130));
    expect(requestCounts).toMatchObject({ maxInFlight: 1, total: 6 });
  });

  it('should give a retry entry one more request, and play it when it answers with an episode', async () => {
    const source = createListSource(10);
    const requestCounts = stubListEntriesRoute((position) =>
      episodeAnswerAt(position),
    );

    seedPages(queryClient, source, { 3: RETRY_ANSWER }, [0]);

    await expect(
      findNextListMember(createScan(queryClient, listOrderAt(2), source)),
    ).resolves.toEqual(listMemberAt(3));
    expect(requestCounts.total).toBe(1);
    expect(fetchListEntries).toHaveBeenCalledWith(
      [pairAt(3)],
      expect.any(AbortSignal),
    );
  });

  it('should skip a retry entry after a second retry answer, and send no more request for its page', async () => {
    const source = createListSource(10);
    const settledRetryPages: SettledRetryPages = {
      offsets: new Set(),
      revision: undefined,
    };
    const requestCounts = stubListEntriesRoute(() => RETRY_ANSWER);

    seedPages(queryClient, source, { 3: RETRY_ANSWER, 6: RETRY_ANSWER }, [0]);

    await expect(
      findNextListMember(
        createScan(queryClient, listOrderAt(2), source, settledRetryPages),
      ),
    ).resolves.toEqual(listMemberAt(4));
    expect(requestCounts.total).toBe(1);
    expect(fetchListEntries).toHaveBeenCalledWith(
      [pairAt(3), pairAt(6)],
      expect.any(AbortSignal),
    );

    await expect(
      findNextListMember(
        createScan(queryClient, listOrderAt(5), source, settledRetryPages),
      ),
    ).resolves.toEqual(listMemberAt(7));
    expect(requestCounts.total).toBe(1);
  });

  it('should give no member when a page request fails', async () => {
    const source = createListSource(30);

    vi.mocked(fetchListEntries).mockRejectedValue(new Error('Failed'));
    seedPages(queryClient, source, {}, [0]);

    await expect(
      findNextListMember(createScan(queryClient, listOrderAt(24), source)),
    ).resolves.toEqual({ kind: 'unknown' });
    expect(fetchListEntries).toHaveBeenCalledOnce();
  });

  it('should ask again for a page when the list page closes during the request of the scan', async () => {
    const source = createListSource(30);
    const pageObserver = new QueryObserver(queryClient, {
      ...listEntryPageQueryOptions({
        offset: 25,
        pairs: source.entries.slice(25),
        revision: REVISION,
      }),
      enabled: false,
    });
    const unsubscribePage = pageObserver.subscribe(() => {});

    vi.mocked(fetchListEntries)
      .mockImplementationOnce(
        (_pairs, signal) =>
          new Promise((_resolve, reject) => {
            signal.addEventListener('abort', () => reject(signal.reason));
          }),
      )
      .mockImplementationOnce(async (pairs) =>
        pairs.map((_, index) => episodeAnswerAt(25 + index)),
      );
    seedPages(queryClient, source, {}, [0]);

    const memberPromise = findNextListMember(
      createScan(queryClient, listOrderAt(24), source),
    );

    await vi.waitFor(() => {
      expect(fetchListEntries).toHaveBeenCalledOnce();
    });
    unsubscribePage();

    await expect(memberPromise).resolves.toEqual(listMemberAt(25));
    expect(fetchListEntries).toHaveBeenCalledTimes(2);
  });

  it('should scan from the nearest position of the pair in a list with a new revision', async () => {
    const oldSource = createListSource(10);
    const newSource = {
      ...createListSource(0, 'revision-2'),
      entries: [pairAt(100), pairAt(101), pairAt(102), ...oldSource.entries],
    };

    queryClient.setQueryData(
      ['listEntries', 'revision-2', 0],
      newSource.entries.map((_, position) =>
        position === 7 ? episodeAnswerAt(4) : episodeAnswerAt(position),
      ),
    );

    await expect(
      findNextListMember(createScan(queryClient, listOrderAt(3), newSource)),
    ).resolves.toEqual({
      episode: createListEpisode(4),
      kind: 'member',
      listEntry: {
        ...listMemberAt(7, 'revision-2').listEntry,
        pair: pairAt(4),
      },
      position: 7,
    });
  });

  it('should give no member when the new list does not hold the pair', async () => {
    const newSource = createListSource(10, 'revision-2');

    await expect(
      findNextListMember(
        createScan(
          queryClient,
          { ...listOrderAt(3), pair: pairAt(100) },
          newSource,
        ),
      ),
    ).resolves.toEqual({ kind: 'unknown' });
  });

  it('should stop at a stale run, with no more request', async () => {
    const source = createListSource(100);
    let isCurrent = true;

    vi.mocked(fetchListEntries).mockImplementation(async (pairs) => {
      isCurrent = false;

      return pairs.map(() => UNAVAILABLE_ANSWER);
    });

    await expect(
      findNextListMember({
        ...createScan(queryClient, listOrderAt(0), source),
        isCurrent: () => isCurrent,
      }),
    ).resolves.toEqual({ kind: 'stale' });
    expect(fetchListEntries).toHaveBeenCalledOnce();
  });
});

describe('findPreviousListMember', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    queryClient = new QueryClient();
  });

  afterEach(() => {
    vi.mocked(fetchListEntries).mockReset();
  });

  it('should restart the member at a time above 3 seconds', async () => {
    const source = createListSource(10);

    await expect(
      findPreviousListMember(
        createScan(queryClient, listOrderAt(5), source),
        10,
      ),
    ).resolves.toEqual({ kind: 'restart' });
  });

  it('should give the playable member before the position, past each entry that does not play', async () => {
    const source = createListSource(10);

    seedPages(
      queryClient,
      source,
      { 3: SHOW_ANSWER, 4: UNAVAILABLE_ANSWER },
      [0],
    );

    await expect(
      findPreviousListMember(
        createScan(queryClient, listOrderAt(5), source),
        2,
      ),
    ).resolves.toEqual(listMemberAt(2));
  });

  it('should read the page before the page of the position', async () => {
    const source = createListSource(50);

    stubListEntriesRoute((position) => episodeAnswerAt(position));
    seedPages(queryClient, source, {}, [25]);

    await expect(
      findPreviousListMember(
        createScan(queryClient, listOrderAt(25), source),
        0,
      ),
    ).resolves.toEqual(listMemberAt(24));
    expect(fetchListEntries).toHaveBeenCalledOnce();
  });

  it('should restart the first playable member', async () => {
    const source = createListSource(10);

    seedPages(queryClient, source, { 0: SHOW_ANSWER }, [0]);

    await expect(
      findPreviousListMember(
        createScan(queryClient, listOrderAt(1), source),
        1,
      ),
    ).resolves.toEqual({ kind: 'restart' });
  });
});

describe('hasLaterListPosition', () => {
  const source = createListSource(10);

  it('should be true before the last position, and false at the last position', () => {
    expect(hasLaterListPosition(source, listOrderAt(8))).toBe(true);
    expect(hasLaterListPosition(source, listOrderAt(9))).toBe(false);
  });

  it('should be true while the source has another revision, or is not a list', () => {
    expect(hasLaterListPosition(source, listOrderAt(9, 'revision-0'))).toBe(
      true,
    );
    expect(hasLaterListPosition({ kind: 'none' }, listOrderAt(9))).toBe(true);
  });
});
