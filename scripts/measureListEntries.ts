/**
 * Checks how Podcast Index answers the entries of the real list feeds of the
 * list-feed research (U1 of
 * `docs/plans/2026-12-03-1306-feat-list-feeds-and-music-plan.md`).
 *
 * Run it from the project root:
 *
 *   node --experimental-strip-types scripts/measureListEntries.ts
 *
 * Do not add `--env-file=.env.local`. The script loads the env files with
 * `@next/env`, as Next.js does. That loader reads `\$` in a value as `$`, and
 * the `--env-file` flag of Node keeps the backslash, so the signed hash fails.
 * A variable that the shell already holds wins over the files.
 *
 * The script sends at most 18 calls to the Podcast Index API, one call each
 * second, and it stops at the first answer with the status 429. An earlier
 * version sent one call for each entry: about 1,000 calls in 10 seconds. The
 * index then blocked the IP address of the caller for one hour. Do not add a
 * call for each entry.
 *
 * The script also counts the entries of each list feed, with no index call.
 * It prints one JSON report to stdout. The report holds counts, times, field
 * names, and header names. It holds no key, and no guid or URL of an entry.
 * `docs/research/podcast-index-list-entry-measure.md` records a run.
 */
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import nextEnv from '@next/env';
import { parseFeed } from 'feedsmith';

const PODCAST_INDEX_BASE_URL = 'https://api.podcastindex.org/api/1.0/';
const LIST_FOLDER_URL =
  'https://api.github.com/repos/ChadFarrow/chadf-musicl-playlists/contents/docs?ref=main';
const EXTRA_LIST_URLS = ['https://stats.podcastindex.org/v4vmusic.rss'];
const WAVLAKE_ALBUM_URL =
  'https://wavlake.com/feed/music/9b936903-2294-4511-ade5-e09c5d405cfe';
const SAMPLE_LIST_NAME = 'MMM-music-playlist.xml';
const SAMPLE_LIST_URL = `https://raw.githubusercontent.com/ChadFarrow/chadf-musicl-playlists/main/docs/${SAMPLE_LIST_NAME}`;
// A UUID that no feed declares: the guid of the nil namespace with version 5
// bits. The index cannot know it.
const UNKNOWN_FEED_GUID = '00000000-0000-5000-8000-000000000000';
const UNKNOWN_ITEM_GUID = 'pod-monster-measure-unknown-item-guid';
const MAX_INDEX_CALLS = 18;
const MILLISECONDS_BETWEEN_CALLS = 1000;
const SAMPLE_PAIR_COUNT = 5;
const MAX_LIST_ENTRIES = 5_000;
const MAX_ITEM_GUID_LENGTH = 512;
const REQUEST_TIMEOUT_MILLISECONDS = 15_000;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const RATE_LIMIT_HEADER_PATTERN = /rate|limit|retry/i;

type CallKind =
  | 'episodes/byfeedid'
  | 'episodes/byguid (feedid)'
  | 'episodes/byguid (podcastguid)'
  | 'podcasts/batch/byguid'
  | 'podcasts/byfeedurl';

interface EntryPair {
  feedGuid?: string;
  itemGuid?: string;
}

interface IndexAnswer {
  body: unknown;
  status: number;
}

interface FeedRow {
  dead: number;
  id: number;
  podcastGuid: string;
}

const callTimes: Array<{ kind: CallKind; milliseconds: number }> = [];
const rateLimitHeaderNames = new Set<string>();
let cacheControlHeader: string | null | undefined;
let nextCallTime = 0;
let sentCallCount = 0;
let skippedCallCount = 0;
// The first 429 stops each later call, because the index can block the caller
// for one hour.
let block: { afterCalls: number; retryAfter: string | null } | undefined;

