import { captureMessage } from '@sentry/nextjs';
import { NextRequest, NextResponse } from 'next/server';

import type { PodcastEpisode } from 'types/PodcastFeed';
import type { PlayOrderSource, PlayOrderTrack } from 'types/PlayOrderSource';
import { encodeBase64Url } from 'utils/base64Url';
import { isPrivateFeedUrl } from 'utils/isPrivateFeedUrl';
import { FeedUnavailableError } from 'utils/server/FeedUnavailableError';
import { loadShow } from 'utils/server/loadFeed';

import {
  GUARD_FAILURE_STATUSES,
  PRIVATE_CACHE_CONTROL,
  PUBLIC_CACHE_CONTROL,
} from '../proxyResponse';

type FeedErrorCode =
  | FeedUnavailableError['reason']
  | 'load_failed'
  | 'missing_url'
  | 'not_found';

interface FeedErrorResponse {
  error: { code: FeedErrorCode };
}

type LoadShowResult = Awaited<ReturnType<typeof loadShow>>;

/**
 * Answers the source of a Play order for the feed in the `url` parameter
 * (KTD21). The show loader reads the feed, so a Private URL sends no request
 * to Podcast Index. The events of the route never hold the feed URL, because
 * a Private URL holds a member token.
 */
// eslint-disable-next-line @typescript-eslint/naming-convention -- Next.js routes a request by the name of the HTTP method.
export async function GET(
  request: NextRequest,
): Promise<NextResponse<FeedErrorResponse | PlayOrderSource>> {
  const feedUrl = request.nextUrl.searchParams.get('url');

  if (!feedUrl) {
    return createErrorResponse('missing_url', 400);
  }

  // The request URL holds the feed URL, and a Private URL can hold a member
  // token. Thus, no shared cache keeps such an answer.
  const isPrivateFeed = isPrivateFeedUrl(feedUrl);
  const errorHeaders = isPrivateFeed
    ? { 'Cache-Control': PRIVATE_CACHE_CONTROL }
    : undefined;
  let result: LoadShowResult;

  try {
    result = await loadShow(encodeBase64Url(feedUrl));
  } catch (error) {
    if (error instanceof FeedUnavailableError) {
      captureMessage('feed_route_feed_unavailable', {
        extra: { reason: error.reason },
        level: 'warning',
      });

      return createErrorResponse(
        error.reason,
        GUARD_FAILURE_STATUSES[error.reason],
        errorHeaders,
      );
    }

    // The message of an error can quote the feed URL, so the event holds
    // only the name of the error.
    captureMessage('feed_route_failed', {
      extra: { errorName: error instanceof Error ? error.name : typeof error },
      level: 'error',
    });

    return createErrorResponse('load_failed', 500, errorHeaders);
  }

  if (result.kind === 'not_found') {
    return createErrorResponse('not_found', 404, errorHeaders);
  }

  const playOrderSource = toPlayOrderSource(result);

  return NextResponse.json(playOrderSource, {
    headers: {
      'Cache-Control': isPrivateFeed
        ? PRIVATE_CACHE_CONTROL
        : PUBLIC_CACHE_CONTROL,
    },
    status: 200,
  });
}

function createErrorResponse(
  code: FeedErrorCode,
  status: number,
  headers?: Record<string, string>,
): NextResponse<FeedErrorResponse> {
  return NextResponse.json({ error: { code } }, { headers, status });
}

/**
 * The source of a Play order of the feed: the songs of an album in Track
 * order, or the pairs and the revision of a list feed (KTD21).
 */
function toPlayOrderSource(
  result: Extract<LoadShowResult, { kind: 'found' }>,
): PlayOrderSource {
  if (result.list !== undefined) {
    return {
      entries: result.list.pairs,
      isMusicList: result.feed.isMusicList,
      kind: 'list',
      revision: result.list.revision,
    };
  }

  return result.feed.mediumKind === 'music'
    ? { kind: 'album', tracks: result.episodes.map(toPlayOrderTrack) }
    : { kind: 'none' };
}

/**
 * Copies only the fields of a track, so the answer holds no description, no
 * person, and no transcript of a song.
 */
function toPlayOrderTrack(episode: PodcastEpisode): PlayOrderTrack {
  return {
    chaptersUrl: episode.chaptersUrl,
    datePublished: episode.datePublished,
    enclosureType: episode.enclosureType,
    enclosureUrl: episode.enclosureUrl,
    episodeNumber: episode.episodeNumber,
    feedAuthor: episode.feedAuthor,
    feedImage: episode.feedImage,
    feedMediumKind: episode.feedMediumKind,
    feedTitle: episode.feedTitle,
    feedUrl: episode.feedUrl,
    identity: episode.identity,
    image: episode.image,
    seasonNumber: episode.seasonNumber,
    title: episode.title,
  };
}
