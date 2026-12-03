import 'server-only';

import { createHash } from 'node:crypto';

import { captureMessage } from '@sentry/nextjs';
import { unstable_cache } from 'next/cache';

import {
  episodeByFeedGuid,
  NetworkError,
  type PodcastIndexConfig,
  podcastsBatchByGuid,
  type PodcastsBatchByGuidResponse,
} from '@atdrago/podcast-index';
import type {
  ListEntryAnswer,
  ListEntryEpisode,
  ListEntryPair,
  ListEntryShow,
} from 'types/ListEntry';
import { normalizeFeedUrl } from 'utils/normalizeFeedUrl';
import {
  mapPodcastIndexEpisode,
  mapPodcastIndexFeed,
} from 'utils/server/mapPodcastIndexFeed';
import {
  createPodcastIndexConfig,
  isRecord,
  isSuccess,
  logPodcastIndexFailure,
} from 'utils/server/podcastIndex';
import { toHttpUrl } from 'utils/toHttpUrl';

type PodcastIndexEndpoint = Parameters<typeof logPodcastIndexFailure>[0];

type FeedRows = PodcastsBatchByGuidResponse['feeds'];

interface LiveFeed {
  feedId: number;
  show: ListEntryShow;
}

interface Slots {
  /** Gives `false` when the signal aborts before a slot is free. */
  acquire: (signal: AbortSignal) => Promise<boolean>;
  release: () => void;
}

/** The state of one call of `resolveListEntries`. */
interface EntryLookup {
  callSlots: Slots;
  config: PodcastIndexConfig;
  /** The time of the time limit, in milliseconds since the epoch. */
  deadline: number;
  /** The endpoints and failures that this call logged one time. */
  loggedFailures: Set<string>;
  /** Aborts at the time limit. */
  signal: AbortSignal;
  utcDate: string;
}

const RETRY: ListEntryAnswer = { state: 'retry' };
const UNAVAILABLE: ListEntryAnswer = { state: 'unavailable' };

const TIME_LIMIT_MILLISECONDS = 8_000;
const CALL_SLOT_COUNT = 8;
const INSTANCE_SLOT_COUNT = 16;
const PACE_INTERVAL_MILLISECONDS = 200;
const DEFAULT_RATE_LIMIT_PAUSE_SECONDS = 60;
const MAX_RATE_LIMIT_PAUSE_SECONDS = 3_600;
const TOO_MANY_REQUESTS_STATUS = 429;
const ONE_DAY_SECONDS = 86_400;

// The slots, the pace, and the pause hold for one server instance only
// (KTD7). The show loader and the episode loader do not use them.
const instanceSlots = createSlots(INSTANCE_SLOT_COUNT);
// U1 found that a burst of calls makes Podcast Index block the IP address of
// the server for up to one hour, with no warning before the block. Thus, the
// instance sends at most one call each 200 ms.
let nextTurnTime = 0;
let pausedUntilTime = 0;

/**
 * The cached function throws this error for a miss and for a failure, so the
 * cache keeps neither. The message is fixed, and the error holds no guid and
 * no URL.
 */
class EpisodeLookupError extends Error {
  name = 'EpisodeLookupError';

  constructor(public readonly state: 'retry' | 'unavailable') {
    super(
      state === 'retry'
        ? 'The episode lookup failed.'
        : 'Podcast Index holds no episode for the entry.',
    );
  }
}

/**
 * Gives one answer for each pair, at the position of the pair (KTD5). One feed
 * call asks for the feed guids of the pairs. Then one episode call asks for
 * each entry whose feed has one live row. The cache of KTD6 keeps each found
 * episode for its UTC day, and a cache hit sends no call.
 *
 * The off switch, missing credentials, a failed call, the time limit of 8
 * seconds, and the pause after a 429 answer give `retry`. The route sends at
 * most 25 pairs.
 */