async function main(): Promise<void> {
  nextEnv.loadEnvConfig(fileURLToPath(new URL('..', import.meta.url)), false, {
    error: (...messages: Array<unknown>) => {
      process.stderr.write(`${messages.join(' ')}\n`);
    },
    info: () => {},
  });

  const apiKey = process.env.NEXT_PUBLIC_PODCAST_INDEX_API_KEY;
  const apiSecret = process.env.NEXT_PUBLIC_PODCAST_INDEX_API_SECRET;

  if (!apiKey || !apiSecret) {
    throw new Error(
      'Set NEXT_PUBLIC_PODCAST_INDEX_API_KEY and NEXT_PUBLIC_PODCAST_INDEX_API_SECRET in .env.local.',
    );
  }

  const packageJson: unknown = JSON.parse(
    await readFile(new URL('../package.json', import.meta.url), 'utf8'),
  );
  const version =
    isRecord(packageJson) && typeof packageJson.version === 'string'
      ? packageJson.version
      : 'unknown';
  const userAgent = `pod.monster/${version}`;
  const client = createIndexClient({ apiKey, apiSecret, userAgent });

  const listUrls = await readListUrls();
  const lists = await Promise.all(
    listUrls.map(async (listUrl) => ({
      name: listUrl.slice(listUrl.lastIndexOf('/') + 1),
      pairs: await readListPairs(listUrl, userAgent),
    })),
  );

  const album = await readAlbum(client);
  const listMedium = await readMedium(client, SAMPLE_LIST_URL);

  const samplePairs = uniquePairs(
    (lists.find(({ name }) => name === SAMPLE_LIST_NAME)?.pairs ?? []).filter(
      ({ feedGuid, itemGuid }) =>
        feedGuid !== undefined && itemGuid !== undefined,
    ),
  ).slice(0, SAMPLE_PAIR_COUNT);
  const sampleFeedGuids = uniqueValues(
    samplePairs.flatMap(({ feedGuid }) =>
      feedGuid === undefined ? [] : [feedGuid],
    ),
  );
  const mixedBatch = await client.post('podcasts/batch/byguid', [
    ...sampleFeedGuids,
    UNKNOWN_FEED_GUID,
  ]);
  const unknownAloneBatch = await client.post('podcasts/batch/byguid', [
    UNKNOWN_FEED_GUID,
  ]);
  const rows = readRows(mixedBatch);
  const liveRowByGuid = new Map<string, FeedRow>();

  sampleFeedGuids.forEach((guid) => {
    const liveRows = rows.filter(
      (row) => row.podcastGuid.toLowerCase() === guid && row.dead === 0,
    );

    if (liveRows.length === 1) {
      liveRowByGuid.set(guid, liveRows[0]);
    }
  });

  const feedIdComparison = await compareFeedIdCalls(
    client,
    samplePairs,
    liveRowByGuid,
  );
  const knownRow = Array.from(liveRowByGuid.values())[0];
  const unknownFeedGuidEpisodeCall = await client.get(
    'episodes/byguid (podcastguid)',
    { guid: UNKNOWN_ITEM_GUID, podcastguid: UNKNOWN_FEED_GUID },
  );
  const unknownItemGuidOfKnownFeed =
    knownRow === undefined
      ? undefined
      : await client.get('episodes/byguid (podcastguid)', {
          guid: UNKNOWN_ITEM_GUID,
          podcastguid: knownRow.podcastGuid,
        });
  const unknownItemGuidOfKnownFeedByFeedId =
    knownRow === undefined
      ? undefined
      : await client.get('episodes/byguid (feedid)', {
          feedid: `${knownRow.id}`,
          guid: UNKNOWN_ITEM_GUID,
        });

  const report = {
    album,
    block,
    cacheControlHeader,
    calls: {
      maxCalls: MAX_INDEX_CALLS,
      millisecondsBetweenCalls: MILLISECONDS_BETWEEN_CALLS,
      sent: sentCallCount,
      skippedAfterBlock: skippedCallCount,
      times: callTimes,
    },
    feedIdComparison,
    listMedium,
    lists: lists.map(({ name, pairs }) => countList(name, pairs)),
    rateLimitHeaderNames: Array.from(rateLimitHeaderNames).sort(),
    totals: sumCounts(lists.map(({ name, pairs }) => countList(name, pairs))),
    unknownAnswers: {
      unknownFeedGuidAloneInBatch: describeAnswer(unknownAloneBatch),
      unknownFeedGuidEpisodeCall: describeAnswer(unknownFeedGuidEpisodeCall),
      unknownFeedGuidInMixedBatch: {
        ...describeAnswer(mixedBatch),
        hasRowForUnknownGuid: rows.some(
          (row) => row.podcastGuid.toLowerCase() === UNKNOWN_FEED_GUID,
        ),
        sentGuids: sampleFeedGuids.length + 1,
      },
      unknownItemGuidOfKnownFeed:
        unknownItemGuidOfKnownFeed === undefined
          ? undefined
          : describeAnswer(unknownItemGuidOfKnownFeed),
      unknownItemGuidOfKnownFeedByFeedId:
        unknownItemGuidOfKnownFeedByFeedId === undefined
          ? undefined
          : describeAnswer(unknownItemGuidOfKnownFeedByFeedId),
    },
  };

  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
}

