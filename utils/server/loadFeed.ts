import 'server-only';

import { captureMessage } from '@sentry/nextjs';
import { cache } from 'react';

import {
  episodeByGuid,
  episodesByFeedId,
  type PodcastIndexConfig,
} from '@atdrago/podcast-index';
import type { FeedList } from 'types/ListEntry';
import type { PodcastEpisode, PodcastFeed } from 'types/PodcastFeed';
import { sortByTrackOrder } from 'utils/albumTrackOrder';
import { decodeBase64UrlSegment, decodeFeedUrlSegment } from 'utils/base64Url';
import { isPrivateFeedUrl } from 'utils/isPrivateFeedUrl';
import { FeedUnavailableError } from 'utils/server/FeedUnavailableError';
import { computeListRevision } from 'utils/server/listEntries';
import {
  mapPodcastIndexEpisode,
  mapPodcastIndexFeed,
} from 'utils/server/mapPodcastIndexFeed';
import { parseRssFeed } from 'utils/server/parseRssFeed';
import {
  createPodcastIndexConfig,
  fetchPodcastIndexFeedByUrl,
  isRecord,
  isSuccess,
  logPodcastIndexFailure,
} from 'utils/server/podcastIndex';
import {
  isPodcastIndexPaused,
  pausePodcastIndexAfterRateLimit,
} from 'utils/server/podcastIndexPause';
import {
  safeFetchFeed,
  type SafeFetchFailure,
} from 'utils/server/safeFetchFeed';

type FeedSource = 'podcastIndex' | 'rss';

interface LoadedFeed {
  feed: PodcastFeed;
  isPrivate: boolean;
  kind: 'found';
  source: FeedSource;
}

interface NotFound {
  kind: 'not_found';
}

type LoadShowResult =
  | (LoadedFeed & {
      episodes: Array<PodcastEpisode>;
      /** Present exactly when the kind of the feed is `list`. */
      list?: FeedList;
    })
  | NotFound;

type LoadEpisodeResult = (LoadedFeed & { episode: PodcastEpisode }) | NotFound;

type ParsedRssFeed = Extract<ReturnType<typeof parseRssFeed>, { kind: 'feed' }>;

const NOT_FOUND: NotFound = { kind: 'not_found' };
// The limit of KTD11, the same as the limit of `max` in the API document.
const ALBUM_SONG_LIMIT = 1000;
const RSS_SHOW_EPISODE_LIMIT = 100;
const TRANSIENT_FEED_STATUSES = new Set([408, 429]);

/**
 * Loads a show page from the `/feeds/<feed>` segment. A transient RSS failure
 * throws `FeedUnavailableError`, unless the songs of an album come from
 * Podcast Index in its place. Any other miss gives the `not_found` result.
 *
 * A list feed takes the RSS path, because only the RSS feed holds its entries
 * (KTD3). An album also takes the RSS path, because Podcast Index gives no
 * track numbers for its songs (U1). When the loader reads the RSS feed, the
 * medium of the RSS feed decides the kind. Some hosts refuse the RSS request
 * of the server, for example with a bot challenge, and a host can time out or
 * fail. When the server cannot read the RSS feed of a feed that Podcast Index
 * knows as an album, the songs come from Podcast Index.
 *
 * An album gives up to 1,000 songs in Track order (KTD11). A standard show
 * gives its newest 100 episodes.
 *
 * During the pause after a 429 answer, the loader sends no Podcast Index call
 * and reads the RSS feed.
 */