export async function resolveListEntries(
  pairs: ReadonlyArray<ListEntryPair>,
): Promise<Array<ListEntryAnswer>> {
  if (process.env.DISABLE_LIST_ENTRY_LOOKUP === 'true') {
    return pairs.map(() => RETRY);
  }

  const config = createPodcastIndexConfig();

  if (config === undefined) {
    return pairs.map(() => RETRY);
  }

  const deadline = Date.now() + TIME_LIMIT_MILLISECONDS;
  const timeLimit = new AbortController();
  // A call that is in flight at the time limit can answer later. The race
  // keeps that late answer out of the result.
  const timeLimitAnswer = new Promise<ListEntryAnswer>((resolve) => {
    timeLimit.signal.addEventListener('abort', () => resolve(RETRY), {
      once: true,
    });
  });
  const timer = setTimeout(() => {
    captureMessage('list_entry_lookup_timed_out', {
      extra: {
        pairCount: pairs.length,
        timeLimitMilliseconds: TIME_LIMIT_MILLISECONDS,
      },
      level: 'warning',
    });
    timeLimit.abort();
  }, TIME_LIMIT_MILLISECONDS);
  const lookup: EntryLookup = {
    callSlots: createSlots(CALL_SLOT_COUNT),
    config,
    deadline,
    loggedFailures: new Set(),
    signal: timeLimit.signal,
    utcDate: new Date().toISOString().slice(0, 10),
  };
  const feedGuids = Array.from(
    new Set(
      pairs.flatMap(({ feedGuid }) =>
        feedGuid === undefined ? [] : [feedGuid],
      ),
    ),
  );
  const feedRowsPromise: Promise<FeedRows | undefined> =
    feedGuids.length === 0
      ? Promise.resolve([])
      : fetchFeedRows(feedGuids, lookup);
  const answerByPairKey = new Map<string, Promise<ListEntryAnswer>>();
  const answerPromises = pairs.map((pair) => {
    const pairKey = JSON.stringify([
      pair.feedGuid ?? null,
      pair.itemGuid ?? null,
    ]);
    let answerPromise = answerByPairKey.get(pairKey);

    if (answerPromise === undefined) {
      answerPromise = resolvePair(pair, feedRowsPromise, lookup);
      answerByPairKey.set(pairKey, answerPromise);
    }

    return Promise.race([answerPromise, timeLimitAnswer]);
  });

  try {
    return await Promise.all(answerPromises);
  } finally {
    clearTimeout(timer);
  }
}

async function resolvePair(
  { feedGuid, itemGuid }: ListEntryPair,
  feedRowsPromise: Promise<FeedRows | undefined>,
  lookup: EntryLookup,
): Promise<ListEntryAnswer> {
  if (feedGuid === undefined) {
    return UNAVAILABLE;
  }

  const feedRows = await feedRowsPromise;

  if (feedRows === undefined || lookup.signal.aborted) {
    return RETRY;
  }

  const liveFeed = findLiveFeed(feedRows, feedGuid);

  if (liveFeed === undefined) {
    return UNAVAILABLE;
  }

  if (itemGuid === undefined) {
    return { show: liveFeed.show, state: 'show' };
  }

  return lookUpEpisode(feedGuid, itemGuid, liveFeed, lookup);
}

/**
 * The rows of the feed call, or `undefined` for a failure. A body with
 * `status: "false"` and no `feeds` means that the index knows none of the
 * guids (U1).
 */
async function fetchFeedRows(
  feedGuids: ReadonlyArray<string>,
  lookup: EntryLookup,
): Promise<FeedRows | undefined> {
  const response = await callPodcastIndex(
    'podcasts/batch/byguid',
    () => podcastsBatchByGuid(feedGuids, lookup.config),
    lookup,
  );

  if (response === undefined) {
    return undefined;
  }

  const untypedResponse: unknown = response;

  if (isRecord(untypedResponse) && Array.isArray(untypedResponse.feeds)) {
    return response.feeds;
  }

  if (
    isRecord(untypedResponse) &&
    untypedResponse.status === 'false' &&
    !('feeds' in untypedResponse)
  ) {
    return [];
  }

  logInvalidShape('podcasts/batch/byguid', lookup);

  return undefined;
}

/**
 * The feed of a guid is its one row with a `dead` of 0 (KTD5). No such row,
 * two such rows, or a row URL that is not an `http` or `https` URL gives no
 * feed.
 */
