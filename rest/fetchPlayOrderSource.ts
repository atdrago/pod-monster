import { queryOptions, skipToken } from '@tanstack/react-query';

import type { PlayOrderSource } from 'types/PlayOrderSource';
import { request } from 'utils/request';

/**
 * Asks the feed route for the source of a Play order of a feed (KTD21).
 */
export const fetchPlayOrderSource = async (
  feedUrl: string,
): Promise<PlayOrderSource> => {
  const playOrderSourceUrl = new URL(
    '/api/podcasts/feed',
    process.env.NEXT_PUBLIC_BASE_URL,
  );

  playOrderSourceUrl.searchParams.set('url', feedUrl);

  return await request<PlayOrderSource>(playOrderSourceUrl.toString(), {
    method: 'GET',
  });
};

/**
 * The one query of the source of a Play order (KTD17). Each reader of the
 * source uses these options, so all readers share one cache entry. A null
 * feed URL sends no request.
 *
 * The source does not go stale while the site is open. Thus, when the cache
 * holds the source, an advance and a press on Next send no request, as a
 * locked phone needs.
 */
export const playOrderSourceQueryOptions = (feedUrl: string | null) =>
  queryOptions({
    queryFn:
      feedUrl === null
        ? skipToken
        : async () => await fetchPlayOrderSource(feedUrl),
    queryKey: ['playOrderSource', feedUrl],
    refetchOnMount: false,
    refetchOnReconnect: false,
    refetchOnWindowFocus: false,
    staleTime: Infinity,
  });