export const loadShow = cache(
  async (feedUrlBase64: string): Promise<LoadShowResult> => {
    const feedUrl = decodeLoadableFeedUrl(feedUrlBase64);

    if (feedUrl === null) {
      return NOT_FOUND;
    }

    const isPrivate = isPrivateFeedUrl(feedUrl);
    const config = isPrivate ? undefined : createPodcastIndexConfig();
    const podcastIndexFeed =
      config === undefined
        ? undefined
        : await fetchPodcastIndexFeed(feedUrl, config);

    if (
      config !== undefined &&
      podcastIndexFeed !== undefined &&
      podcastIndexFeed.mediumKind === 'standard'
    ) {
      const episodes = await fetchPodcastIndexEpisodes(
        podcastIndexFeed,
        config,
      );

      if (episodes !== undefined) {
        return {
          episodes,
          feed: podcastIndexFeed,
          isPrivate,
          kind: 'found',
          source: 'podcastIndex',
        };
      }
    }

    const rssFeed = await readRssFeedOrLoadAlbum(
      feedUrl,
      config !== undefined && podcastIndexFeed?.mediumKind === 'music'
        ? () => loadAlbumFromPodcastIndex(podcastIndexFeed, config, isPrivate)
        : undefined,
    );

    if (rssFeed.kind !== 'feed') {
      return rssFeed;
    }

    const feed = {
      ...rssFeed.feed,
      podcastIndexId: podcastIndexFeed?.podcastIndexId,
    };

    if (feed.mediumKind === 'list') {
      return {
        episodes: [],
        feed,
        isPrivate,
        kind: 'found',
        list: {
          pairs: rssFeed.listPairs,
          revision: computeListRevision(rssFeed.listPairs),
        },
        source: 'rss',
      };
    }

    return {
      episodes:
        feed.mediumKind === 'music'
          ? sortByTrackOrder(rssFeed.episodes).slice(0, ALBUM_SONG_LIMIT)
          : rssFeed.episodes
              .toSorted(
                (left, right) =>
                  (right.datePublished ?? 0) - (left.datePublished ?? 0),
              )
              .slice(0, RSS_SHOW_EPISODE_LIMIT),
      feed,
      isPrivate,
      kind: 'found',
      source: 'rss',
    };
  },
);

/**
 * Loads an episode page from the `/feeds/<feed>/episodes/<episode>` segments.
 * The RSS fallback searches every episode of the feed, not only the 100
 * newest.
 *
 * A song of an album takes the RSS path, and the song page shows "Track 3"
 * (R19). Podcast Index reads only `itunes:episode`, so it gives no track number
 * for a song with only `podcast:episode` (U1).
 *
 * During the pause after a 429 answer, the loader sends no Podcast Index call
 * and reads the RSS feed.
 */
export const loadEpisode = cache(
  async (
    feedUrlBase64: string,
    guidBase64: string,
  ): Promise<LoadEpisodeResult> => {
    const feedUrl = decodeLoadableFeedUrl(feedUrlBase64);
    const identity = decodeBase64UrlSegment(guidBase64);

    // An identity is trimmed and not empty, so no episode matches any other
    // value.
    if (feedUrl === null || identity === null || !isIdentity(identity)) {
      return NOT_FOUND;
    }

    const isPrivate = isPrivateFeedUrl(feedUrl);
    const config = isPrivate ? undefined : createPodcastIndexConfig();
    const podcastIndexFeed =
      config === undefined
        ? undefined
        : await fetchPodcastIndexFeed(feedUrl, config);

    if (
      config !== undefined &&
      podcastIndexFeed !== undefined &&
      podcastIndexFeed.mediumKind !== 'music'
    ) {
      const episode = await fetchPodcastIndexEpisode(
        identity,
        podcastIndexFeed,
        config,
      );

      if (episode !== undefined) {
        return {
          episode,
          feed: podcastIndexFeed,
          isPrivate,
          kind: 'found',
          source: 'podcastIndex',
        };
      }
    }

    const rssFeed = await readRssFeedOrLoadAlbum(
      feedUrl,
      config !== undefined && podcastIndexFeed?.mediumKind === 'music'
        ? () =>
            loadSongFromPodcastIndex(
              identity,
              podcastIndexFeed,
              config,
              isPrivate,
            )
        : undefined,
    );

    if (rssFeed.kind !== 'feed') {
      return rssFeed;
    }

    const episode = rssFeed.episodes.find(
      (candidate) => candidate.identity === identity,
    );

    if (episode === undefined) {
      return NOT_FOUND;
    }

    return {
      episode,
      feed: {
        ...rssFeed.feed,
        podcastIndexId: podcastIndexFeed?.podcastIndexId,
      },
      isPrivate,
      kind: 'found',
      source: 'rss',
    };
  },
);