function createIndexClient({
  apiKey,
  apiSecret,
  userAgent,
}: {
  apiKey: string;
  apiSecret: string;
  userAgent: string;
}) {
  function signedHeaders(): Record<string, string> {
    const authTime = Math.floor(Date.now() / 1000);
    const authToken = createHash('sha1')
      .update(apiKey + apiSecret + authTime)
      .digest('hex');

    return {
      Authorization: authToken,
      'User-Agent': userAgent,
      'X-Auth-Date': `${authTime}`,
      'X-Auth-Key': apiKey,
    };
  }

  async function send(
    kind: CallKind,
    url: URL,
    init: RequestInit,
  ): Promise<IndexAnswer> {
    if (block !== undefined) {
      skippedCallCount += 1;

      return { body: undefined, status: 0 };
    }

    if (sentCallCount >= MAX_INDEX_CALLS) {
      throw new Error(`The script must send at most ${MAX_INDEX_CALLS} calls.`);
    }

    const callTime = Math.max(Date.now(), nextCallTime);
    nextCallTime = callTime + MILLISECONDS_BETWEEN_CALLS;
    await new Promise((resolve) => {
      setTimeout(resolve, callTime - Date.now());
    });

    const startTime = performance.now();
    sentCallCount += 1;
    const response = await fetch(url, {
      ...init,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MILLISECONDS),
    });
    const text = await response.text();

    callTimes.push({
      kind,
      milliseconds: Math.round(performance.now() - startTime),
    });
    response.headers.forEach((_value, name) => {
      if (RATE_LIMIT_HEADER_PATTERN.test(name)) {
        rateLimitHeaderNames.add(name);
      }
    });

    if (response.status === 429) {
      block = {
        afterCalls: sentCallCount,
        retryAfter: response.headers.get('retry-after'),
      };
    }

    if (cacheControlHeader === undefined && response.ok) {
      cacheControlHeader = response.headers.get('cache-control');
    }

    let body: unknown;

    try {
      body = JSON.parse(text);
    } catch {
      body = undefined;
    }

    return { body, status: response.status };
  }

  return {
    get(
      kind: CallKind,
      searchParams: Record<string, string>,
    ): Promise<IndexAnswer> {
      const path = kind.split(' ')[0];
      const url = new URL(path, PODCAST_INDEX_BASE_URL);

      Object.entries(searchParams).forEach(([name, value]) => {
        url.searchParams.set(name, value);
      });

      return send(kind, url, { headers: signedHeaders(), method: 'GET' });
    },
    post(kind: CallKind, body: unknown): Promise<IndexAnswer> {
      return send(kind, new URL(kind, PODCAST_INDEX_BASE_URL), {
        body: JSON.stringify(body),
        headers: { ...signedHeaders(), 'Content-Type': 'application/json' },
        method: 'POST',
      });
    },
  };
}

type IndexClient = ReturnType<typeof createIndexClient>;

async function readListUrls(): Promise<Array<string>> {
  const response = await fetch(LIST_FOLDER_URL, {
    headers: { Accept: 'application/vnd.github+json' },
  });

  if (!response.ok) {
    throw new Error(`The list folder answered ${response.status}.`);
  }

  const folder: unknown = await response.json();

  if (!Array.isArray(folder)) {
    throw new Error('The list folder answer is not an array.');
  }

  const folderUrls = folder.flatMap((file: unknown) =>
    isRecord(file) &&
    file.type === 'file' &&
    typeof file.name === 'string' &&
    file.name.endsWith('.xml') &&
    typeof file.download_url === 'string'
      ? [file.download_url]
      : [],
  );

  return [...folderUrls, ...EXTRA_LIST_URLS];
}

/**
 * Each request to a Podcast Index host names the site in its user agent. The
 * stats host refuses the default user agent of Node.
 */