function findLiveFeed(
  feedRows: FeedRows,
  feedGuid: string,
): LiveFeed | undefined {
  const liveRows = feedRows.filter((feedRow) => {
    const untypedRow: unknown = feedRow;

    // A UUID ignores case, and the guid of a pair is in lower case.
    return (
      isRecord(untypedRow) &&
      typeof untypedRow.podcastGuid === 'string' &&
      untypedRow.podcastGuid.toLowerCase() === feedGuid &&
      untypedRow.dead === 0
    );
  });

  if (liveRows.length !== 1) {
    return undefined;
  }

  const [liveRow] = liveRows;
  const untypedFeedId: unknown = liveRow.id;
  const untypedUrl: unknown = liveRow.url;
  const feedUrl =
    typeof untypedUrl === 'string'
      ? toHttpUrl(normalizeFeedUrl(untypedUrl))
      : undefined;

  if (feedUrl === undefined || typeof untypedFeedId !== 'number') {
    return undefined;
  }

  const { author, image, mediumKind, title, url } = mapPodcastIndexFeed(
    liveRow,
    feedUrl,
  );

  return {
    feedId: untypedFeedId,
    show: { author, image, mediumKind, title, url },
  };
}

async function lookUpEpisode(
  feedGuid: string,
  itemGuid: string,
  liveFeed: LiveFeed,
  lookup: EntryLookup,
): Promise<ListEntryAnswer> {
  // The key holds no guid. A value lives at most to the end of its UTC day,
  // because a new day gives a new key (R23).
  const pairHash = createHash('sha256')
    .update(JSON.stringify([feedGuid, itemGuid]))
    .digest('hex');
  // TODO: Move to `'use cache: remote'` when the app turns on
  // `cacheComponents` (KTD6).
  const fetchCachedEpisode = unstable_cache(
    () => fetchEpisode(itemGuid, liveFeed, lookup),
    [pairHash, lookup.utcDate],
    { revalidate: ONE_DAY_SECONDS },
  );

  try {
    return { episode: await fetchCachedEpisode(), state: 'episode' };
  } catch (error) {
    if (error instanceof EpisodeLookupError) {
      return error.state === 'unavailable' ? UNAVAILABLE : RETRY;
    }

    // Only the cache can throw another error. The event holds only the name
    // of the error, because the message can hold the cache key.
    if (isFirstFailure('cache', lookup)) {
      captureMessage('list_entry_lookup_failed', {
        extra: { errorName: error instanceof Error ? error.name : 'unknown' },
        level: 'error',
      });
    }

    return RETRY;
  }
}

/**
 * The cached function of KTD6. It asks with the `feedid` of the live row, so
 * the answer names an episode of that row.
 */
async function fetchEpisode(
  itemGuid: string,
  liveFeed: LiveFeed,
  lookup: EntryLookup,
): Promise<ListEntryEpisode> {
  const response = await callPodcastIndex(
    'episodes/byguid',
    () =>
      episodeByFeedGuid(itemGuid, { feedId: liveFeed.feedId }, lookup.config),
    lookup,
  );

  if (response === undefined) {
    throw new EpisodeLookupError('retry');
  }

  const untypedResponse: unknown = response;

  if (!isRecord(untypedResponse) || !('episode' in untypedResponse)) {
    logInvalidShape('episodes/byguid', lookup);

    throw new EpisodeLookupError('retry');
  }

  // An item that the index does not know is `episode: []` (U1).
  if (
    !isSuccess(untypedResponse) ||
    !isRecord(untypedResponse.episode) ||
    !('enclosureUrl' in untypedResponse.episode) ||
    untypedResponse.episode.feedId !== liveFeed.feedId
  ) {
    throw new EpisodeLookupError('unavailable');
  }

  const episode = mapPodcastIndexEpisode(response.episode, liveFeed.show);

  if (episode?.identity !== itemGuid) {
    throw new EpisodeLookupError('unavailable');
  }

  return toListEntryEpisode(episode);
}

// The route sends each answer to the browser, so an answer keeps only the
// fields of a row and of the start of play.
function toListEntryEpisode({
  chaptersUrl,
  datePublished,
  duration,
  enclosureType,
  enclosureUrl,
  episodeType,
  explicit,
  feedAuthor,
  feedImage,
  feedMediumKind,
  feedTitle,
  feedUrl,
  identity,
  image,
  title,
}: ListEntryEpisode): ListEntryEpisode {
  return {
    chaptersUrl,
    datePublished,
    duration,
    enclosureType,
    enclosureUrl,
    episodeType,
    explicit,
    feedAuthor,
    feedImage,
    feedMediumKind,
    feedTitle,
    feedUrl,
    identity,
    image,
    title,
  };
}