/**
 * The feed URL of a segment, or `null` for a segment that does not decode, and
 * for a URL with a user name or a password. Such a URL must not reach Podcast
 * Index, and the feed guard blocks it too.
 */
function decodeLoadableFeedUrl(feedUrlBase64: string): string | null {
  const feedUrl = decodeFeedUrlSegment(feedUrlBase64);

  if (feedUrl === null) {
    return null;
  }

  const { password, username } = new URL(feedUrl);

  return username === '' && password === '' ? feedUrl : null;
}

function isIdentity(value: string): boolean {
  return value !== '' && value.trim() === value;
}

async function fetchPodcastIndexFeed(
  feedUrl: string,
  config: PodcastIndexConfig,
): Promise<PodcastFeed | undefined> {
  if (isPodcastIndexPaused()) {
    return undefined;
  }

  try {
    const podcastIndexFeed = await fetchPodcastIndexFeedByUrl(feedUrl, config);

    return podcastIndexFeed === undefined
      ? undefined
      : mapPodcastIndexFeed(podcastIndexFeed, feedUrl);
  } catch (error) {
    pausePodcastIndexAfterRateLimit(error);
    logPodcastIndexFailure('podcasts/byfeedurl', error);

    return undefined;
  }
}

/**
 * The newest 100 episodes, or `undefined` when the list fails or is empty. An
 * empty list can mean that Podcast Index did not crawl the feed yet, so the
 * RSS feed gives a better page.
 */
async function fetchPodcastIndexEpisodes(
  feed: PodcastFeed,
  config: PodcastIndexConfig,
  options: Parameters<typeof episodesByFeedId>[1] = {},
): Promise<Array<PodcastEpisode> | undefined> {
  if (feed.podcastIndexId === undefined || isPodcastIndexPaused()) {
    return undefined;
  }

  try {
    const response = await episodesByFeedId(
      `${feed.podcastIndexId}`,
      options,
      config,
    );
    const untypedResponse: unknown = response;

    if (!isSuccess(untypedResponse) || !Array.isArray(untypedResponse.items)) {
      return undefined;
    }

    const seenIdentities = new Set<string>();
    // The first episode of each identity wins, the same as in the RSS parser.
    // Two episodes with one identity have one path, and they give duplicate
    // React keys in the episode list.
    const episodes = response.items.flatMap((item) => {
      const episode = mapPodcastIndexEpisode(item, feed);

      if (episode === undefined || seenIdentities.has(episode.identity)) {
        return [];
      }

      seenIdentities.add(episode.identity);

      return [episode];
    });

    return episodes.length > 0 ? episodes : undefined;
  } catch (error) {
    pausePodcastIndexAfterRateLimit(error);
    logPodcastIndexFailure('episodes/byfeedid', error);

    return undefined;
  }
}

async function fetchPodcastIndexEpisode(
  identity: string,
  feed: PodcastFeed,
  config: PodcastIndexConfig,
): Promise<PodcastEpisode | undefined> {
  if (isPodcastIndexPaused()) {
    return undefined;
  }

  try {
    const response = await episodeByGuid(identity, feed.url, config);
    const untypedResponse: unknown = response;

    // An episode that Podcast Index does not know is `[]`. An episode with
    // another identity must not show on this path.
    if (!isSuccess(untypedResponse) || !isRecord(untypedResponse.episode)) {
      return undefined;
    }

    const episode = mapPodcastIndexEpisode(response.episode, feed);

    return episode?.identity === identity ? episode : undefined;
  } catch (error) {
    pausePodcastIndexAfterRateLimit(error);
    logPodcastIndexFailure('episodes/byguid', error);

    return undefined;
  }
}

/**
 * The songs of an album whose RSS feed the server cannot read, from Podcast
 * Index. Podcast Index reads only `itunes:episode`, so a song with only
 * `podcast:episode` has no track number (U1). The answer has no feed order, so
 * the songs with no track number go oldest first (KTD11). This is a guess that
 * fits Wavlake: this path exists because Wavlake refuses the server, and a
 * Wavlake song has only `podcast:episode` and gives track 1 the oldest date.
 */