async function readListPairs(
  listUrl: string,
  userAgent: string,
): Promise<Array<EntryPair>> {
  const isPodcastIndexHost = new URL(listUrl).hostname.endsWith(
    'podcastindex.org',
  );
  const response = await fetch(listUrl, {
    headers: isPodcastIndexHost ? { 'User-Agent': userAgent } : {},
  });

  if (!response.ok) {
    throw new Error(`A list answered ${response.status}.`);
  }

  const parsedFeed = parseFeed(await response.text());

  if (parsedFeed.format !== 'rss') {
    return [];
  }

  return (parsedFeed.feed.podcast?.remoteItems ?? [])
    .slice(0, MAX_LIST_ENTRIES)
    .map(({ feedGuid, itemGuid }) => toEntryPair(feedGuid, itemGuid));
}

/**
 * The malformed rule of KTD2: a `feedGuid` that is not a UUID after a trim and
 * a change to lower case, or an `itemGuid` over 512 characters, gives an empty
 * pair.
 */
function toEntryPair(feedGuid: unknown, itemGuid: unknown): EntryPair {
  const normalizedFeedGuid =
    typeof feedGuid === 'string' ? feedGuid.trim().toLowerCase() : '';
  const trimmedItemGuid =
    typeof itemGuid === 'string' && itemGuid.trim() !== ''
      ? itemGuid.trim()
      : undefined;

  if (
    !UUID_PATTERN.test(normalizedFeedGuid) ||
    (trimmedItemGuid !== undefined &&
      trimmedItemGuid.length > MAX_ITEM_GUID_LENGTH)
  ) {
    return {};
  }

  return { feedGuid: normalizedFeedGuid, itemGuid: trimmedItemGuid };
}

function readRows(answer: IndexAnswer): Array<FeedRow> {
  if (!isRecord(answer.body) || !Array.isArray(answer.body.feeds)) {
    return [];
  }

  return answer.body.feeds.flatMap((row: unknown) =>
    isRecord(row) &&
    typeof row.podcastGuid === 'string' &&
    typeof row.dead === 'number' &&
    typeof row.id === 'number'
      ? [{ dead: row.dead, id: row.id, podcastGuid: row.podcastGuid }]
      : [],
  );
}

/**
 * The episode of an `episodes/byguid` answer, or `undefined` when the answer
 * holds no episode.
 */
function readEpisode(answer: IndexAnswer): Record<string, unknown> | undefined {
  return isRecord(answer.body) &&
    isRecord(answer.body.episode) &&
    'enclosureUrl' in answer.body.episode
    ? answer.body.episode
    : undefined;
}

/**
 * For each sample pair with a live feed row: whether the call with
 * `podcastguid` and the call with `feedid` give the same episode, and whether
 * that episode names the live row.
 */
async function compareFeedIdCalls(
  client: IndexClient,
  pairs: Array<EntryPair>,
  liveRowByGuid: Map<string, FeedRow>,
) {
  const comparisons: Array<{
    byFeedIdFound: boolean;
    byPodcastGuidFound: boolean;
    episodeFeedIdIsLiveRow: boolean;
    sameEpisode: boolean;
  }> = [];

  for (const { feedGuid = '', itemGuid = '' } of pairs) {
    const row = liveRowByGuid.get(feedGuid);

    if (row === undefined) {
      continue;
    }

    const byPodcastGuid = readEpisode(
      await client.get('episodes/byguid (podcastguid)', {
        guid: itemGuid,
        podcastguid: feedGuid,
      }),
    );
    const byFeedId = readEpisode(
      await client.get('episodes/byguid (feedid)', {
        feedid: `${row.id}`,
        guid: itemGuid,
      }),
    );

    comparisons.push({
      byFeedIdFound: byFeedId !== undefined,
      byPodcastGuidFound: byPodcastGuid !== undefined,
      episodeFeedIdIsLiveRow: byPodcastGuid?.feedId === row.id,
      sameEpisode: (byPodcastGuid?.id ?? null) === (byFeedId?.id ?? null),
    });
  }

  return comparisons;
}

/**
 * The status and the shape of an answer, with no value that can hold a guid
 * or a URL.
 */
function describeAnswer({ body, status }: IndexAnswer) {
  if (!isRecord(body)) {
    return { bodyKind: Array.isArray(body) ? 'array' : typeof body, status };
  }

  return {
    bodyKeys: Object.keys(body).sort(),
    description: typeof body.description === 'string' ? body.description : '',
    episodeShape: describeValue(body.episode),
    feedsLength: Array.isArray(body.feeds) ? body.feeds.length : undefined,
    found: body.found,
    status,
    statusField: body.status,
  };
}