/**
 * Sends one index call inside the slots, the pace, and the pause of KTD7.
 * Gives `undefined` when the call fails, or when the time limit or the pause
 * stops the call before its request.
 */
async function callPodcastIndex<TResponse>(
  endpoint: PodcastIndexEndpoint,
  call: () => Promise<TResponse>,
  lookup: EntryLookup,
): Promise<TResponse | undefined> {
  const { callSlots, deadline, signal } = lookup;

  if (isPaused() || !(await callSlots.acquire(signal))) {
    return undefined;
  }

  try {
    if (!(await instanceSlots.acquire(signal))) {
      return undefined;
    }

    try {
      // A pause can start while the call waits for its turn.
      if (!(await waitForTurn({ deadline, signal })) || isPaused()) {
        return undefined;
      }

      return await call();
    } catch (error) {
      if (
        error instanceof NetworkError &&
        error.status === TOO_MANY_REQUESTS_STATUS
      ) {
        const pauseSeconds = Math.min(
          error.retryAfterSeconds ?? DEFAULT_RATE_LIMIT_PAUSE_SECONDS,
          MAX_RATE_LIMIT_PAUSE_SECONDS,
        );

        pausedUntilTime = Math.max(
          pausedUntilTime,
          Date.now() + pauseSeconds * 1_000,
        );
      }

      if (isFirstFailure(endpoint, lookup)) {
        logPodcastIndexFailure(endpoint, error);
      }

      return undefined;
    } finally {
      instanceSlots.release();
    }
  } finally {
    callSlots.release();
  }
}

function isPaused(): boolean {
  return Date.now() < pausedUntilTime;
}

/**
 * Waits for the next free turn of the pace. Gives `false` when the time limit
 * passes first. A cache hit sends no call, so it takes no turn.
 */
function waitForTurn({
  deadline,
  signal,
}: Pick<EntryLookup, 'deadline' | 'signal'>): Promise<boolean> {
  const now = Date.now();
  const turnTime = Math.max(now, nextTurnTime);

  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve(false);

      return;
    }

    // A turn at or after the time limit can send no call. The call waits for
    // the time limit and takes no turn, so the next lookup does not wait
    // behind a turn that no call uses.
    if (turnTime >= deadline) {
      signal.addEventListener('abort', () => resolve(false), { once: true });

      return;
    }

    nextTurnTime = turnTime + PACE_INTERVAL_MILLISECONDS;

    if (turnTime === now) {
      resolve(true);

      return;
    }

    const handleAbort = () => {
      clearTimeout(timer);
      resolve(false);
    };

    const timer = setTimeout(() => {
      signal.removeEventListener('abort', handleAbort);
      resolve(true);
    }, turnTime - now);

    signal.addEventListener('abort', handleAbort, { once: true });
  });
}

/**
 * A counting semaphore. A freed slot goes to the waiter that waited longest.
 */
function createSlots(slotCount: number): Slots {
  let freeSlotCount = slotCount;
  const waiters = new Array<() => void>();

  return {
    acquire: (signal) =>
      new Promise((resolve) => {
        if (signal.aborted) {
          resolve(false);

          return;
        }

        if (freeSlotCount > 0) {
          freeSlotCount -= 1;
          resolve(true);

          return;
        }

        const handleAbort = () => {
          waiters.splice(waiters.indexOf(grantSlot), 1);
          resolve(false);
        };

        const grantSlot = () => {
          signal.removeEventListener('abort', handleAbort);
          resolve(true);
        };

        waiters.push(grantSlot);
        signal.addEventListener('abort', handleAbort, { once: true });
      }),
    release: () => {
      const nextWaiter = waiters.shift();

      if (nextWaiter === undefined) {
        freeSlotCount += 1;
      } else {
        nextWaiter();
      }
    },
  };
}

function isFirstFailure(failureKey: string, lookup: EntryLookup): boolean {
  if (lookup.loggedFailures.has(failureKey)) {
    return false;
  }

  lookup.loggedFailures.add(failureKey);

  return true;
}

function logInvalidShape(
  endpoint: PodcastIndexEndpoint,
  lookup: EntryLookup,
): void {
  if (isFirstFailure(endpoint, lookup)) {
    captureMessage('podcast_index_unavailable', {
      extra: { endpoint, reason: 'invalid_shape', source: 'podcastIndex' },
      level: 'warning',
    });
  }
}