async function loadAlbumFromPodcastIndex(
  feed: PodcastFeed,
  config: PodcastIndexConfig,
  isPrivate: boolean,
): Promise<LoadShowResult> {
  const episodes = await fetchPodcastIndexEpisodes(feed, config, {
    max: ALBUM_SONG_LIMIT,
  });

  if (episodes === undefined) {
    return NOT_FOUND;
  }

  logAlbumRssFallback('show', feed);

  const oldestFirst = episodes.toSorted(
    (left, right) => (left.datePublished ?? 0) - (right.datePublished ?? 0),
  );

  return {
    episodes: sortByTrackOrder(oldestFirst).slice(0, ALBUM_SONG_LIMIT),
    feed,
    isPrivate,
    kind: 'found',
    source: 'podcastIndex',
  };
}

/** The song of an album whose RSS feed the server cannot read, from Podcast Index. */
async function loadSongFromPodcastIndex(
  identity: string,
  feed: PodcastFeed,
  config: PodcastIndexConfig,
  isPrivate: boolean,
): Promise<LoadEpisodeResult> {
  const episode = await fetchPodcastIndexEpisode(identity, feed, config);

  if (episode === undefined) {
    return NOT_FOUND;
  }

  logAlbumRssFallback('episode', feed);

  return { episode, feed, isPrivate, kind: 'found', source: 'podcastIndex' };
}

// The guard logs the failure of the RSS read. This event records that a page
// shows the data of Podcast Index in its place. It holds no feed URL.
function logAlbumRssFallback(
  loader: 'episode' | 'show',
  { podcastIndexId }: Pick<PodcastFeed, 'podcastIndexId'>,
): void {
  captureMessage('album_rss_fallback_to_podcast_index', {
    extra: { loader, podcastIndexId },
    level: 'warning',
  });
}

/**
 * Reads the RSS feed of a page. When the read fails and `loadAlbum` exists,
 * the page comes from Podcast Index (KTD11). The fallback also applies to a
 * transient failure, because an album in publish-date order is better than an
 * error page. When Podcast Index has no answer, the transient failure throws.
 */
async function readRssFeedOrLoadAlbum<
  TAlbumResult extends LoadEpisodeResult | LoadShowResult,
>(
  feedUrl: string,
  loadAlbum: (() => Promise<TAlbumResult>) | undefined,
): Promise<TAlbumResult | NotFound | ParsedRssFeed> {
  let rssFeed: ParsedRssFeed | undefined;

  try {
    rssFeed = await readRssFeed(feedUrl);
  } catch (error) {
    if (!(error instanceof FeedUnavailableError) || loadAlbum === undefined) {
      throw error;
    }

    const albumResult = await loadAlbum();

    if (albumResult.kind === 'not_found') {
      throw error;
    }

    return albumResult;
  }

  if (rssFeed !== undefined) {
    return rssFeed;
  }

  return loadAlbum === undefined ? NOT_FOUND : await loadAlbum();
}

/**
 * Reads and parses the RSS feed. Returns `undefined` for a miss that the page
 * shows as not-found, and throws `FeedUnavailableError` for a transient
 * failure. The guard and the parser log their own failures.
 */
async function readRssFeed(
  feedUrl: string,
): Promise<ParsedRssFeed | undefined> {
  const fetchResult = await safeFetchFeed(feedUrl);

  if (fetchResult.kind === 'error') {
    const transientReason = toTransientReason(fetchResult);

    if (transientReason !== undefined) {
      throw new FeedUnavailableError(transientReason);
    }

    return undefined;
  }

  const parseResult = parseRssFeed(fetchResult.body, feedUrl);

  return parseResult.kind === 'feed' ? parseResult : undefined;
}

function toTransientReason({
  reason,
  status,
}: SafeFetchFailure): FeedUnavailableError['reason'] | undefined {
  switch (reason) {
    case 'network':
    case 'timeout':
    case 'too_large':
      return reason;
    case 'http_status':
      return status !== undefined &&
        (status >= 500 || TRANSIENT_FEED_STATUSES.has(status))
        ? reason
        : undefined;
    default:
      return undefined;
  }
}