function describeValue(value: unknown): string {
  if (Array.isArray(value)) {
    return `array of ${value.length}`;
  }

  if (isRecord(value)) {
    return `object with ${Object.keys(value).length} keys`;
  }

  return typeof value;
}

async function readMedium(client: IndexClient, feedUrl: string) {
  const answer = await client.get('podcasts/byfeedurl', { url: feedUrl });

  return isRecord(answer.body) && isRecord(answer.body.feed)
    ? (answer.body.feed.medium ?? null)
    : `not found (status ${answer.status})`;
}

/**
 * The medium of the Wavlake album, and the disc and the track number of each
 * song from the index and from the RSS feed, in the order of the RSS feed.
 */
async function readAlbum(client: IndexClient) {
  const feedAnswer = await client.get('podcasts/byfeedurl', {
    url: WAVLAKE_ALBUM_URL,
  });
  const feed =
    isRecord(feedAnswer.body) && isRecord(feedAnswer.body.feed)
      ? feedAnswer.body.feed
      : undefined;

  if (feed === undefined || typeof feed.id !== 'number') {
    return { indexKnowsAlbum: false, status: feedAnswer.status };
  }

  const episodesAnswer = await client.get('episodes/byfeedid', {
    id: `${feed.id}`,
    max: '1000',
  });
  const indexItems =
    isRecord(episodesAnswer.body) && Array.isArray(episodesAnswer.body.items)
      ? episodesAnswer.body.items.filter(isRecord)
      : [];
  const rssResponse = await fetch(WAVLAKE_ALBUM_URL);
  const parsedFeed = parseFeed(await rssResponse.text());
  const rssItems =
    parsedFeed.format === 'rss' ? (parsedFeed.feed.items ?? []) : [];
  const songs = rssItems.map((item) => {
    const guid = item.guid?.value?.trim();
    const indexItem = indexItems.find(
      (candidate) =>
        typeof candidate.guid === 'string' && candidate.guid.trim() === guid,
    );

    return {
      indexEpisode: indexItem?.episode ?? null,
      indexSeason: indexItem?.season ?? null,
      rssEpisode: item.podcast?.episode?.number ?? item.itunes?.episode ?? null,
      rssSeason: item.podcast?.season?.number ?? item.itunes?.season ?? null,
    };
  });

  return {
    indexItems: indexItems.length,
    indexKnowsAlbum: true,
    indexOrderEpisodes: indexItems.map((item) => item.episode ?? null),
    medium: feed.medium ?? null,
    numbersAgree: songs.every(
      ({ indexEpisode, indexSeason, rssEpisode, rssSeason }) =>
        indexEpisode === rssEpisode && indexSeason === rssSeason,
    ),
    rssItems: rssItems.length,
    songs,
  };
}

function countList(name: string, pairs: Array<EntryPair>) {
  return {
    distinctPairs: uniquePairs(pairs).length,
    emptyPairs: pairs.filter(({ feedGuid }) => feedGuid === undefined).length,
    entries: pairs.length,
    name,
    showEntries: pairs.filter(
      ({ feedGuid, itemGuid }) =>
        feedGuid !== undefined && itemGuid === undefined,
    ).length,
  };
}

function sumCounts(listCounts: Array<ReturnType<typeof countList>>) {
  return listCounts.reduce(
    (total, counts) => ({
      distinctPairs: total.distinctPairs + counts.distinctPairs,
      emptyPairs: total.emptyPairs + counts.emptyPairs,
      entries: total.entries + counts.entries,
      largestList: Math.max(total.largestList, counts.entries),
      lists: total.lists + 1,
      showEntries: total.showEntries + counts.showEntries,
    }),
    {
      distinctPairs: 0,
      emptyPairs: 0,
      entries: 0,
      largestList: 0,
      lists: 0,
      showEntries: 0,
    },
  );
}

function uniqueValues(values: Array<string>): Array<string> {
  return Array.from(new Set(values));
}

function uniquePairs(pairs: Array<EntryPair>): Array<EntryPair> {
  const pairByKey = new Map<string, EntryPair>();

  pairs.forEach((pair) => {
    pairByKey.set(JSON.stringify([pair.feedGuid, pair.itemGuid]), pair);
  });

  return Array.from(pairByKey.values());
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

main().catch((error: unknown) => {
  process.exitCode = 1;
  process.stderr.write(
    `${error instanceof Error ? error.message : String(error)}\n`,
  );
});
